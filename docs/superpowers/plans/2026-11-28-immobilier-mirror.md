# Immobilier Explorer Mirror Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static Astro site that mirrors `https://explore.data.gouv.fr/fr/immobilier` (price map, side panel, filter, search, sales table, sources) using the same live public APIs.

**Architecture:** One Astro page at `/fr/immobilier` mounts a single client-only SolidJS app. One Solid store holds selection/filter/view state and is synced both ways with the URL query. Every remote call goes through `src/app/api.ts`. Pure logic (codes, URL, colour scale, data shaping) lives in small tested modules; MapLibre and Chart.js components are thin wrappers over them.

**Tech Stack:** Astro, `@astrojs/solid-js`, SolidJS, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), MapLibre GL, Chart.js, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-immobilier-mirror-design.md` — read it first. For behaviour neither document pins, the live site and its bundle (`/js/app.<hash>.js`) decide.

## Global Constraints

- French UI only. Site name: `Immo Pricing`.
- No DSFR, no Marianne typeface/logo, no data.gouv.fr name or logo as branding, no tally.so feedback links.
- Attribution always visible: footer text `Données : DVF (DGFiP) via data.gouv.fr · Fonds de carte : IGN, OpenMapTiles, © OpenStreetMap`; MapLibre attribution control on.
- No backend. No remote call outside `src/app/api.ts`.
- URL parameters exactly: `onglet` (`carte`|`tableau`|`sources`), `filtre` (`tous`|`maison`|`appartement`|`local`), `level` (`fra`|`departement`|`commune`|`section`|`parcelle`), `code`, `lat`, `lng`, `zoom`.
- Page path `/fr/immobilier`; `/` redirects there keeping the query string. Site is served at a domain root (no Astro `base`).
- Colour scale `#028758` → `#FFF64E` → `#CC000A` over `[min, median, max]`.
- Départements without DVF data: `57`, `67`, `68`, `976`.
- Tests: `npx vitest run` must pass and `npm run build` must succeed at the end of every task. UI tasks are also checked in a browser against the original with `?onglet=carte&filtre=tous&code=715220000B1249&level=parcelle&lat=46.60008&lng=4.98873&zoom=17.51`.
- Commit at the end of every task.

## Review Focus

1. **Null and missing values.** Stat rows have `null` medians/counts and distributions have `null` axes. Expected: "Pas de données" or an uncoloured area, never `NaN`, `null €` or a crash. → tests in Tasks 2, 5, 7.
2. **Hand-edited or foreign URLs.** Unknown `onglet`/`filtre`/`level`, `code` that doesn't fit `level`, non-numeric `lat`/`zoom`. Expected: fall back to defaults (`carte`, `tous`, `fra`), page still loads. → tests in Task 3.
3. **Unusual codes.** Corsica (`2A`, `2B`), overseas (`971`–`976`, 3-char département), Paris/Lyon/Marseille arrondissements (DVF uses `751xx`, `6938x`, `132xx`, not `75056`). Expected: correct parent département and working drill-down. → tests in Task 2, browser check in Task 6.
4. **Fast navigation.** Clicking several areas quickly makes responses arrive out of order. Expected: the panel and map show the last selection only. → test in Task 4 (`latest`), used everywhere a selection-driven fetch happens.
5. **API failure or slowness.** An endpoint returns 5xx, non-JSON or times out. Expected: that block shows "Pas de données", the rest works, and a later retry is possible (failures are not cached). → tests in Task 4.

## File Structure

```
astro.config.mjs, tsconfig.json, vitest.config.ts, package.json
src/styles/global.css            @import "tailwindcss"; maplibre css import
src/layouts/Base.astro           html shell, header (site name), footer attribution
src/pages/index.astro            redirect to /fr/immobilier
src/pages/fr/immobilier.astro    mounts <App client:only="solid-js" />
src/app/App.tsx                  tab bar + tab switch
src/app/codes.ts                 code parsing, filter mapping, constants
src/app/url.ts                   query string <-> AppState
src/app/store.ts                 Solid store + URL sync
src/app/api.ts                   all fetches, cache, types of responses
src/app/format.ts                number/date formatting (fr-FR)
src/app/map/scale.ts             colour scale + legend values
src/app/map/style.ts             MapLibre style (sources + base layers + data layers)
src/app/map/MapView.tsx          map component: colouring, hover, click, zoom levels
src/app/map/Legend.tsx
src/app/panel/Panel.tsx          collapsible panel, breadcrumb, headline, filter
src/app/panel/series.ts          shaping monthly series + distribution for charts
src/app/panel/Charts.tsx         history + distribution charts
src/app/panel/sales.ts           grouping sales rows into mutations
src/app/panel/Parcel.tsx         sales list, neighbours, DPE/copro, link cards
src/app/search/SearchBox.tsx     free-text search
src/app/search/Picker.tsx        cascading département→…→parcelle picker
src/app/tableau/Tableau.tsx      sales table tab
src/app/sources/Sources.tsx      sources tab
tests/*.test.ts                  one per pure module
```

