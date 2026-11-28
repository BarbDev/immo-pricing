import {
  Map as MlMap, NavigationControl, Popup, setWorkerUrl,
  type FilterSpecification, type MapGeoJSONFeature, type MapMouseEvent, type PointLike,
} from 'maplibre-gl';
// The worker file must be emitted by the bundler: MapLibre cannot find it by itself once bundled.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { createEffect, createSignal, on, onCleanup, onMount } from 'solid-js';
import { children, departements, latest, locate, type Stat } from '../api';
import {
  LEVELS, MEDIAN_FIELD, NO_DATA_DEPS, WHOLE_CITIES, ancestors, levelOfCode,
  type Filtre, type Level, type Selection,
} from '../codes';
import { eurosM2 } from '../format';
import { addMode, adjacentParcels, comparableParcels, select, setView, state, toggleGroup } from '../store';
import Legend from './Legend';
import { buildScale, matchExpression, type Scale } from './scale';
import { style } from './style';
import { demote, flyZoom, jumpNeeded, levelForZoom, userZoom, viewAction, type View } from './zoom';
import { areasOf, clickAction } from '../group';

setWorkerUrl(workerUrl);

const FRANCE = { lat: 46.6, lng: 2.5 };
const PARCEL_SALE_PROP: Record<Exclude<Filtre, 'tous'>, string> = {
  maison: 'vente_maison', appartement: 'vente_appartement', local: 'vente_local',
};

interface Target { level: Level; code: string; name: string }

let map: MlMap | undefined;
/**
 * Passed with every camera move made here: MapLibre copies it onto that move's events, so its
 * `moveend` is not read as a user zoom — even when another move interrupts it.
 */
const OWN = { own: true };
/** True when the selection change comes from here and the view needs no adjusting. */
let ownSelection = false;

function fly(lat: number, lng: number, zoom: number) {
  if (!map) return;
  // No animation while the map is hidden behind another tab: it has no size to animate in.
  if (map.getContainer().offsetWidth === 0) map.jumpTo({ center: [lng, lat], zoom }, OWN);
  else map.flyTo({ center: [lng, lat], zoom, speed: 2 }, OWN);
}

/** Select a place from outside the map (search, picker) and show it. */
export function goTo(level: Level, code: string, at?: { lat: number; lng: number; zoom?: number }) {
  if (at) {
    ownSelection = true;
    select(level, code);
    ownSelection = false;
    fly(at.lat, at.lng, at.zoom ?? flyZoom(level, code));
  } else {
    select(level, code);
  }
}

/** Show one comparable sale's parcel without changing the selection. */
export function focusParcel(parcel: string, at: { lat: number; lng: number } | null) {
  if (!map) return;
  map.setFilter('comparable_focus', ['==', ['get', 'id'], parcel]);
  if (!at) return;
  map.easeTo({ center: [at.lng, at.lat], zoom: Math.max(map.getZoom(), 16) }, OWN);
}

/** Counts the times the map finished drawing: parcel areas may have become readable. */
export const [mapIdle, setMapIdle] = createSignal(0);

/** Cadastral area (m²) of each parcel, null when its map tile is not loaded. One scan of the loaded tiles. */
export function parcelAreas(parcels: string[]): (number | null)[] {
  const found = map?.querySourceFeatures('cadastre', { sourceLayer: 'parcelles', filter: ['in', ['get', 'id'], ['literal', parcels]] });
  return areasOf(parcels, found ?? []);
}

