import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup } from 'solid-js';
import { createStore, reconcile } from 'solid-js/store';
import { cadastreList, children, dpeClasses, dpeCopro, latest, locate, parcelPoint, sectionSales, series, type Stat } from '../api';
import { depOfCommune } from '../codes';
import { entier, euros, eurosM2Fine } from '../format';
import { followArea, totalArea } from '../group';
import { focusParcel, parcelAreas } from '../map/MapView';
import { current } from '../resource';
import { setComparableParcels, setEstimate, state } from '../store';
import { MAX_LAND_AREA, MAX_LIVING_AREA } from '../url';
import { byRating, MIN_COMPARABLES, type Kind, type LandNature } from './comparables';
import { estimate, price, type Priced } from './estimate';
import { parseNumber, validInputs } from './inputs';
import { loadComparables, type Loaded, type Sources } from './load';

const KIND_LABEL: Record<Kind, string> = { maison: 'Maison', appartement: 'Appartement', terrain: 'Terrain' };
const NATURE_LABEL: Record<LandNature, string> = { batir: 'Terrain à bâtir', autre: 'Autre (agricole, naturel, jardin)' };
const CLASSES = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

const SOURCES: Sources = {
  sectionSales,
  sectionIds: async (commune) => (await children('commune', commune))?.map((r) => r.c) ?? null,
  outlines: (commune) => cadastreList(commune, 'sections'),
};

interface Found {
  loaded: Loaded;
  index: Stat[] | null;
  /** False when the parcel could not be placed: distances would be measured from the wrong point. */
  located: boolean;
}

type TextField = 'surf' | 'terrain' | 'pieces';
const FIELD_MAX: Record<TextField, number> = { surf: MAX_LIVING_AREA, terrain: MAX_LAND_AREA, pieces: 99 };

const distanceLabel = (c: Priced, parcel: string, located: boolean) =>
  c.kind === 'appartement' && c.parcel === parcel ? 'même immeuble'
    : c.distance === null || !located ? ''
    : c.distance < 1000 ? `à ${entier(Math.round(c.distance / 10) * 10)} m`
    : `à ${(c.distance / 1000).toFixed(1).replace('.', ',')} km`;

function Row(props: { sale: Priced; parcel: string; classes: string[] | undefined; located: boolean; own?: boolean }) {
  const c = () => props.sale;
  return (
    <li>
      <button
        type="button"
        class="w-full rounded-md border border-slate-200 p-2 text-left text-sm hover:bg-slate-50"
        classList={{ 'opacity-60': c().outlier && !props.own }}
        title="Voir sur la carte"
        onClick={() => focusParcel(c().parcel, c().lat !== null && c().lng !== null ? { lat: c().lat!, lng: c().lng! } : null)}
      >
        <span class="flex items-baseline justify-between gap-2">
          <span class="font-semibold tabular-nums">{euros(c().price)}</span>
          <span class="tabular-nums text-slate-600">{c().date.slice(5, 7)}/{c().date.slice(0, 4)}</span>
        </span>
        <span class="block text-slate-700">
          {c().kind === 'terrain' ? 'Terrain' : KIND_LABEL[c().kind]}
          <Show when={c().rooms}> {c().rooms} p</Show> · {entier(c().surface)} m²
          <Show when={c().kind === 'maison' && c().land}> · terrain {entier(c().land)} m²</Show>
        </span>
        <span class="flex flex-wrap gap-x-2 text-slate-600">
          <span class="tabular-nums" title={c().adjusted ? `Prix de vente : ${eurosM2Fine(c().rawPerM2)}` : undefined}>
            {eurosM2Fine(c().perM2)}
          </span>
          <Show when={c().kind !== 'terrain'}>
            <span>DPE {props.classes === undefined ? '…' : props.classes.length ? props.classes.join('/') : '—'}</span>
          </Show>
          <span>{distanceLabel(c(), props.parcel, props.located)}</span>
        </span>
        <Show when={props.own}><span class="text-xs font-medium text-blue-700">Ce bien — non pris en compte dans le calcul</span></Show>
        <Show when={c().outlier && !props.own}><span class="text-xs text-slate-500">Valeur atypique, non prise en compte</span></Show>
      </button>
    </li>
  );
}

