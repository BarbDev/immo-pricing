# Price Estimator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At parcel level, estimate the price of a house, apartment or plot from user-entered details, using nearby comparable sales, and show those sales with their price per m² and energy rating.

**Architecture:** Three pure, tested modules do the work (pick clean comparable sales, order sections by distance, compute the estimate). One Solid component (`Estimator.tsx`) holds the form, orchestrates loading through `api.ts`, and renders the result. Inputs are part of the URL-synced store. The map gets two highlight layers. Nothing existing changes behaviour.

**Tech Stack:** As the mirror: Astro, SolidJS, TypeScript, Tailwind v4, MapLibre GL, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-price-estimator-design.md` — read it first. Earlier spec for context: `docs/superpowers/specs/2026-11-28-immobilier-mirror-design.md`.

## Global Constraints

- Additive only: no existing behaviour, URL parameter or parameter order changes. The existing 88 tests keep passing untouched (except `url.test.ts`'s `toEqual` on full state objects, which gain the new null fields).
- No remote call outside `src/app/api.ts`. French UI. No State branding.
- No rating-based price correction. Ratings are displayed and may filter comparables only.
- Fewer than 5 comparables after widening → no figure, message `Pas assez de ventes comparables pour estimer`.
- Fixed note under every result: `Estimation indicative calculée à partir des ventes enregistrées (DVF). Ce n'est pas une expertise.`
- Building land is strictly `nature_culture === 'terrains à bâtir'`.
- Numbers from the spec: size tolerance ±30 %, widened to ±50 % when fewer than 5 remain; keep the 30 best comparables (nearest, then most recent); enough = 12; section cap 8 (Terrain 30); results rounded to the nearest 1 000 €; outliers = outside 1.5 × IQR.
- Estimator hidden in départements `57`, `67`, `68`, `976`.
- `npx vitest run`, `npx astro check` and `npm run build` pass at the end of every task; commit at the end of every task.

## Review Focus

1. **Duplicated and multi-row sales.** `/mutations` returns each row about three times, and one sale spans several rows (lots, parcels). Expected: each sale counted once, its price never multiplied. → tests in Task 1.
2. **Sales that are not one home.** Two flats in one deed, a house with a shop, a flat sold with farmland, a 1 € symbolic sale. Expected: excluded from house/flat comparables (or flagged as outlier for the 1 € case), never skewing €/m². → tests in Tasks 1 and 2.
3. **Bad input.** Empty, zero, negative, non-numeric, 1e9 m², hand-edited URL values. Expected: field message, nothing fetched or computed, page keeps working. → tests in Task 3 (URL) and Task 5 (validation function).
4. **Missing coordinates or outlines.** Sales with null `longitude`/`latitude`, cadastre outline request failing. Expected: such sales rank last but still count; without outlines only the parcel's own section is used. → tests in Tasks 1 and 2.
5. **Changing parcel or inputs mid-load.** Expected: never a result or rating for the previous parcel or inputs. → `latest()` in Task 5, browser check in Task 6.

## File Structure

```
src/app/estimate/comparables.ts   Sale rows -> clean comparables; size, ranking, rating filters
src/app/estimate/estimate.ts      time adjustment, quartiles, outliers, reliability
src/app/estimate/nearby.ts        distance, sections ordered by distance
src/app/estimate/inputs.ts        form values <-> validated inputs
src/app/estimate/Estimator.tsx    form, loading, result, list
src/app/url.ts, store.ts          estimator inputs in the URL (modify)
src/app/api.ts                    dpeClasses() (modify)
src/app/map/style.ts, MapView.tsx comparables layers, focusParcel(), parcelArea() (modify)
src/app/panel/Panel.tsx           mounts Estimator (modify)
tests/comparables.test.ts, estimate.test.ts, nearby.test.ts, inputs.test.ts
```

---

### Task 1: Comparable sales

**Files:** Create `src/app/estimate/comparables.ts`, `src/app/estimate/nearby.ts` (with `distanceM` only; Task 2 adds to it), `tests/comparables.test.ts`, `tests/nearby.test.ts`.

