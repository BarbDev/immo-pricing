import type { FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { NO_DATA_DEPS } from '../codes';
// Base map: the open-source "OSM Bright" style (OpenMapTiles, BSD licence).
import baseLayers from './base-layers.json';

const TILES = 'https://openmaptiles.geo.data.gouv.fr';
const PAPER = '#fff6f1';
const NONE = '';


const line = (
  id: string, source: string, layer: string, width: number, opacity: number,
  extra: Partial<LayerSpecification> = {},
): LayerSpecification => ({
  id, type: 'line', source, 'source-layer': layer,
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': '#000', 'line-width': width, 'line-opacity': opacity },
  ...extra,
} as LayerSpecification);

const hit = (id: string, source: string, layer: string): LayerSpecification => ({
  id, type: 'fill', source, 'source-layer': layer, paint: { 'fill-opacity': 0 },
});

const byCode = (key: string): FilterSpecification => ['==', ['get', key], NONE];

/** Choropleth, hit-test and highlight layers, drawn under the roads and labels. */
const dataLayers: LayerSpecification[] = [
  { id: 'ortho', type: 'raster', source: 'ortho', layout: { visibility: 'none' } },

  // France: EPCIs
  { id: 'epcis_fill', type: 'fill', source: 'decoupage', 'source-layer': 'epcis', maxzoom: 14,
    paint: { 'fill-color': 'rgba(0,0,0,0)', 'fill-opacity': 0.8 } },
  { id: 'nodata_fill', type: 'fill', source: 'decoupage', 'source-layer': 'departements', maxzoom: 14,
    filter: ['in', ['get', 'code'], ['literal', NO_DATA_DEPS]],
    paint: { 'fill-color': '#9ca3af', 'fill-opacity': 0.5 } },
  line('epcis_line', 'decoupage', 'epcis', 0.3, 0.3, { maxzoom: 14 }),

  // Selected département: its communes (the mask hides the EPCI colours below)
  { id: 'dep_mask', type: 'fill', source: 'decoupage', 'source-layer': 'departements', maxzoom: 14,
    filter: byCode('code'), paint: { 'fill-color': PAPER } },
  { id: 'communes_fill', type: 'fill', source: 'decoupage', 'source-layer': 'communes', maxzoom: 14,
    filter: byCode('departement'), paint: { 'fill-color': 'rgba(0,0,0,0)', 'fill-opacity': 0.8 } },
  line('communes_line', 'decoupage', 'communes', 0.4, 0.3, { filter: byCode('departement') }),

  // Selected commune: its cadastral sections
  { id: 'com_mask', type: 'fill', source: 'decoupage', 'source-layer': 'communes', maxzoom: 14,
    filter: byCode('code'), paint: { 'fill-color': PAPER } },
  { id: 'sections_fill', type: 'fill', source: 'cadastre', 'source-layer': 'sections', maxzoom: 14,
    filter: byCode('commune'), paint: { 'fill-color': 'rgba(0,0,0,0)', 'fill-opacity': 0.8 } },
  line('sections_line', 'cadastre', 'sections', 0.6, 0.4),

  // Every parcel is clickable, sold or not
  { id: 'parcelles_hit', type: 'fill', source: 'cadastre', 'source-layer': 'parcelles', minzoom: 14,
    paint: { 'fill-color': 'rgba(0,0,0,0)' } },
  // Parcels that have recorded sales
  { id: 'parcelles_fill', type: 'fill', source: 'cadastre', 'source-layer': 'parcelles', minzoom: 14,
    filter: ['has', 'dvf'], paint: { 'fill-color': 'rgba(0, 0, 255, 0.2)' } },
  // Parcels sold in the same transaction as the selected one
  { id: 'parcelles_adjacentes', type: 'fill', source: 'cadastre', 'source-layer': 'parcelles', minzoom: 13,
    filter: byCode('id'), paint: { 'fill-color': 'rgba(255, 0, 0, 0.35)' } },
  // Comparable sales used by the price estimator, and the one being looked at
  { id: 'comparables', type: 'fill', source: 'cadastre', 'source-layer': 'parcelles', minzoom: 13,
    filter: byCode('id'), paint: { 'fill-color': 'rgba(37, 125, 224, 0.45)' } },
  { id: 'comparable_focus', type: 'line', source: 'cadastre', 'source-layer': 'parcelles', minzoom: 13,
    filter: byCode('id'), paint: { 'line-color': '#257de0', 'line-width': 3 } },
  { id: 'parcelle_selected', type: 'fill', source: 'cadastre', 'source-layer': 'parcelles', minzoom: 13,
    filter: byCode('id'), paint: { 'fill-color': 'rgba(255, 0, 0, 0.5)' } },
  { id: 'parcelles_line', type: 'line', source: 'cadastre', 'source-layer': 'parcelles', minzoom: 14,
    paint: { 'line-color': '#0053b3', 'line-opacity': 0.5, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.2, 17, 1] } },
  { id: 'batiments_line', type: 'line', source: 'cadastre', 'source-layer': 'batiments', minzoom: 16,
    paint: { 'line-color': '#000', 'line-opacity': 0.4, 'line-width': 0.5 } },

  line('departements_line', 'decoupage', 'departements', 0.8, 0.5),

  hit('dep_hit', 'decoupage', 'departements'),
  hit('com_hit', 'decoupage', 'communes'),
  hit('sec_hit', 'cadastre', 'sections'),

  line('hover_dep', 'decoupage', 'departements', 2, 0.6, { filter: byCode('code') }),
  line('hover_com', 'decoupage', 'communes', 2, 0.6, { filter: byCode('code') }),
  line('hover_sec', 'cadastre', 'sections', 2, 0.6, { filter: byCode('id') }),
  line('sel_dep', 'decoupage', 'departements', 2.5, 0.9, { filter: byCode('code') }),
  line('sel_com', 'decoupage', 'communes', 2.5, 0.9, { filter: byCode('code') }),
  line('sel_sec', 'cadastre', 'sections', 2.5, 0.9, { filter: byCode('id') }),
] as LayerSpecification[];