export default function Estimator() {
  const parcel = () => state.code;
  const checked = createMemo(() => validInputs(state));
  const inputs = () => checked().inputs;
  const [touched, setTouched] = createSignal<Record<string, boolean>>({});
  // What the user typed, kept for a field only while it is not a valid value.
  const [rejected, setRejected] = createSignal<Partial<Record<TextField, string>>>({});
  const [similarClass, setSimilarClass] = createSignal(false);
  const [found, setFound] = createSignal<Found | 'loading' | null>(null);
  const [classes, setClasses] = createStore<Record<string, string[]>>({});
  const [ratingsDone, setRatingsDone] = createSignal(false);
  const [ownRating] = createResource(parcel, dpeCopro);

  createEffect(on(parcel, () => { setTouched({}); setRejected({}); setSimilarClass(false); }));

  // Land area of the whole property: the selected parcel and the parcels grouped with it.
  const propertyArea = () => totalArea(parcelAreas([parcel(), ...state.avec]));
  const [prefilled, setPrefilled] = createSignal<number | null>(null);
  createEffect(on(parcel, () => setPrefilled(null)));
  // The pre-filled land area follows the group; a value the user typed is left alone.
  createEffect(on(() => state.avec.join(','), () => {
    if (!state.est) return;
    const area = followArea(state.terrain, prefilled(), propertyArea());
    if (area === undefined) return;
    setPrefilled(area);
    setRejected({ ...rejected(), terrain: undefined });
    setEstimate({ terrain: area });
  }, { defer: true }));

  function chooseKind(kind: Kind) {
    const prefill: { terrain?: number; dpe?: string } = {};
    // Fill what is already known about the parcel, without overwriting what the user typed.
    if (state.terrain === null) {
      const area = propertyArea();
      if (area !== null) { prefill.terrain = area; setPrefilled(area); setRejected({ ...rejected(), terrain: undefined }); }
    }
    const known = [...new Set((current(ownRating)?.dpe ?? []).map((d) => d.classe_bilan_dpe).filter((c): c is string => typeof c === 'string'))];
    if (state.dpe === null && known.length === 1 && CLASSES.includes(known[0])) prefill.dpe = known[0];
    setEstimate({ est: kind, ...prefill });
  }

  function commit(field: TextField, text: string) {
    const { value, invalid } = parseNumber(text, FIELD_MAX[field], field === 'pieces');
    setTouched({ ...touched(), [field]: true });
    setRejected({ ...rejected(), [field]: invalid ? text : undefined });
    setEstimate({ [field]: value });
  }
  // A rejected text stays in its field for the user to correct.
  const shown = (field: TextField) => rejected()[field] ?? state[field] ?? '';

  const errorFor = (field: TextField | 'nature') =>
    field !== 'nature' && rejected()[field] !== undefined ? (field === 'pieces' ? 'Nombre invalide' : 'Surface invalide')
      : field !== 'pieces' && touched()[field] ? checked().errors[field] : undefined;

  // Search again only when what defines the comparables changes.
  const search = latest(async (p: string, key: string): Promise<Found | null> => {
    const wanted = inputs();
    const property = [p, ...state.avec];
    if (!key || !wanted) return null;
    // Where is the parcel? The geocoder's exact point, else one of its own sales, else the
    // commune centre — in which case distances mean nothing and are not shown.
    let origin = await parcelPoint(p);
    if (!origin) {
      const here = (await sectionSales(p.slice(0, 10)))?.find((r) =>
        r.id_parcelle === p && typeof r.latitude === 'number' && typeof r.longitude === 'number');
      if (here) origin = { lat: here.latitude as number, lng: here.longitude as number };
    }
    const located = origin !== null;
    origin ??= await locate('commune', p.slice(0, 5));
    if (!origin) return { loaded: { own: [], comparables: [], widened: false, sections: 0 }, index: null, located: false };
    const [loaded, index] = await Promise.all([
      loadComparables(SOURCES, p, origin, wanted, property),
      wanted.kind === 'terrain' ? null : series('departement', depOfCommune(p)),
    ]);
    return { loaded, index, located };
  });
  // A memo: rooms, energy class or a house's land area change the inputs but not the search.
  const searchKey = createMemo(() => { const i = inputs(); return i ? `${i.kind}|${i.surface}|${i.nature}|${state.avec.join(',')}` : ''; });

  createEffect(on(() => [parcel(), searchKey()] as const, ([p, key]) => {
    if (!key) {
      search(p, ''); // supersede a search still in flight
      setFound(null);
      return;
    }
    setFound('loading');
    search(p, key).then((r) => { if (r !== undefined) setFound(r); });
  }));

  const result = () => { const f = found(); return f && f !== 'loading' ? f : null; };

  // Energy ratings of the comparables arrive one by one, after the estimate.
  let ratingRun = 0;
  createEffect(on(result, (r) => {
    const run = ++ratingRun;
    setClasses(reconcile({}));
    setRatingsDone(false);
    if (!r || inputs()?.kind === 'terrain') return;
    const parcels = [...r.loaded.own, ...r.loaded.comparables].map((c) => c.parcel);
    dpeClasses(parcels, (p, found) => { if (run === ratingRun) setClasses(p, found); })
      .then(() => { if (run === ratingRun) setRatingsDone(true); });
  }));

  const ratingMatches = createMemo(() => {
    const r = result();
    const target = inputs()?.dpe;
    return r && target && ratingsDone() ? byRating(r.loaded.comparables, classes, target) : null;
  });
  const canFilter = () => (ratingMatches()?.length ?? 0) >= MIN_COMPARABLES;
  const filtering = () => similarClass() && canFilter();

  const priced = createMemo(() => {
    const r = result();
    const wanted = inputs();
    if (!r || !wanted) return null;
    const list = filtering() ? ratingMatches()! : r.loaded.comparables;
    return {
      ...price(list, r.index, wanted.kind),
      own: price(r.loaded.own, r.index, wanted.kind).items,
    };
  });
  const figures = createMemo(() => { const p = priced(); const i = inputs(); return p && i ? estimate(p.items, i.surface) : null; });
  const years = () => {
    const used = (priced()?.items ?? []).filter((c) => !c.outlier).map((c) => c.date.slice(0, 4)).sort();
    return used.length ? (used[0] === used.at(-1) ? used[0] : `${used[0]}–${used.at(-1)}`) : '';
  };

  createEffect(() => setComparableParcels(priced() ? [...new Set(priced()!.items.flatMap((c) => c.parcels))] : []));
  onCleanup(() => setComparableParcels([]));

  const fieldClass = 'w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm';
  const errorText = (field: TextField | 'nature') => (
    <Show when={errorFor(field)}><span class="text-xs text-red-700" role="alert">{errorFor(field)}</span></Show>
  );

  return (
    <section aria-labelledby="estimer-titre">
      <h2 id="estimer-titre" class="mb-2 text-sm font-medium">Estimer ce bien</h2>

      <div class="flex flex-col gap-3 rounded-md border border-slate-200 p-3">
        <div role="group" aria-label="Type de bien" class="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 text-sm">
          <For each={Object.keys(KIND_LABEL) as Kind[]}>
            {(k) => (
              <button
                type="button"
                aria-pressed={state.est === k}
                class="rounded-md px-1 py-1.5"
                classList={{ 'bg-white font-medium shadow-sm': state.est === k, 'text-slate-600 hover:text-slate-900': state.est !== k }}
                onClick={() => chooseKind(k)}
              >
                {KIND_LABEL[k]}
              </button>
            )}
          </For>
        </div>

        <Show when={state.est} fallback={<p class="text-sm text-slate-600">Choisissez un type de bien pour estimer son prix à partir des ventes comparables.</p>}>
          <div class="grid grid-cols-2 gap-2 text-xs text-slate-600">
            <Show when={state.est !== 'terrain'}>
              <label class="flex flex-col gap-0.5" for="est-surf">
                Surface habitable (m²)
                <input id="est-surf" inputmode="decimal" class={fieldClass} value={shown('surf')}
                  aria-invalid={!!errorFor('surf')} onChange={(e) => commit('surf', e.currentTarget.value)} />
                {errorText('surf')}
              </label>
            </Show>
            <Show when={state.est !== 'appartement'}>
              <label class="flex flex-col gap-0.5" for="est-terrain">
                Surface du terrain (m²){state.est === 'maison' ? ' — facultatif' : ''}
                <input id="est-terrain" inputmode="decimal" class={fieldClass} value={shown('terrain')}
                  aria-invalid={!!errorFor('terrain')} onChange={(e) => commit('terrain', e.currentTarget.value)} />
                {errorText('terrain')}
              </label>
            </Show>
            <Show when={state.est !== 'terrain'}>
              <label class="flex flex-col gap-0.5" for="est-pieces">
                Nombre de pièces — facultatif
                <input id="est-pieces" inputmode="numeric" class={fieldClass} value={shown('pieces')}
                  aria-invalid={!!errorFor('pieces')} onChange={(e) => commit('pieces', e.currentTarget.value)} />
                {errorText('pieces')}
              </label>
              <label class="flex flex-col gap-0.5" for="est-dpe">
                Classe énergie — facultatif
                <select id="est-dpe" class={`${fieldClass} bg-white`} onChange={(e) => setEstimate({ dpe: e.currentTarget.value || null })}>
                  <option value="" selected={state.dpe === null}>Inconnue</option>
                  <For each={CLASSES}>{(c) => <option value={c} selected={state.dpe === c}>{c}</option>}</For>
                </select>
              </label>
            </Show>
          </div>

          <Show when={state.est === 'terrain'}>
            <fieldset class="text-sm">
              <legend class="mb-1 text-xs text-slate-600">Nature du terrain</legend>
              <For each={Object.keys(NATURE_LABEL) as LandNature[]}>
                {(n) => (
                  <label class="mr-3 inline-flex items-center gap-1">
                    <input type="radio" name="est-nature" checked={state.nature === n}
                      onChange={() => { setTouched({ ...touched(), nature: true }); setEstimate({ nature: n }); }} />
                    {NATURE_LABEL[n]}
                  </label>
                )}
              </For>
              <div>{errorText('nature')}</div>
            </fieldset>
          </Show>
        </Show>
      </div>

      <Show when={found() === 'loading'}>
        <p class="mt-3 text-sm text-slate-600" role="status">Recherche de ventes comparables…</p>
      </Show>

      <Show when={result() && priced() && inputs()}>
        <div class="mt-3 flex flex-col gap-3" aria-live="polite">
          <Show
            when={figures()}
            fallback={<p class="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Pas assez de ventes comparables pour estimer.</p>}
          >
            {(e) => (
              <div class="rounded-md bg-slate-900 p-3 text-white">
                <div class="grid grid-cols-3 text-center tabular-nums">
                  <div><div class="text-base">{euros(e().low)}</div><div class="text-xs text-slate-300">bas</div></div>
                  <div><div class="text-xl font-semibold">{euros(e().median)}</div><div class="text-xs text-slate-300">médian</div></div>
                  <div><div class="text-base">{euros(e().high)}</div><div class="text-xs text-slate-300">haut</div></div>
                </div>
                <p class="mt-2 text-center text-xs text-slate-300">
                  {e().perM2Low < 10 ? eurosM2Fine(e().perM2Low).replace(/\s€\/m²$/, '') : entier(e().perM2Low)} – {eurosM2Fine(e().perM2High)} pour {entier(inputs()!.surface)} m²
                </p>
              </div>
            )}
          </Show>

          <ul class="list-disc pl-5 text-xs text-slate-600">
            <Show when={figures()}>
              {(e) => (
                <li>
                  Fiabilité : <span class="font-medium text-slate-900">{e().reliability}</span> — {e().count} ventes
                  dans {result()!.loaded.sections} section{result()!.loaded.sections > 1 ? 's' : ''}, {years()}
                </li>
              )}
            </Show>
            <Show when={!result()!.located}><li>Position de la parcelle inconnue : les distances ne sont pas affichées.</li></Show>
            <Show when={result()!.loaded.widened}><li>Peu de biens de taille proche : surfaces élargies à ± 50 %.</li></Show>
            <Show when={filtering()}><li>Uniquement des biens de classe énergie proche de {inputs()!.dpe}.</li></Show>
            <li>
              {inputs()!.kind === 'terrain' ? "Prix de vente d'origine : il n'existe pas d'indice pour ramener les terrains au niveau d'aujourd'hui."
                : priced()!.adjusted ? "Prix ramenés au niveau d'aujourd'hui (évolution des prix du département)."
                : "Prix de vente d'origine, non ramenés au niveau d'aujourd'hui."}
            </li>
            <li>Estimation indicative calculée à partir des ventes enregistrées (DVF). Ce n'est pas une expertise.</li>
          </ul>

          <Show when={inputs()!.dpe && inputs()!.kind !== 'terrain'}>
            <label class="inline-flex items-center gap-2 text-sm" classList={{ 'text-slate-400': !canFilter() }}>
              <input type="checkbox" checked={filtering()} disabled={!canFilter()} onChange={(e) => setSimilarClass(e.currentTarget.checked)} />
              Uniquement les biens de classe proche
              <Show when={!ratingsDone()}><span class="text-xs">(classes en cours de chargement…)</span></Show>
              <Show when={ratingsDone() && !canFilter()}><span class="text-xs">(pas assez de biens)</span></Show>
            </label>
          </Show>

          <div>
            <h3 class="mb-2 text-sm font-medium">Ventes comparables ({priced()!.items.length})</h3>
            <Show when={priced()!.own.length + priced()!.items.length} fallback={<p class="text-sm text-slate-500">Aucune vente comparable à proximité.</p>}>
              <ul class="flex flex-col gap-2">
                <For each={priced()!.own}>{(c) => <Row sale={c} parcel={parcel()} classes={classes[c.parcel]} located={result()!.located} own />}</For>
                <For each={priced()!.items}>{(c) => <Row sale={c} parcel={parcel()} classes={classes[c.parcel]} located={result()!.located} />}</For>
              </ul>
            </Show>
          </div>
        </div>
      </Show>
    </section>
  );
}