**Interfaces — Produces:**
```ts
export type Kind = 'maison' | 'appartement' | 'terrain';
export type LandNature = 'batir' | 'autre';
export interface Comparable {
  id: string;            // id_mutation
  date: string;          // YYYY-MM-DD
  price: number;         // valeur_fonciere
  kind: Kind;
  surface: number;       // living area; for terrain the sale's total land area
  rooms: number | null;
  land: number | null;   // total land area of the sale (houses), null when none
  nature: LandNature | null;   // terrain only
  parcel: string;        // parcel carrying the home; first parcel for terrain
  lat: number | null; lng: number | null;
}
export interface Ranked extends Comparable { distance: number | null }   // metres
export function cleanSales(rows: Sale[], kind: Kind): Comparable[];
export function bySize(list: Comparable[], surface: number): { items: Comparable[]; widened: boolean };
export function rank(list: Comparable[], origin: { lat: number; lng: number }, limit?: number): Ranked[];  // limit default 30
export function splitOwn(list: Ranked[], parcel: string, kind: Kind): { own: Ranked[]; others: Ranked[] };
export function byRating(list: Ranked[], classes: Record<string, string[]>, target: string): Ranked[];
```
Rules (spec "Finding comparables" steps 2, 3, 5, 6 and "Result"):
- `cleanSales` de-duplicates identical rows, groups by `id_mutation`, keeps `nature_mutation === 'Vente'` with `valeur_fonciere > 0`.
  - `maison` / `appartement`: exactly one row group whose `type_local` is `Maison` or `Appartement` (distinct homes counted by `id_parcelle` + `type_local` + `surface_reelle_bati` + `nombre_pieces_principales` + `lot1_numero`), it is of the requested kind, its surface > 0, and no `type_local` starting with `Local`. `Dépendance` rows allowed. For `appartement`, the sale must have no land row with `surface_terrain > 0` on a *different* parcel than the flat's.
  - `terrain`: no row has a `type_local`; total distinct land surface > 0; `nature` is `batir` when every land row is `terrains à bâtir`, `autre` when none is, and the sale is dropped when mixed.
  - Land surface is summed over distinct (`id_parcelle`, `nature_culture`, `surface_terrain`) rows.
- `bySize`: within ±30 %; if fewer than 5, within ±50 % and `widened: true`.
- `rank`: adds the haversine distance from `distanceM(a, b): number` (metres), which this task creates in `nearby.ts` with the signature shown in Task 2. Sort by distance ascending (null last), then date descending; keep `limit`.
- `splitOwn`: for `maison` and `terrain`, comparables on `parcel` go to `own`; for `appartement`, `own` is always empty.
- `byRating`: keeps comparables whose parcel has at least one class within one letter of `target` (A–G); parcels with no known class are dropped.

- [ ] **Step 1: Failing tests** covering, with literal rows:
  - a house sale delivered as three identical copies of two rows (house 90 m² 4 p + `sols` 500 m²) → one comparable `{ price, surface: 90, rooms: 4, land: 500, kind: 'maison' }`;
  - house + `Dépendance` → kept; house + `Local industriel. commercial ou assimilé` → dropped; two flats in one sale → dropped; `nature_mutation: 'Echange'` → dropped; `valeur_fonciere: null` or `0` → dropped; `surface_reelle_bati: 0` → dropped;
  - requested `appartement` with a `Maison` sale → dropped;
  - terrain: land-only sale of `terrains à bâtir` 800 m² → `{ kind: 'terrain', surface: 800, nature: 'batir' }`; `prés` + `terres` across two parcels 1000 + 500 → `surface: 1500, nature: 'autre'`; `terrains à bâtir` + `terres` → dropped; a sale with any `type_local` → not terrain;
  - `bySize([50, 60, 70, 80, 90, 100, 130 m²…], 100)` → only 70–130 and `widened: false`; with four in range and more in 50–150 → `widened: true`;
  - `rank`: nearest first, null coordinates last, equal distance → most recent first, `limit` respected, `distance` in metres within 1 % of a known value (two points 0.001° of latitude apart ≈ 111 m);
  - `splitOwn`: house on the selected parcel → `own`; flat on the selected parcel → stays in `others`;
  - `byRating`: target `D`, classes `{P1:['C'], P2:['F'], P3:[], P4:['A','E']}` → P1 and P4 kept.
  - `distanceM` (`tests/nearby.test.ts`): 0.001° of latitude ≈ 111.2 m (±1 %); same point → 0.