const labelLayers: LayerSpecification[] = [
  { id: 'code_section', type: 'symbol', source: 'cadastre', 'source-layer': 'sections', minzoom: 12.5, maxzoom: 16,
    layout: { 'text-field': ['to-string', ['get', 'code']], 'text-font': ['Noto Sans Bold'] },
    paint: { 'text-halo-color': PAPER, 'text-halo-width': 1.5 } },
  { id: 'code_parcelles', type: 'symbol', source: 'cadastre', 'source-layer': 'parcelles', minzoom: 16.5,
    layout: { 'text-field': ['to-string', ['get', 'numero']], 'text-font': ['Noto Sans Bold'], 'text-size': 13 },
    paint: { 'text-halo-color': PAPER, 'text-halo-width': 1.5 } },
];

const base = baseLayers as LayerSpecification[];
const firstRoad = base.findIndex((l) => 'source-layer' in l && l['source-layer'] === 'transportation');

export const style: StyleSpecification = {
  version: 8,
  glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
  // Self-hosted copy (public/sprite) of the OSM Bright sprite. MapLibre requires an absolute URL.
  sprite: `${location.origin}${import.meta.env.BASE_URL}sprite/sprite`,
  sources: {
    openmaptiles: { type: 'vector', url: `${TILES}/data/planet-vector.json` },
    decoupage: { type: 'vector', url: `${TILES}/data/decoupage-administratif.json` },
    cadastre: { type: 'vector', url: `${TILES}/data/cadastre-dvf.json` },
    ortho: {
      type: 'raster', tileSize: 256, attribution: 'Images aériennes © IGN',
      tiles: ['https://data.geopf.fr/wmts?layer=ORTHOIMAGERY.ORTHOPHOTOS&style=normal&tilematrixset=PM&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image%2Fjpeg&TileMatrix={z}&TileCol={x}&TileRow={y}'],
    },
  },
  layers: [...base.slice(0, firstRoad), ...dataLayers, ...base.slice(firstRoad), ...labelLayers],
};
