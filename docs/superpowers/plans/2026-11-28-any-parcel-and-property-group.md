# Any Parcel + Property Group Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every parcel is selectable, and a selection can hold several parcels treated as one property by the panel and the estimator.

**Architecture:** The main parcel stays `state.code`; the other parcels live in a new URL field `avec`. Pure rules (toggle, automatic group, area sum) go in `src/app/group.ts`; the map gets a transparent hit layer over all parcels; `Parcel.tsx` and the estimator read the group from the store.

**Tech Stack:** Astro 7, SolidJS 1.9, Tailwind 4, MapLibre GL 6, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-11-28-any-parcel-and-property-group-design.md`

## Global Constraints

- Every remote call stays inside `src/app/api.ts`. French UI. TDD for pure logic.
- Existing URL parameters and their order are untouched; `avec` is appended last, absent when empty.
- Group limit: 20 parcels, same commune (first 5 characters) as the main parcel.
- Wording never says « même propriétaire »: use « vendues ensemble », « parcelles du bien ».
- A single sold parcel with an empty group shows exactly what it shows today.
- Test command for every task: `npx vitest run`; before each commit also `npx astro check`.

## Review Focus

- `avec` in a hand-edited link holding junk, the main parcel, duplicates, another commune's parcel, or 30 ids → silently reduced to a valid list (Task 1 tests).
- Sales arriving after the user already edited the group → the automatic group must not overwrite the edit (Task 3, flag cleared by `toggleGroup`; `autoGroup` itself tested in Task 1).
- Changing the property-type filter on a parcel must not re-run the automatic group (Task 3: fill is one-shot per selection).
- A group parcel whose tile is not loaded → area « — », no total, no land pre-fill (Task 1 `totalArea` test).
- Ctrl-click when no parcel is selected, or on the main parcel → plain selection / nothing (Task 1 `toggle` test, Task 2 browser check).

---

### Task 1: Group rules, URL and store

**Files:**
- Create: `src/app/group.ts`, `tests/group.test.ts`
- Modify: `src/app/url.ts`, `src/app/store.ts`, `tests/url.test.ts`

**Interfaces:**
- Produces (`group.ts`):
  - `MAX_GROUP = 20`
  - `cleanGroup(ids: string[], main: string): string[]` — keeps valid parcel codes (`levelOfCode(id) === 'parcelle'`) of the main parcel's commune, drops the main parcel and duplicates, keeps the first 20.
  - `toggle(group: string[], main: string, id: string): string[]` — removes `id` if present, else appends it then applies `cleanGroup`; `id === main` returns `group` unchanged.
  - `autoGroup(sales: Mutation[], main: string): { parcels: string[]; date: string } | null` — the most recent sale (by `date`) that includes `main` and at least one other parcel that survives `cleanGroup`; null otherwise.
  - `totalArea(areas: (number | null)[]): number | null` — sum, or null if any is null or the list is empty.
- Produces (`url.ts`): `AppState.avec: string[]` (default `[]`); parsed only at parcel level via `cleanGroup(p.get('avec').split(','), code)`; `toQuery` appends `avec=a,b` after `dpe` when non-empty.
- Produces (`store.ts`):
  - `select()` also resets `avec: []`, sets `addMode` false, `groupDate` null and arms the automatic fill.
  - `setGroup(ids: string[], auto?: { date: string })` — replaceState; disarms the automatic fill; sets `groupDate` to `auto?.date ?? null`.
  - `toggleGroup(id: string)` — `setGroup(toggle(state.avec, state.code, id))`, only at parcel level.
  - `autoFillArmed(): boolean` — true only between an in-app `select()` and the next `setGroup`; false after `initStore` / popstate.
  - signals `addMode` / `setAddMode`, `groupDate` (ISO date of the sale behind an automatic group, or null).

- [ ] **Step 1: Write failing tests** in `tests/group.test.ts` and `tests/url.test.ts`. With `M = '71522000AB0001'`, `A = '71522000AB0002'`, `B = '71522000AC0003'`, `X = '69381000AB0010'`:
  - `cleanGroup([A, M, A, 'junk', X, B], M)` → `[A, B]`; 25 valid ids → length 20.
  - `toggle([], M, A)` → `[A]`; `toggle([A], M, A)` → `[]`; `toggle([A], M, M)` → `[A]`; `toggle(` 20 ids `, M, new)` → unchanged length 20.
  - `autoGroup`: sales `[{date:'2024-05-01', parcels:[M,A]}, {date:'2020-01-01', parcels:[M,B]}]` → `{ parcels:[A], date:'2024-05-01' }`; most recent sale has only `M` but an older has `[M,B]` → the older one (`[B]`); no sale with `M` → null.
  - `totalArea([100, 250])` → 350; `[100, null]` → null; `[]` → null.
  - URL: `parseQuery('?level=parcelle&code='+M+'&avec='+A+',junk,'+M)`.avec → `[A]`; `avec` ignored at `level=section`; `toQuery` ends with `&avec=A,B` and omits it when empty; round-trip keeps the earlier parameters' order.
- [ ] **Step 2: Run** `npx vitest run tests/group.test.ts tests/url.test.ts` — Expected: FAIL (module / field missing).
- [ ] **Step 3: Implement** `group.ts`, the `url.ts` field and the `store.ts` additions above.
- [ ] **Step 4: Run** `npx vitest run` — Expected: all pass. `npx astro check` — 0 errors.
- [ ] **Step 5: Commit** `feat(group): property group rules, URL field and store`.

### Task 2: Every parcel clickable; group on the map

**Files:**
- Modify: `src/app/map/style.ts`, `src/app/map/MapView.tsx`

**Interfaces:**
- Consumes: `state.avec`, `toggleGroup`, `addMode` from Task 1.

- [ ] **Step 1:** In `style.ts` add layer `parcelles_hit` (fill, source `cadastre`, source-layer `parcelles`, minzoom 14, no filter, `fill-color: rgba(0,0,0,0)`) directly before `parcelles_fill`.
- [ ] **Step 2:** In `MapView.tsx`: `targetAt` queries and picks `parcelles_hit` instead of `parcelles_fill`; the `parcelle_selected` filter becomes `['in', ['get','id'], ['literal', parcelle ? [parcelle, ...state.avec] : []]]`; in the click handler, when `state.level === 'parcelle'`, the target is a parcel and (`e.originalEvent.ctrlKey || metaKey || addMode()`), call `toggleGroup(t.code)` and return — placed before the "same selection" early return's `select`, and a click on the main parcel in that mode does nothing.
- [ ] **Step 3: Run** `npx vitest run` and `npx astro check` — Expected: pass, 0 errors.
- [ ] **Step 4: Browser check** (headless script, dev server): at zoom 17 click an untinted parcel → URL `level=parcelle&code=<its id>`; Ctrl-click a neighbour → URL gains `avec=<id>` and `parcelle_selected` renders 2 features; Ctrl-click it again → `avec` gone; plain click on a sold parcel still selects it.
- [ ] **Step 5: Commit** `feat(map): select any parcel, ctrl-click to group`.

### Task 3: Panel — « Parcelles du bien », automatic group, sales of the property

**Files:**
- Modify: `src/app/panel/Parcel.tsx`

**Interfaces:**
- Consumes: `autoGroup`, `totalArea` (Task 1); `state.avec`, `setGroup`, `toggleGroup`, `autoFillArmed`, `addMode`, `setAddMode`, `groupDate` (Task 1); `parcelArea` from `MapView`.

- [ ] **Step 1:** Automatic group: an effect that, once `rows` has loaded for the current parcel and `autoFillArmed()`, computes `autoGroup(groupSales(rows), parcel())` on the UNFILTERED sales and calls `setGroup(found.parcels, { date: found.date })` when found, else `setGroup([])` (disarms). It must not depend on `state.filtre`.
- [ ] **Step 2:** `here` becomes the sales including any of `[parcel(), ...state.avec]` (then `matchesFiltre`). `SaleCard` keeps receiving the main parcel.
- [ ] **Step 3:** Block « Parcelles du bien » above « Ventes sur la parcelle », shown when `state.avec.length || addMode()`: one line per parcel (main first, `shortId`, `entier(area) m²` or « — »), a « Retirer » button on group parcels (`toggleGroup`), « Total : N m² » when `totalArea` is not null, note « Parcelles vendues ensemble le {dateFr(groupDate())} » when `groupDate()`. Under it, always visible at parcel level, a toggle button « Ajouter des parcelles » / « Terminer » (`setAddMode`), with the hint « Cliquez sur les parcelles à ajouter (ou Ctrl + clic à tout moment). » while on. Areas are read in a memo that also tracks a map-idle tick if needed so they appear once tiles load (builder's call).
- [ ] **Step 4: Run** `npx vitest run`, `npx astro check` — pass, 0 errors.
- [ ] **Step 5: Browser check:** select a parcel known to be sold with others (find one via `/mutations`) by clicking it → `avec` filled, note with date shown, total shown; « Retirer » one → stays removed after changing the type filter; reload the page → same group; open the same parcel by link without `avec` → no group; unsold parcel → « Aucune vente enregistrée » + estimator form.
- [ ] **Step 6: Commit** `feat(panel): property parcels block and automatic grouping`.

### Task 4: Estimator uses the property

**Files:**
- Modify: `src/app/estimate/comparables.ts`, `src/app/estimate/load.ts`, `src/app/estimate/Estimator.tsx`, `tests/comparables.test.ts`, `tests/load.test.ts`

**Interfaces:**
- Changes: `splitOwn<T>(list: T[], property: string[], kind: Kind)` — maison: `property.includes(c.parcel)`; terrain: `c.parcels.some((p) => property.includes(p))`; appartement unchanged.
- Changes: `loadComparables(src, parcel, origin, inputs, property: string[] = [parcel])`.

- [ ] **Step 1: Failing tests:** `splitOwn` — a house sale on a group parcel is `own` with `property = [M, A]` and a comparable with `[M]`; a land sale whose `parcels` include only `A` is `own` with `[M, A]`; appartement never own. `loadComparables(..., [PARCEL, OTHER])` returns the sale on `OTHER` in `own`. Update existing calls to the new `splitOwn` signature.
- [ ] **Step 2: Run** `npx vitest run tests/comparables.test.ts tests/load.test.ts` — Expected: FAIL on the new cases.
- [ ] **Step 3: Implement** the two signature changes. In `Estimator.tsx`: pass `[p, ...state.avec]`; add the group (joined) to `searchKey`; land pre-fill = `totalArea([p, ...avec].map(parcelArea))`; remember the last pre-filled value in a signal and, when `state.avec` changes while `state.est` is set and `state.terrain` is null or equals that value, write the new total (when not null).
- [ ] **Step 4: Run** `npx vitest run`, `npx astro check`, `npx astro build` — pass, 0 errors, build complete. `grep -rn "fetch(" src --include=*.ts --include=*.tsx | grep -v api.ts` — no output.
- [ ] **Step 5: Browser check:** parcel + one group parcel, choose « Terrain » → land field = sum of the two areas; add a third → field follows; type a value, add another → value kept; a past sale on a group parcel is listed « Ce bien ».
- [ ] **Step 6: Commit** `feat(estimate): estimate the whole property`.