- [ ] **Step 2:** Run `npx vitest run tests/comparables.test.ts` → fails (module missing).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → pass. Full suite passes.
- [ ] **Step 5:** Commit `feat(estimate): clean comparable sales`.

### Task 2: Distance, nearby sections and the estimate

**Files:** Create `src/app/estimate/estimate.ts`, `tests/estimate.test.ts`; modify `src/app/estimate/nearby.ts`, `tests/nearby.test.ts`.

**Interfaces:**
- Consumes: `Kind`, `Ranked` (Task 1); `Stat`, `MEDIAN_FIELD`.
- Produces:
```ts
// nearby.ts
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number;   // from Task 1
export function sectionsByDistance(outlines: FeatureCollection | null, origin: { lat: number; lng: number },
  own: string, known: string[]): string[];
// own section first; then the other `known` section ids ordered by the distance from origin to their
// nearest outline vertex; sections absent from the outlines are left out; null outlines -> [own].
// Outline feature id: properties.id (10 chars).

// estimate.ts
export function adjustFactor(series: Stat[] | null, kind: Kind, saleDate: string): number | null;
// mean of the non-null monthly medians (m_m for maison, m_a for appartement) over the last 12 months of
// the series, divided by the mean over the 12 months centred on the sale month (6 before, 5 after,
// clipped to the series). null when kind is terrain, the series is null, or either window has fewer
// than 3 values.
export interface Priced extends Ranked { perM2: number; adjusted: boolean; outlier: boolean }
export function price(list: Ranked[], series: Stat[] | null, kind: Kind): { items: Priced[]; adjusted: boolean };
// perM2 = price * factor / surface; `adjusted` true only if every item got a factor — otherwise no item is adjusted.
// outlier: perM2 outside [Q1 - 1.5*IQR, Q3 + 1.5*IQR] of the list.
export type Reliability = 'bonne' | 'moyenne' | 'faible';
export interface Estimate { low: number; median: number; high: number; perM2Low: number; perM2High: number;
  count: number; reliability: Reliability }
export function estimate(items: Priced[], surface: number): Estimate | null;
// uses non-outliers; null when fewer than 5. Quartiles by linear interpolation. low/median/high =
// Q1/median/Q3 of perM2 × surface rounded to the nearest 1000. reliability: 'bonne' when count >= 15
// and (Q3-Q1)/median <= 0.30; 'moyenne' when count >= 8 and <= 0.50; else 'faible'.
```

- [ ] **Step 1: Failing tests:**
  - `sectionsByDistance` with three square outlines at increasing distance, `own` the middle one, `known` listing all three plus one id missing from the outlines → `[own, nearest, farthest]`; `null` outlines → `[own]`; a `MultiPolygon` outline handled.
  - `adjustFactor`: a 36-month series rising linearly from 1000 to 1350 → factor > 1 for an early sale, ≈ 1 for a sale in the last months; `terrain` → null; series with two non-null months → null; null series → null; sale date before the series start uses the clipped window.
  - `price`: perM2 = price / surface when the series is null (`adjusted: false`); with a series, both items multiplied; values `[2000, 2100, 2200, 2300, 2400, 10]` → the `10` flagged outlier, others not.
  - `estimate`: perM2 `[2000, 2200, 2400, 2600, 2800]`, surface 70 → `{ low: 154000, median: 168000, high: 182000, perM2Low: 2200, perM2High: 2600, count: 5, reliability: 'faible' }`; four items → null; 20 tight items → `'bonne'`; outliers ignored in `count`.