---

### Task 1: Scaffold

**Files:** Create `package.json`, `astro.config.mjs`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `src/styles/global.css`, `src/layouts/Base.astro`, `src/pages/index.astro`, `src/pages/fr/immobilier.astro`, `src/app/App.tsx`, `tests/smoke.test.ts`.

**Interfaces:**
- Produces: `App` default export (Solid component, no props); npm scripts `dev`, `build`, `test` (`vitest run`).

- [ ] **Step 1:** `npm init -y`, then `npm install astro @astrojs/solid-js solid-js tailwindcss @tailwindcss/vite maplibre-gl chart.js` and `npm install -D vitest typescript @astrojs/check`.
- [ ] **Step 2:** `astro.config.mjs`: `integrations: [solid()]`, `vite: { plugins: [tailwindcss()] }`, `output: 'static'`. `tsconfig.json` extends `astro/tsconfigs/strict` with `"jsx": "preserve"`, `"jsxImportSource": "solid-js"`. `vitest.config.ts`: `test.include = ['tests/**/*.test.ts']`, environment `node`. `.gitignore`: `node_modules`, `dist`, `.astro`.
- [ ] **Step 3:** `Base.astro`: `<html lang="fr">`, title `Immo Pricing — Prix de l'immobilier`, header with the site name, `<slot/>` filling the remaining viewport height, footer with the attribution text from Global Constraints. `immobilier.astro` uses it and mounts `<App client:only="solid-js" />`. `App.tsx` renders a placeholder `<p>Chargement…</p>`.
- [ ] **Step 4:** `index.astro`: inline script `location.replace('/fr/immobilier' + location.search)` plus a `<noscript>` link.
- [ ] **Step 5:** `tests/smoke.test.ts` with `expect(1 + 1).toBe(2)`; run `npx vitest run` → 1 passed.
- [ ] **Step 6:** `npm run build` → succeeds, `dist/fr/immobilier/index.html` exists. `npm run dev` and open `/?filtre=maison` → lands on `/fr/immobilier?filtre=maison`, header, placeholder and footer visible, Tailwind classes applied.
- [ ] **Step 7:** Commit `chore: scaffold Astro + Solid + Tailwind`.

### Task 2: Codes and formatting

**Files:** Create `src/app/codes.ts`, `src/app/format.ts`, `tests/codes.test.ts`, `tests/format.test.ts`. Delete `tests/smoke.test.ts`.

**Interfaces — Produces:**
```ts
export type Level = 'fra' | 'departement' | 'commune' | 'section' | 'parcelle';
export type Filtre = 'tous' | 'maison' | 'appartement' | 'local';
export const LEVELS: Level[];            // in drill-down order
export const FILTRES: Filtre[];
export const NO_DATA_DEPS: string[];     // ['57','67','68','976']
export const MEDIAN_FIELD: Record<Filtre, 'm_am'|'m_m'|'m_a'|'m_l'>;
export const COUNT_FIELD: Record<Filtre, 'am'|'m'|'a'|'l'>;
export const DISTRIBUTION_KEY: Record<Filtre, 'apt_maison'|'maison'|'appartement'|'local'>;
export function depOfCommune(insee: string): string;      // '971' style for codes starting '97', else first 2 chars
export function levelOfCode(code: string): Level | null;  // by shape: ''->fra, 2-3 chars dep, 5 commune, 10 section, 14 parcelle
export interface Ancestors { dep?: string; commune?: string; section?: string; parcelle?: string }
export function ancestors(level: Level, code: string): Ancestors;
export function sectionPath(sectionOrParcel: string): { insee: string; section5: string }; // chars 0–5, 5–10
// format.ts
export function euros(v: number | null | undefined): string;       // '1 268 €', null -> '—'
export function eurosM2(v: number | null | undefined): string;     // '1 268 €/m²', null -> '—'
export function entier(v: number | null | undefined): string;      // fr-FR grouping, null -> '—'
export function dateFr(iso: string): string;                       // '2026-03-27' -> '27/03/2026'
export function moisFr(ym: string): string;                        // '2021-07' -> 'juil. 2021'
```