export default function MapView() {
  let container!: HTMLDivElement;
  const [ready, setReady] = createSignal(false);
  const [ortho, setOrtho] = createSignal(false);
  const [epciRows, setEpciRows] = createSignal<Stat[] | null>(null);
  const [depRows, setDepRows] = createSignal<Stat[] | null>(null);
  const [communeRows, setCommuneRows] = createSignal<Stat[] | null>(null);
  const [sectionRows, setSectionRows] = createSignal<Stat[] | null>(null);
  const [scales, setScales] = createSignal<{ epci: Scale | null; commune: Scale | null; section: Scale | null }>(
    { epci: null, commune: null, section: null });

  const selected = () => ancestors(state.level, state.code);
  const loadCommunes = latest((dep: string) => children('departement', dep));
  const loadSections = latest((commune: string) => children('commune', commune));

  children('fra', '').then(setEpciRows);
  departements().then(setDepRows);

  createEffect(on(() => selected().dep, (dep) => {
    setCommuneRows(null);
    if (dep) loadCommunes(dep).then((rows) => { if (rows !== undefined) setCommuneRows(rows); });
  }));
  createEffect(on(() => selected().commune, (commune) => {
    setSectionRows(null);
    if (commune) loadSections(commune).then((rows) => { if (rows !== undefined) setSectionRows(rows); });
  }));

  // Choropleth colours
  createEffect(() => {
    if (!ready() || !map) return;
    const field = MEDIAN_FIELD[state.filtre];
    const paint = (layer: string, rows: Stat[] | null, key: 'code' | 'id') => {
      const scale = rows ? buildScale(rows.map((r) => r[field])) : null;
      map!.setPaintProperty(layer, 'fill-color', scale ? matchExpression(rows!, field, scale, key) : 'rgba(0,0,0,0)');
      return scale;
    };
    setScales({
      epci: paint('epcis_fill', epciRows(), 'code'),
      commune: paint('communes_fill', communeRows()?.filter((r) => !WHOLE_CITIES.includes(r.c)) ?? null, 'code'),
      section: paint('sections_fill', sectionRows(), 'id'),
    });
  });

  // Filters following the selection and the property-type filter
  createEffect(() => {
    if (!ready() || !map) return;
    const { dep = '', commune = '', section = '', parcelle = '' } = selected();
    const eq = (key: string, value: string): FilterSpecification => ['==', ['get', key], value];
    map.setFilter('dep_mask', eq('code', dep));
    map.setFilter('sel_dep', eq('code', commune ? '' : dep));
    // The whole-city polygons of Paris, Lyon and Marseille would cover their arrondissements.
    const communesOfDep: FilterSpecification =
      ['all', ['==', ['get', 'departement'], dep], ['!', ['in', ['get', 'code'], ['literal', WHOLE_CITIES]]]];
    map.setFilter('communes_fill', communesOfDep);
    map.setFilter('communes_line', communesOfDep);
    map.setFilter('comparables', ['in', ['get', 'id'], ['literal', parcelle ? comparableParcels() : []]]);
    map.setFilter('comparable_focus', eq('id', ''));
    map.setFilter('parcelles_adjacentes', ['in', ['get', 'id'], ['literal', parcelle ? adjacentParcels() : []]]);
    map.setFilter('com_mask', eq('code', commune));
    map.setFilter('sel_com', eq('code', section ? '' : commune));
    map.setFilter('sections_fill', eq('commune', commune));
    map.setFilter('sel_sec', eq('id', section));
    map.setFilter('parcelle_selected', ['in', ['get', 'id'], ['literal', parcelle ? [parcelle, ...state.avec] : []]]);
    const sold: FilterSpecification = state.filtre === 'tous'
      ? ['has', 'dvf']
      : ['==', ['get', PARCEL_SALE_PROP[state.filtre]], 't'];
    map.setFilter('parcelles_fill', sold);
  });

  createEffect(() => {
    if (!ready() || !map) return;
    map.setLayoutProperty('ortho', 'visibility', ortho() ? 'visible' : 'none');
  });

  // Keep the view in step with the URL (history, breadcrumb, deep links, search, picker)
  let shown: Selection | null = null;
  let urlView: View | null = null;
  // Read before the map exists: its first resize writes a view into the store.
  const urlHadView = state.lat !== null;
  createEffect(on(() => [state.level, state.code, state.lat, state.lng, state.zoom, ready()] as const,
    ([level, code, lat, lng, zoom]) => {
      if (!ready() || !map) return;
      const previous = shown;
      const next: Selection = { level, code };
      shown = next;
      const c = map.getCenter();
      const before = urlView;
      urlView = lat !== null && lng !== null && zoom !== null ? { lat, lng, zoom } : null;
      if (urlView && jumpNeeded(before, urlView, { lat: c.lat, lng: c.lng, zoom: map.getZoom() })) {
        // history navigation: the URL says where to look
        map.jumpTo({ center: [urlView.lng, urlView.lat], zoom: urlView.zoom }, OWN);
        return;
      }
      if (ownSelection) return;
      switch (viewAction(previous, next, map.getZoom(), urlHadView)) {
        case 'france':
          fly(FRANCE.lat, FRANCE.lng, flyZoom('fra', ''));
          break;
        case 'zoomOut':
          map.zoomTo(flyZoom(level, code), undefined, OWN);
          break;
        case 'locate':
          locate(level, code).then((p) => {
            if (!p || state.level !== level || state.code !== code) return;
            // A place that could only be put at its commune's centre is shown as that commune.
            fly(p.lat, p.lng, p.exact ? flyZoom(level, code) : flyZoom('commune', code.slice(0, 5)));
          });
          break;
      }
    }));

  function targetAt(point: PointLike): Target | null {
    if (!map) return null;
    const z = map.getZoom();
    const feats = map.queryRenderedFeatures(point, { layers: ['parcelles_hit', 'sec_hit', 'com_hit', 'dep_hit'] });
    const pick = (layer: string): MapGeoJSONFeature | undefined => feats.find((f) =>
      f.layer.id === layer && !(layer === 'com_hit' && WHOLE_CITIES.includes(f.properties.code)));
    const { dep, commune } = selected();
    const asSection = (f: MapGeoJSONFeature): Target =>
      ({ level: 'section', code: f.properties.id, name: `Section ${f.properties.prefixe ?? ''}${f.properties.code ?? ''}` });
    const asCommune = (f: MapGeoJSONFeature): Target =>
      ({ level: 'commune', code: f.properties.code, name: f.properties.nom });
    if (z >= 14) {
      const parcel = pick('parcelles_hit');
      if (parcel) return { level: 'parcelle', code: parcel.properties.id, name: `Parcelle ${parcel.properties.id}` };
      const sec = pick('sec_hit');
      if (sec) return asSection(sec);
    }
    if (z >= 11) {
      const sec = pick('sec_hit');
      if (sec && sec.properties.commune === commune) return asSection(sec);
      const com = pick('com_hit');
      if (com) return asCommune(com);
    }
    if (z >= 8) {
      const com = pick('com_hit');
      if (com && com.properties.departement === dep) return asCommune(com);
    }
    const d = pick('dep_hit');
    return d ? { level: 'departement', code: d.properties.code, name: d.properties.nom } : null;
  }

  function tooltipFor(t: Target): HTMLElement {
    const box = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'font-medium';
    title.textContent = t.name;
    box.append(title);
    const rows = t.level === 'departement' ? depRows()
      : t.level === 'commune' ? communeRows()
      : t.level === 'section' ? sectionRows() : null;
    let text: string | null = null;
    if (t.level === 'departement' && NO_DATA_DEPS.includes(t.code)) text = 'Données non disponibles (hors DVF)';
    else if (rows) {
      const row = rows.find((r) => r.c === t.code);
      if (row || t.level !== 'commune' || t.code.startsWith(selected().dep ?? '-')) {
        const median = row?.[MEDIAN_FIELD[state.filtre]];
        text = median == null ? 'Pas de données' : eurosM2(median);
      }
    }
    if (text) {
      const line = document.createElement('div');
      line.textContent = text;
      box.append(line);
    }
    return box;
  }

  onMount(() => {
    const m = new MlMap({
      container,
      style,
      center: [state.lng ?? FRANCE.lng, state.lat ?? FRANCE.lat],
      zoom: state.zoom ?? flyZoom('fra', ''),
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
    });
    map = m;
    if (import.meta.env.DEV) (window as unknown as { __map: MlMap }).__map = m;
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'map-tooltip' });
    const setHover = (t: Target | null) => {
      m.setFilter('hover_dep', ['==', ['get', 'code'], t?.level === 'departement' ? t.code : '']);
      m.setFilter('hover_com', ['==', ['get', 'code'], t?.level === 'commune' ? t.code : '']);
      m.setFilter('hover_sec', ['==', ['get', 'id'], t?.level === 'section' ? t.code : '']);
    };
    let hovered = '';

    m.on('load', () => setReady(true));
    m.on('idle', () => setMapIdle((n) => n + 1));

    m.on('mousemove', (e: MapMouseEvent) => {
      if (!ready()) return;
      let t = targetAt(e.point);
      if (t && t.level === state.level && t.code === state.code) t = null;
      m.getCanvas().style.cursor = t ? 'pointer' : '';
      const key = t ? `${t.level}:${t.code}` : '';
      if (key !== hovered) {
        hovered = key;
        setHover(t);
        if (t && t.level !== 'parcelle') popup.setDOMContent(tooltipFor(t));
      }
      if (t && t.level !== 'parcelle') popup.setLngLat(e.lngLat).addTo(m);
      else popup.remove();
    });
    m.on('mouseout', () => { hovered = ''; setHover(null); popup.remove(); });

    m.on('click', (e: MapMouseEvent) => {
      if (!ready()) return;
      const t = targetAt(e.point);
      if (!t || (t.level === state.level && t.code === state.code)) return;
      // Ctrl/Cmd-click, or any click in add mode, edits the property instead of changing the selection.
      const grouping = e.originalEvent.ctrlKey || e.originalEvent.metaKey || addMode();
      const action = clickAction(grouping, state.level, t.level);
      if (action === 'toggle') toggleGroup(t.code);
      if (action !== 'select') return;
      ownSelection = true;
      select(t.level, t.code);
      ownSelection = false;
      popup.remove();
      const zoom = flyZoom(t.level, t.code);
      if (t.level !== 'parcelle' && m.getZoom() < zoom) fly(e.lngLat.lat, e.lngLat.lng, zoom);
    });

    let lastZoom = m.getZoom();
    let drillDown = false;
    const selectOwn = (level: Level, code: string) => {
      ownSelection = true;
      select(level, code);
      ownSelection = false;
    };
    m.on('moveend', (e) => {
      const c = m.getCenter().wrap();
      const zoom = m.getZoom();
      // Only the user's own zooming changes the level (not our flights, not a resize).
      const zoomed = userZoom('own' in e, zoom, lastZoom);
      const zoomedOut = zoomed === 'out';
      drillDown = zoomed === 'in';
      lastZoom = zoom;
      // View first: the selection change below must see the store agreeing with the map.
      setView(c.lat, c.lng, zoom);
      const up = zoomedOut ? demote(state.level, state.code, zoom) : null;
      if (up) selectOwn(up.level, up.code);
    });

    // Zooming in drills down to the area at the centre of the map, once its tiles are there.
    m.on('idle', () => {
      if (!drillDown) return;
      drillDown = false;
      const want = levelForZoom(m.getZoom());
      if (LEVELS.indexOf(want) <= LEVELS.indexOf(state.level)) return;
      const feats = m.queryRenderedFeatures(m.project(m.getCenter()), { layers: ['sec_hit', 'com_hit', 'dep_hit'] });
      const code = want === 'section' ? feats.find((f) => f.layer.id === 'sec_hit')?.properties.id
        : want === 'commune' ? feats.find((f) => f.layer.id === 'com_hit' && !WHOLE_CITIES.includes(f.properties.code))?.properties.code
        : feats.find((f) => f.layer.id === 'dep_hit')?.properties.code;
      if (typeof code === 'string' && levelOfCode(code) === want) selectOwn(want, code);
    });

    const observer = new ResizeObserver(() => m.resize());
    observer.observe(container);
    onCleanup(() => { observer.disconnect(); m.remove(); map = undefined; });
  });

  const legend = () => {
    const s = scales();
    const { dep, commune } = selected();
    if (commune && s.section) return { scale: s.section, title: 'Prix médian au m² par section' };
    if (dep && s.commune) return { scale: s.commune, title: 'Prix médian au m² par commune' };
    return { scale: s.epci, title: 'Prix médian au m² par intercommunalité' };
  };

  return (
    <div class="relative h-full w-full">
      <div ref={container} class="h-full w-full" />
      <button
        type="button"
        class="absolute left-2 top-2 z-10 rounded-md bg-white px-2 py-1 text-xs font-medium shadow hover:bg-slate-100"
        aria-pressed={ortho()}
        onClick={() => setOrtho(!ortho())}
      >
        {ortho() ? 'Plan' : 'Vue aérienne'}
      </button>
      <Legend scale={legend().scale} title={legend().title} />
    </div>
  );
}