- [ ] **Step 2:** Run → fail. **Step 3:** Implement. **Step 4:** Run → pass; full suite passes.
- [ ] **Step 5:** Commit `feat(estimate): distance ordering and estimate maths`.

### Task 3: Inputs in the URL

**Files:** Create `src/app/estimate/inputs.ts`, `tests/inputs.test.ts`; modify `src/app/url.ts`, `src/app/store.ts`, `tests/url.test.ts`.

**Interfaces — Produces:**
```ts
// url.ts — AppState gains:
est: Kind | null; surf: number | null; terrain: number | null;
nature: LandNature | null; pieces: number | null; dpe: string | null;   // 'A'..'G'
// all null in DEFAULT_STATE. Parsed only when level === 'parcelle'; otherwise null.
// toQuery appends them after zoom, in the order est, surf, terrain, nature, pieces, dpe, omitting nulls.
// store.ts
export function setEstimate(values: Partial<Pick<AppState, 'est'|'surf'|'terrain'|'nature'|'pieces'|'dpe'>>): void; // replaceState
// select(): when the new selection is not the same parcel, the six fields are reset to null.
// inputs.ts
export interface Inputs { kind: Kind; surface: number; land: number | null; nature: LandNature | null;
  rooms: number | null; dpe: string | null }
export function validInputs(s: Pick<AppState, 'est'|'surf'|'terrain'|'nature'|'pieces'|'dpe'>):
  { inputs: Inputs | null; errors: Partial<Record<'surf'|'terrain'|'nature', string>> };
// maison/appartement need surf in (0, 2000]; terrain needs terrain in (0, 10_000_000] and a nature;
// for terrain, Inputs.surface is the land area. Error texts: 'Indiquez une surface', 'Surface invalide',
// 'Indiquez la nature du terrain'. No est -> { inputs: null, errors: {} }.
```

- [ ] **Step 1: Failing tests:**
  - `parseQuery('?level=parcelle&code=715220000B1249&est=maison&surf=70&terrain=500&pieces=4&dpe=D')` → those values; the reference link still round-trips byte-for-byte; a link with `est` round-trips with the new parameters after `zoom`.
  - Ignored when not at parcel level (`?level=commune&code=71522&est=maison&surf=70` → all null).
  - Bad values → null individually: `est=chateau`, `surf=abc`, `surf=-5`, `surf=0`, `surf=1e9`, `pieces=2.5`, `dpe=Z`, `dpe=d` (lowercase accepted → `'D'`), `nature=foo`.
  - `validInputs`: maison without surf → error on `surf`, inputs null; terrain without nature → error on `nature`; valid maison → `Inputs` with `land` from `terrain`; valid terrain → `surface` equals the land area; no `est` → no errors.
  - Existing `url.test.ts` expectations updated only by adding the six null fields where full objects are compared.
- [ ] **Step 2:** Run → fail. **Step 3:** Implement. **Step 4:** Run → pass; full suite passes.
- [ ] **Step 5:** Commit `feat(estimate): estimator inputs in the URL`.

### Task 4: Ratings in bulk and map support

**Files:** Modify `src/app/api.ts`, `tests/api.test.ts`, `src/app/map/style.ts`, `src/app/map/MapView.tsx`, `src/app/store.ts`.

**Interfaces — Produces:**
```ts
// api.ts
export function dpeClasses(parcels: string[], onResult: (parcel: string, classes: string[]) => void): Promise<void>;
// distinct parcels, at most 4 requests in flight, via dpeCopro (cached); classes = distinct non-null
// classe_bilan_dpe, sorted; a failed parcel reports [].
// store.ts
export const [comparableParcels, setComparableParcels]: Signal<string[]>;   // not in the URL
// MapView.tsx
export function focusParcel(parcel: string, at: { lat: number; lng: number } | null): void;
// pans (no zoom change below 16; zoom to 16 otherwise) and sets the 'comparable_focus' layer filter; selection untouched.
export function parcelArea(parcel: string): number | null;
// `contenance` of the parcel from the loaded cadastre tiles (querySourceFeatures), null when not loaded.
```
Layers in `style.ts`, after `parcelles_adjacentes`: `comparables` (fill `rgba(37, 125, 224, 0.45)`, filter on `id` in list, minzoom 13) and `comparable_focus` (line `#257de0`, width 3, filter `id ==`). `MapView` binds `comparables` to `comparableParcels()` in the existing filter effect and clears `comparable_focus` when the selection changes.