- [ ] **Step 1: Failing tests** (`tests/codes.test.ts`):
```ts
expect(depOfCommune('71522')).toBe('71');
expect(depOfCommune('2A004')).toBe('2A');
expect(depOfCommune('97411')).toBe('974');
expect(levelOfCode('')).toBe('fra');
expect(levelOfCode('71')).toBe('departement');
expect(levelOfCode('974')).toBe('departement');
expect(levelOfCode('75101')).toBe('commune');
expect(levelOfCode('715220000B')).toBe('section');
expect(levelOfCode('715220000B1249')).toBe('parcelle');
expect(levelOfCode('abc-def')).toBeNull();
expect(ancestors('parcelle', '715220000B1249')).toEqual(
  { dep: '71', commune: '71522', section: '715220000B', parcelle: '715220000B1249' });
expect(ancestors('commune', '97411')).toEqual({ dep: '974', commune: '97411' });
expect(ancestors('fra', '')).toEqual({});
expect(sectionPath('715220000B1249')).toEqual({ insee: '71522', section5: '0000B' });
expect(MEDIAN_FIELD.tous).toBe('m_am'); expect(MEDIAN_FIELD.local).toBe('m_l');
```
`tests/format.test.ts` (normalise non-breaking spaces before comparing):
```ts
expect(norm(eurosM2(1268))).toBe('1 268 €/m²');
expect(eurosM2(null)).toBe('—'); expect(euros(undefined)).toBe('—');
expect(norm(euros(10987))).toBe('10 987 €');
expect(dateFr('2026-03-27')).toBe('27/03/2026');
expect(moisFr('2021-07')).toBe('juil. 2021');
```
- [ ] **Step 2:** Run `npx vitest run` → fails (modules missing).
- [ ] **Step 3:** Implement both modules. `levelOfCode` validates shape with regexes (dep: `^(\d{2,3}|2[AB])$`, commune: `^(\d{5}|2[AB]\d{3})$`, section/parcelle: commune + alphanumerics to length 10/14).
- [ ] **Step 4:** Run → pass.
- [ ] **Step 5:** Commit `feat: code parsing and formatting helpers`.

### Task 3: URL and store

**Files:** Create `src/app/url.ts`, `src/app/store.ts`, `tests/url.test.ts`.

**Interfaces:**
- Consumes: `Level`, `Filtre`, `levelOfCode` from Task 2.
- Produces:
```ts
export type Onglet = 'carte' | 'tableau' | 'sources';
export interface AppState {
  onglet: Onglet; filtre: Filtre; level: Level; code: string;
  lat: number | null; lng: number | null; zoom: number | null;
}
export const DEFAULT_STATE: AppState;  // carte, tous, fra, '', nulls
export function parseQuery(search: string): AppState;
export function toQuery(s: AppState): string;   // no leading '?', key order onglet,filtre,code,level,lat,lng,zoom; omits code when fra and null coords
// store.ts
export const state: AppState;                    // Solid store (read-only view)
export function select(level: Level, code: string): void;
export function setFiltre(f: Filtre): void;
export function setOnglet(o: Onglet): void;
export function setView(lat: number, lng: number, zoom: number): void;
export function initStore(): void;  // parse location.search, subscribe to popstate, write URL on change
```

- [ ] **Step 1: Failing tests:**
```ts
const q = 'onglet=carte&filtre=tous&code=715220000B1249&level=parcelle&lat=46.60008&lng=4.98873&zoom=17.51';
expect(parseQuery('?' + q)).toEqual({ onglet:'carte', filtre:'tous', level:'parcelle',
  code:'715220000B1249', lat:46.60008, lng:4.98873, zoom:17.51 });
expect(toQuery(parseQuery('?' + q))).toBe(q);
expect(parseQuery('')).toEqual(DEFAULT_STATE);
expect(parseQuery('?onglet=faq').onglet).toBe('carte');
expect(parseQuery('?onglet=exports').onglet).toBe('carte');
expect(parseQuery('?filtre=chateau').filtre).toBe('tous');
// level and code must agree, otherwise reset to France
expect(parseQuery('?level=parcelle&code=71')).toMatchObject({ level:'fra', code:'' });
expect(parseQuery('?level=commune')).toMatchObject({ level:'fra', code:'' });
expect(parseQuery('?lat=abc&lng=4&zoom=x')).toMatchObject({ lat:null, lng:4, zoom:null });
expect(toQuery(DEFAULT_STATE)).toBe('onglet=carte&filtre=tous&level=fra');
```
- [ ] **Step 2:** Run → fail.
- [ ] **Step 3:** Implement `url.ts`. `lat`/`lng` serialised with 5 decimals, `zoom` with 2.
- [ ] **Step 4:** Implement `store.ts` with `createStore`. Selection/tab/filter changes use `history.pushState`; `setView` uses `replaceState` (so panning doesn't flood history). `popstate` re-parses into the store. Call `initStore()` from `App.tsx`.
- [ ] **Step 5:** Run tests → pass. Browser: load the example URL, `state` logs the parsed values; back/forward restores.
- [ ] **Step 6:** Commit `feat: URL-synced app state`.

### Task 4: API module

**Files:** Create `src/app/api.ts`, `tests/api.test.ts`.

**Interfaces — Produces** (all return promises; `null` means "no data", never throws):
```ts
export interface Stat { c: string; n: string; p: string; d?: string;
  m: number|null; a: number|null; l: number|null; am: number|null;
  m_m: number|null; m_a: number|null; m_l: number|null; m_am: number|null }
export interface Bins { xaxis: [number, number][] | null; yaxis: number[] | null }
export interface Distribution { code_geo: string; appartement: Bins; maison: Bins; apt_maison: Bins; local: Bins }
export interface Sale { id_mutation: string; date_mutation: string; nature_mutation: string;
  valeur_fonciere: number|null; adresse_numero: number|null; adresse_suffixe: string|null;
  adresse_nom_voie: string|null; code_postal: string|null; nom_commune: string;
  id_parcelle: string; type_local: string|null; surface_reelle_bati: number|null;
  nombre_pieces_principales: number|null; surface_terrain: number|null; nature_culture: string|null;
  [k: string]: unknown }
export interface DpeCopro { dpe: Record<string, unknown>[]; copro: Record<string, unknown>[] }
export interface Place { label: string; kind: 'adresse'|'commune'|'departement'|'parcelle';
  level: Level; code: string; lat: number|null; lng: number|null }

export function getJson<T>(url: string): Promise<T | null>;   // cached by URL; failures not cached
export function latest<A extends unknown[], T>(fn: (...a: A) => Promise<T>):
  (...a: A) => Promise<T | undefined>;   // resolves undefined when a newer call was made meanwhile

export function series(level: Level, code: string): Promise<Stat[] | null>;      // /nation/mois, /departement/{c}, /commune/{c}, /section/{c}; parcelle -> its section
export function children(level: Level, code: string): Promise<Stat[] | null>;    // fra -> /epci ; departement -> /departement/{c}/communes ; commune -> /commune/{c}/sections ; else null
export function departements(): Promise<Stat[] | null>;                          // /departement
export function distribution(level: Level, code: string): Promise<Distribution | null>; // code 'nation' for fra; parcelle -> its section
export function sectionSales(sectionOrParcel: string): Promise<Sale[] | null>;   // /mutations/{insee}/{section5}
export function dpeCopro(parcel: string): Promise<DpeCopro | null>;
export function salesPage(key: 'dep'|'com'|'section'|'parcelle', code: string, page: number): Promise<Sale[] | null>; // /dvf?{key}={code}&page={page}, page starts at 1
export function csvUrl(key: 'dep'|'com'|'section'|'parcelle', code: string): string;
export function searchPlaces(q: string): Promise<Place[]>;       // geopf address search + geo.api communes/departements by name + parcel index when q looks like a parcel id; [] on failure
export function communeAt(lat: number, lng: number): Promise<{ code: string; nom: string; dep: string } | null>; // geo.api.gouv.fr/communes?lat=&lon=
export function communesOf(dep: string): Promise<{ code: string; nom: string }[] | null>;   // geo.api.gouv.fr/departements/{dep}/communes
export function cadastreList(commune: string, kind: 'sections'|'parcelles'): Promise<GeoJSON.FeatureCollection | null>; // cadastre.data.gouv.fr/bundler/cadastre-etalab/communes/{code}/geojson/{kind}
```
API envelopes: dvf-api stat and sales endpoints return `{ data: [...] }` — unwrap. `/distribution` returns the object bare.

- [ ] **Step 1: Failing tests** with `vi.stubGlobal('fetch', mock)`:
  - `series('section','715220000B')` calls `https://dvf-api.data.gouv.fr/section/715220000B` and returns the unwrapped array.
  - `series('fra','')` → `/nation/mois`; `children('fra','')` → `/epci`; `children('commune','71522')` → `/commune/71522/sections`; `children('parcelle', …)` resolves `null` without fetching.
  - `distribution('fra','')` → `/distribution/nation`.
  - `sectionSales('715220000B1249')` → `/mutations/71522/0000B`.
  - `csvUrl('com','71522')` → `https://dvf-api.data.gouv.fr/dvf/csv/?com=71522`.
  - Two calls to the same URL fetch once.
  - A 500 response resolves `null`; a rejected fetch resolves `null`; invalid JSON resolves `null`; the next call for that URL fetches again.
  - `latest`: wrap a function returning controllable promises; call twice, resolve the first after the second → first resolves `undefined`, second resolves its value.
  - `searchPlaces('simandre')` maps a geopf feature with `type: 'municipality'`, `citycode: '71522'` to `{ kind:'commune', level:'commune', code:'71522', lat:46.611148, lng:4.987015 }`; a `housenumber`/`street` feature maps to `kind:'adresse'`, `level:'commune'`, `code: citycode`.
- [ ] **Step 2:** Run → fail.
- [ ] **Step 3:** Implement. Check each third-party response shape against a live call before coding its mapper (`curl` the URL once).
- [ ] **Step 4:** Run → pass.
- [ ] **Step 5:** Commit `feat: API module`.

### Task 5: Colour scale

**Files:** Create `src/app/map/scale.ts`, `tests/scale.test.ts`.

**Interfaces — Produces:**
```ts
export interface Scale { min: number; median: number; max: number;
  legend: { min: number; pivot: number; max: number };
  color(v: number | null | undefined): string | null }   // hex '#rrggbb', null when no value
export function buildScale(values: (number | null | undefined)[]): Scale | null;  // null when no usable value
export function matchExpression(rows: Stat[], field: keyof Stat, scale: Scale): unknown[];
// MapLibre ['match', ['get','code'], c1, color1, …, 'rgba(0,0,0,0)']; rows without value omitted
```

- [ ] **Step 1: Failing tests:**
```ts
const s = buildScale([1069, 1268, 1719, null])!;
expect(s.min).toBe(1069); expect(s.median).toBe(1268); expect(s.max).toBe(1719);
expect(s.legend).toEqual({ min: 1000, pivot: 1300, max: 2000 });
expect(s.color(1069)).toBe('#028758');
expect(s.color(1268)).toBe('#fff64e');
expect(s.color(1719)).toBe('#cc000a');
expect(s.color(null)).toBeNull();
expect(s.color(5000)).toBe('#cc000a');           // clamped
expect(buildScale([null, undefined])).toBeNull();
expect(buildScale([800])!.color(800)).toMatch(/^#/);   // single value: no division by zero
expect(buildScale([1, 2, 3, 4])!.median).toBe(2.5);
```
`matchExpression` with rows `[{c:'A', m_am:1069}, {c:'B', m_am:null}]` → `['match',['get','code'],'A','#028758','rgba(0,0,0,0)']`; with no valued rows → the string `'rgba(0,0,0,0)'` (a `match` with no cases is invalid).
- [ ] **Step 2:** Run → fail.
- [ ] **Step 3:** Implement: piecewise-linear RGB interpolation min→median→max, legend = floor(min/100)·100, ceil(median/100)·100, ceil(max/1000)·1000.
- [ ] **Step 4:** Run → pass. Commit `feat: colour scale`.

### Task 6: Map

**Files:** Create `src/app/map/style.ts`, `src/app/map/MapView.tsx`, `src/app/map/Legend.tsx`; modify `src/app/App.tsx`, `src/styles/global.css` (import `maplibre-gl/dist/maplibre-gl.css`).

**Interfaces:**
- Consumes: store (Task 3), `children`, `departements`, `latest` (Task 4), `buildScale`, `matchExpression` (Task 5), `MEDIAN_FIELD`, `ancestors` (Task 2).
- Produces: `<MapView />` (no props, reads/writes the store); `flyToPlace(lat: number, lng: number, zoom: number): void` exported from `MapView.tsx`; `ZOOM_FOR: Record<Level, number>` = `{ fra: 5, departement: 8.5, commune: 11.5, section: 14.5, parcelle: 17 }`.

Style (`style.ts`):
- Sources: `openmaptiles` → `https://openmaptiles.geo.data.gouv.fr/data/planet-vector.json`; `decoupage` → `…/data/decoupage-administratif.json`; `cadastre` → `…/data/cadastre-dvf.json`; `ortho` raster (URL in spec). Glyphs `https://openmaptiles.geo.data.gouv.fr/fonts/{fontstack}/{range}.pbf`, sprite `https://openmaptiles.github.io/osm-bright-gl-style/sprite`.
- Base layers: a compact OSM-Bright-like set over `openmaptiles` (background, water, landcover, roads, buildings from zoom 14, place labels). Take the layer list from the original bundle's style object rather than inventing one.
- Data layers, ids and zoom ranges as in the original: `epcis_fill`/`epcis_line` (`epcis`), `departements_line` and an invisible `departements_fill` for clicks (`departements`), `communes_fill` (maxzoom 11) / `communes_fill2` (11–14, invisible) / `communes_line` (`communes`), `sections_fill` / `sections_line` (`sections`, 10–14), `parcelles_fill` / `parcelles_line` (`parcelles`, minzoom 14, filter `['has','dvf']`, fill `rgba(0,0,255,0.2)`), `parcelle_selected` (line, filter on `id`). Feature keys: `code` for départements/EPCI/communes, `id` for sections and parcels.

Behaviour (`MapView.tsx`):
- Init: centre/zoom from the store if present, else France `[2.5, 46.6]` zoom 5; `dragRotate` off, touch rotation off, `maxPitch: 0`; navigation control; a button toggling the `ortho` layer.
- Colouring: an effect on `(level, code, filtre)` fetches via a `latest`-wrapped `children` for each ancestor level and sets `fill-color` with `matchExpression`: EPCIs always; communes of the selected département; sections of the selected commune. Legend shows the scale of the deepest coloured level; hidden when `buildScale` is `null`.
- Parcel filter: when `filtre` ≠ `tous`, `parcelles_*` filter becomes `['>', ['get', 'vente_maison'|'vente_appartement'|'vente_local'], 0]` — confirm the property semantics on a live tile first; if they are not counts/flags, keep `['has','dvf']`.
- Click: the topmost data feature under the pointer decides — département → `select('departement', code)`, commune → `select('commune', code)`, section → `select('section', id)`, parcel → `select('parcelle', id)`; then `flyTo` the click point at `ZOOM_FOR[level]` when current zoom is lower.
- Hover: tooltip (MapLibre `Popup`, no close button) with name and `eurosM2(median)` from the already-fetched rows; "Pas de données" when absent.
- Zoom-out: on `moveend`, if zoom drops below the band of the current level (bands: fra < 8 ≤ departement < 11 ≤ commune < 14 ≤ section/parcelle), `select` the ancestor for the new band using `ancestors()`. Zooming in never changes the selection by itself. Compare with the live site and align if it differs.
- `moveend` → `setView`. Store selection changes coming from elsewhere (search, breadcrumb, popstate) → `flyTo` only when `lat`/`lng` in the store differ from the map's.
- Départements in `NO_DATA_DEPS`: hatched or grey fill, tooltip "Données non disponibles (hors DVF)".

- [ ] **Step 1:** Write `style.ts`; render `<MapView />` + `<Legend />` in the `carte` tab. Browser: base map draws, EPCIs coloured green→red, legend shows three rounded values.
- [ ] **Step 2:** Colouring per level + `latest`. Browser: click Saône-et-Loire → communes coloured; click Simandre → sections coloured; zoom to a section → blue parcels.
- [ ] **Step 3:** Click, hover, zoom-out, URL sync. Browser checks: (a) example URL opens on parcel `715220000B1249` outlined, at zoom 17.51; (b) URL updates when panning; (c) back button returns to the previous selection; (d) Corse-du-Sud (`2A`), La Réunion (`974`) and Paris 1er (`75101`) drill down correctly; (e) Moselle shows the no-data tooltip; (f) clicking five départements rapidly ends on the last one's colours; (g) changing `filtre` in the URL recolours.
- [ ] **Step 4:** `npx vitest run` and `npm run build` pass. Commit `feat: drill-down price map`.

### Task 7: Panel — headline, breadcrumb, filter, charts

**Files:** Create `src/app/panel/Panel.tsx`, `src/app/panel/series.ts`, `src/app/panel/Charts.tsx`, `tests/series.test.ts`; modify `App.tsx`.

**Interfaces:**
- Consumes: store, `series`, `distribution`, `latest`, `MEDIAN_FIELD`, `COUNT_FIELD`, `DISTRIBUTION_KEY`, `ancestors`, formatters.
- Produces:
```ts
export interface Headline { median: number | null; count: number | null }
export function headline(rows: Stat[] | null, filtre: Filtre): Headline;
// reads MEDIAN_FIELD/COUNT_FIELD of rows[0]; see "Headline figures" below
export interface LineData { labels: string[]; datasets: { label: string; data: (number | null)[] }[] }
export function historyData(named: { label: string; rows: Stat[] | null }[], filtre: Filtre): LineData;
export interface BarData { labels: string[]; values: number[] }
export function distributionData(d: Distribution | null, filtre: Filtre): BarData | null;
export function lastMonth(rows: Stat[] | null): string | null;   // max `d`
```
Headline figures: take them from the same source the original uses — the selection's row in its parent's `children` list (e.g. commune row in `/departement/{dep}/communes`, France from `/nation`), not from the monthly series. `headline()` therefore receives that single row wrapped in an array, and returns nulls for `null`/empty input. For `section`/`parcelle`, use the section row from `/commune/{insee}/sections`. Add `nation(): Promise<Stat[] | null>` (`/nation`) to `api.ts` in this task.

- [ ] **Step 1: Failing tests:**
```ts
const rows = [{ c:'71522', n:'Simandre', p:'71', m:25, a:null, l:null, am:25, m_m:1719, m_a:null, m_l:null, m_am:1719 }];
expect(headline(rows, 'tous')).toEqual({ median: 1719, count: 25 });
expect(headline(rows, 'appartement')).toEqual({ median: null, count: null });
expect(headline(null, 'tous')).toEqual({ median: null, count: null });
const h = historyData([
  { label:'Simandre', rows:[{ d:'2021-07', m_am: 979 }, { d:'2021-08', m_am: null }] as Stat[] },
  { label:'France',   rows:[{ d:'2021-07', m_am: 2500 }, { d:'2021-08', m_am: 2469 }] as Stat[] },
  { label:'Saône-et-Loire', rows: null },
], 'tous');
expect(h.labels).toEqual(['2021-07', '2021-08']);
expect(h.datasets).toEqual([
  { label:'Simandre', data:[979, null] }, { label:'France', data:[2500, 2469] }]);   // null series dropped
const d = { code_geo:'71522', maison:{ xaxis:[[101,800],[800,1000]], yaxis:[15,13] },
  apt_maison:{ xaxis:[[101,800],[800,1000]], yaxis:[15,13] },
  appartement:{ xaxis:null, yaxis:null }, local:{ xaxis:null, yaxis:null } } as Distribution;
expect(distributionData(d, 'tous')).toEqual({ labels:['101 – 800 €', '800 – 1 000 €'], values:[15,13] }); // after nbsp normalisation
expect(distributionData(d, 'appartement')).toBeNull();
expect(distributionData(null, 'tous')).toBeNull();
expect(lastMonth([{ d:'2021-07' }, { d:'2026-06' }] as Stat[])).toBe('2026-06');
```
`historyData` aligns series on the union of months, sorted ascending.
- [ ] **Step 2:** Run → fail. Implement `series.ts`. Run → pass.
- [ ] **Step 3:** `Panel.tsx`: left column (~400px, full width under the map on small screens), collapse button; breadcrumb `France › département › commune › section › parcelle` built from `ancestors()` — each crumb calls `select`; names from the fetched rows (code as fallback); headline `eurosM2(median)` and `entier(count) + ' ventes'`, or "Pas de données"; four filter buttons bound to `setFiltre`; "Dernière mise à jour : {moisFr(lastMonth(nationSeries))}". For a selection inside `NO_DATA_DEPS`, show the original's notice instead of figures.
- [ ] **Step 4:** `Charts.tsx`: Chart.js line chart from `historyData` (selection + each ancestor up to France, `spanGaps: true`) and bar chart from `distributionData`; each replaced by "Pas de données" when its data is null/empty. Register only the Chart.js components used. Destroy charts on cleanup.
- [ ] **Step 5:** Browser, side by side with the original for France, `71`, `71522`, section `715220000B`: same headline numbers, same curves, same histogram; switching filter updates all three and the map; collapse works; mobile width stacks.
- [ ] **Step 6:** Tests + build pass. Commit `feat: side panel with stats and charts`.

### Task 8: Parcel view

**Files:** Create `src/app/panel/sales.ts`, `src/app/panel/Parcel.tsx`, `tests/sales.test.ts`; modify `Panel.tsx`.

**Interfaces:**
- Consumes: `sectionSales`, `dpeCopro`, `latest`, `Sale`, formatters, store.
- Produces:
```ts
export interface Mutation { id: string; date: string; nature: string; price: number | null;
  address: string; parcels: string[];
  lots: { type: string; surface: number | null; rooms: number | null }[];   // rows with type_local
  land: { nature: string; surface: number }[] }                              // rows without type_local but with surface_terrain
export function groupSales(rows: Sale[]): Mutation[];            // by id_mutation, newest first
export function forParcel(ms: Mutation[], parcel: string): Mutation[];
export function forNeighbours(ms: Mutation[], parcel: string): Mutation[];   // other parcels of the section
export function matchesFiltre(m: Mutation, f: Filtre): boolean;  // maison -> a lot of type 'Maison', appartement -> 'Appartement', local -> type starting 'Local'; tous -> true
export function linkCards(p: { parcel: string; commune: string; lat: number; lng: number }): { label: string; href: string }[];
```

- [ ] **Step 1: Failing tests** with four rows: mutation `A` (2026-03-27, 10987 €, parcels `…0226` and `…0227`, one `Maison` 90 m² 4 pièces, one land row 500 m² twice — once per parcel) and mutation `B` (2024-01-10, parcel `…1249`, `Appartement`):
  - `groupSales` → 2 mutations, `A` first; `A.price` is 10987 (not doubled); `A.parcels` has both ids once; `A.lots` length 1; identical duplicate rows are de-duplicated.
  - `forParcel(ms, '…1249')` → `[B]`; `forNeighbours(ms, '…1249')` → `[A]`.
  - `matchesFiltre(A,'maison')` true, `(A,'appartement')` false, `(B,'tous')` true.
  - A row with `valeur_fonciere: null` gives `price: null`; address with all-null parts gives `''`.
  - `groupSales([])` → `[]`.
  - `linkCards` returns the six cards (ARCEP, Géorisques, Géoportail de l'urbanisme, Go Rénove, acceslibre, registre des copropriétés) — copy each URL template from the bundle (search for `maconnexioninternet.arcep.fr/?lat=`, `georisques.gouv.fr/mes-risques`, `geoportail-urbanisme.gouv.fr/map/`, `particulier.gorenove.fr`, `acceslibre.beta.gouv.fr/recherche`, `registre-coproprietes.gouv.fr/annuaire`) and assert the ARCEP one contains `lat=46.60008`.
- [ ] **Step 2:** Run → fail. Implement. Run → pass.
- [ ] **Step 3:** `Parcel.tsx`, shown when `level === 'parcelle'`: "Ventes sur la parcelle" (cards: date, price, nature, address, lots, land), "Ventes à proximité" (neighbours, clicking one selects its parcel), both filtered by `matchesFiltre`; empty → "Aucune vente enregistrée". DPE/copropriété block rendered only when `dpeCopro` returns non-empty arrays — field labels as in the original bundle (`manageCoproDpeData`). Link cards open in a new tab with `rel="noopener"`.
- [ ] **Step 4:** Browser with the example URL: same sales, same order and amounts as the original; a parcel with DPE data (find one in a city centre on the original) shows the same block; quickly clicking between parcels never shows another parcel's sales.
- [ ] **Step 5:** Tests + build pass. Commit `feat: parcel sales, DPE/copro and links`.

### Task 9: Search and picker

**Files:** Create `src/app/search/SearchBox.tsx`, `src/app/search/Picker.tsx`; modify `Panel.tsx`.

**Interfaces:** Consumes `searchPlaces`, `departements`, `communesOf`, `cadastreList`, `latest`, `select`, `flyToPlace`, `ZOOM_FOR`.

- [ ] **Step 1:** `SearchBox`: input with 300 ms debounce, minimum 3 characters, results list via `latest(searchPlaces)`, keyboard navigation (↑ ↓ Enter Esc), `role="combobox"`/`listbox` semantics. Choosing a result calls `select(place.level, place.code)` and `flyToPlace` (addresses at zoom 17, others at `ZOOM_FOR[level]`). No results → "Aucun résultat".
- [ ] **Step 2:** `Picker`: five chained `<select>`s — département (from `departements()`, sorted by code), commune (`communesOf`), arrondissement (only for Paris/Lyon/Marseille — follow the bundle's handling), section and parcelle (`cadastreList`). Each choice calls `select` for its level and resets the ones below; the picker reflects the store's current selection.
- [ ] **Step 3:** Browser: "simandre" → commune selected and coloured; "10 rue de rivoli paris" → map on the address at zoom 17 with the commune `75104` selected; a parcel id `715220000B1249` → parcel selected; picker 71 → Simandre → 0000B → 1249 reaches the same state as the example URL; typing fast shows results for the final text only; network offline → "Aucun résultat", no error.
- [ ] **Step 4:** Tests + build pass. Commit `feat: search and location picker`.

### Task 10: Tableau and Sources tabs, final pass

**Files:** Create `src/app/tableau/Tableau.tsx`, `src/app/sources/Sources.tsx`; modify `App.tsx`, `tests/codes.test.ts`, `src/app/codes.ts`.

**Interfaces:**
- Consumes: `salesPage`, `csvUrl`, `departements`, store, formatters.
- Produces in `codes.ts`: `export function tableKey(level: Level, code: string): { key: 'dep'|'com'|'section'|'parcelle'; code: string } | null` — `null` for `fra`.

- [ ] **Step 1: Failing test:** `tableKey('fra','')` → `null`; `('departement','71')` → `{key:'dep',code:'71'}`; `('commune','71522')` → `{key:'com',…}`; `('section','715220000B')` → `{key:'section',…}`; `('parcelle','715220000B1249')` → `{key:'parcelle',…}`. Run → fail, implement, pass.
- [ ] **Step 2:** `App.tsx`: accessible tab bar (`Carte`, `Tableau`, `Sources`) bound to `setOnglet`. The map stays mounted when another tab is shown (hide, don't unmount) and is resized on return.
- [ ] **Step 3:** `Tableau.tsx`: with `tableKey` null → a département `<select>` only (choosing one calls `select('departement', code)`). Otherwise a table of `salesPage(key, code, 1)` with the same columns as the original's table, next pages appended when a sentinel row scrolls into view (IntersectionObserver), stop when a page is empty or null; "Télécharger en CSV" link to `csvUrl`. Empty → "Pas de données".
- [ ] **Step 4:** `Sources.tsx`: heading "Sources des données" and a plain list, each with a one-line description and link: Demandes de valeurs foncières (`https://www.data.gouv.fr/fr/datasets/demandes-de-valeurs-foncieres/`), Cadastre (`https://cadastre.data.gouv.fr`), Découpage administratif (`https://geo.api.gouv.fr`), DPE and Base de données nationale des bâtiments (`https://www.data.gouv.fr/datasets/base-de-donnees-nationale-des-batiments/`), Registre national des copropriétés (`https://www.data.gouv.fr/datasets/registre-national-dimmatriculation-des-coproprietes/`), fonds de carte IGN Géoplateforme and OpenMapTiles/OpenStreetMap. One sentence stating the site is independent and not an official service.
- [ ] **Step 5:** Final browser pass against the original: example URL; `?onglet=tableau&level=commune&code=71522` (rows match, scrolling loads more, CSV downloads); `?onglet=faq` falls back to the map; `/?onglet=sources` redirects and shows sources; block `dvf-api.data.gouv.fr` in devtools → every block shows "Pas de données", map base still works, no uncaught error in the console; no request leaves from outside `api.ts` (`grep -rn "fetch(" src | grep -v api.ts` is empty); no DSFR/Marianne asset or tally.so link in `dist/`.
- [ ] **Step 6:** `npx vitest run`, `npx astro check`, `npm run build` all pass. Commit `feat: tableau and sources tabs`.