- [ ] **Step 1: Failing test** (`api.test.ts`): `dpeClasses(['P1','P2','P1','P3'], cb)` with P1 → classes C and C, P2 → 500, P3 → `[{classe_bilan_dpe:null},{classe_bilan_dpe:'B'},{classe_bilan_dpe:'A'}]` calls back `P1 ['C']`, `P2 []`, `P3 ['A','B']`, fetches each parcel once, and never has more than 4 requests in flight (assert with a counter in the fetch stub over 10 parcels).
- [ ] **Step 2:** Run → fail. **Step 3:** Implement `dpeClasses`. **Step 4:** Run → pass.
- [ ] **Step 5:** Add the layers, `comparableParcels`, `focusParcel`, `parcelArea`. Verify in the browser (dev hook `window.__map`): setting the signal from the console is not possible, so check after Task 5; here confirm only that the map still loads with no console error and both layers exist (`__map.getLayer('comparables')`).
- [ ] **Step 6:** `npx astro check`, build, full suite pass. Commit `feat(estimate): bulk ratings and map layers`.

### Task 5: Estimator component

**Files:** Create `src/app/estimate/Estimator.tsx`, `src/app/estimate/load.ts`, `tests/load.test.ts`; modify `src/app/panel/Panel.tsx`, `src/app/panel/Parcel.tsx`.

**Interfaces:**
- Consumes everything above, plus `sectionSales`, `children`, `cadastreList`, `series`, `locate`, `dpeCopro`, `latest` from `api.ts`.
- Produces:
```ts
// load.ts — orchestration with the API functions injected, so it is testable without fetch
export interface Sources {
  sectionSales(section: string): Promise<Sale[] | null>;
  sectionIds(commune: string): Promise<string[] | null>;        // children('commune') ids
  outlines(commune: string): Promise<FeatureCollection | null>; // cadastreList(commune, 'sections')
}
export interface Loaded { own: Ranked[]; comparables: Ranked[]; widened: boolean; sections: number }
export function loadComparables(src: Sources, parcel: string, origin: { lat: number; lng: number }, inputs: Inputs): Promise<Loaded>;
// sections in sectionsByDistance order; fetched one at a time; after each, recompute
// cleanSales -> nature filter (terrain) -> splitOwn -> bySize -> rank(30); stop when the
// comparables (excluding own) reach 12 or the cap (8, terrain 30) is hit.
```
Component (spec "Where it lives", "Inputs", "Result", "Energy ratings", "Failure and edge cases"):
- Rendered by `Panel.tsx` at parcel level, after `Parcel`'s « Ventes sur la parcelle » section and before the DPE block — split `Parcel.tsx`'s JSX accordingly (render the estimator between its first and second sections); hidden when the département is in `NO_DATA_DEPS`.
- Form bound to the store via `setEstimate`; number fields commit on change/blur, not on every keystroke. Type as three buttons (`aria-pressed`), « Nature du terrain » as two radio buttons, « Classe énergie » as a select with « inconnue ». Field errors from `validInputs`, shown after the field was touched.
- Pre-fill once per parcel, only into empty fields: `terrain` from `parcelArea(parcel)`; `dpe` when `dpeCopro(parcel)` yields exactly one class.
- When `validInputs().inputs` is non-null: origin = `locate('parcelle', parcel)`; `latest(loadComparables)`; then `price()` with `series('departement', dep)`, `estimate()`. While loading: « Recherche de ventes comparables… ».
- Ratings: `dpeClasses` over the listed comparables' parcels into a keyed store, each row updating as it arrives; ignored if the parcel or inputs changed meanwhile.
- Checkbox « Uniquement les biens de classe proche » shown when `dpe` is set, ratings have loaded and `byRating` keeps at least 5; when ticked the estimate and list use the filtered set (component state, not in the URL).
- Result block exactly as the spec's sketch: three figures, per-m² range « pour N m² », reliability line (`Fiabilité : bonne|moyenne|faible — N ventes dans S sections, AAAA–AAAA`), a line for `widened`, a line saying whether prices were brought to today's level (never for terrain), the fixed note.
- List rows: price, month/year, type and rooms, surface, €/m² (adjusted; original in `title`), `DPE X` / `DPE —`, distance (`à N m`, `même immeuble` for a flat on the selected parcel, blank when unknown), land area for houses; `own` rows first marked « ce bien »; outliers greyed with « valeur atypique, non prise en compte ». A row is a button calling `focusParcel`.
- `setComparableParcels` with the listed parcels while a result is shown; cleared on cleanup and when inputs become invalid.

- [ ] **Step 1: Failing tests** (`load.test.ts`, fake `Sources` recording calls):
  - own section alone yields 12+ comparables → only that section fetched, `sections: 1`;
  - own section yields 3, next two yield 5 each → three fetched in distance order, stops at 13;
  - never reaches 12 → stops at 8 sections (30 for terrain inputs);
  - `outlines` resolves null → only the own section is fetched;
  - a section whose `sectionSales` resolves null is skipped and counted;
  - house sales on the selected parcel come back in `own`, not in `comparables`;
  - terrain inputs with `nature: 'batir'` keep only building-land sales;
  - fewer than 5 in ±30 % but more in ±50 % → `widened: true`.
- [ ] **Step 2:** Run → fail. **Step 3:** Implement `load.ts`. **Step 4:** Run → pass.
- [ ] **Step 5:** Build `Estimator.tsx` and mount it.
- [ ] **Step 6:** `npx astro check`, build, full suite pass. Commit `feat(estimate): estimator panel`.

### Task 6: Browser verification and polish

**Files:** fixes only, in the files above.

Run the dev server and check in a browser (headless Chromium with a script is fine), recording each result:
- [ ] **Step 1: Unchanged behaviour.** Reference link `?onglet=carte&filtre=tous&code=715220000B1249&level=parcelle&lat=46.60008&lng=4.98873&zoom=17.51` loads as before; a parcel with sales (`715220000B0226`) still shows « Ventes sur la parcelle » and its complementary parcels; URL without estimator parameters is byte-identical to before after load.
- [ ] **Step 2: House in a village.** On `715220000B1249`, choose Maison, 90 m² → a result or the not-enough message; if a result, the three figures equal Q1/median/Q3 of the listed non-outlier €/m² × 90 rounded to 1 000 (recompute from the list text); listed parcels are tinted on the map; URL carries `est=maison&surf=90`; reload restores the same result.
- [ ] **Step 3: Flat in a city.** Lyon parcel `69381000AB0010`, Appartement, 45 m² → 30 rows at most, some marked « même immeuble », ratings fill in progressively, reliability shown; with `dpe=D` the checkbox appears and ticking it changes the count and figures.
- [ ] **Step 4: Land.** Terrain / « Terrain à bâtir » on a rural parcel → not-enough message, land area pre-filled; « Autre » → a wide range or the message.
- [ ] **Step 5: Edge cases.** Surface empty, `0`, `-3`, `abc`, `99999999` → field message and no request to `/mutations`; a parcel in Moselle → no estimator; `dvf-api.data.gouv.fr` blocked → not-enough message, rest of the panel as before, no uncaught error.
- [ ] **Step 6: Races and navigation.** Change the surface three times quickly → final result matches the last value; click a comparable → map pans, focus outline shown, selection and estimate unchanged; select another parcel → form empty, tint removed; browser back → previous parcel and estimate restored.
- [ ] **Step 7:** No `fetch(` outside `api.ts`; `npx vitest run`, `npx astro check`, `npm run build` pass. Commit `fix(estimate): browser verification fixes` if anything changed.
