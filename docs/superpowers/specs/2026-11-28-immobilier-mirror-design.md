# Immobilier explorer mirror — design

Date: 2026-11-28

## Intent

Rebuild the property price explorer at
`https://explore.data.gouv.fr/fr/immobilier` as our own site, fed by the same
live public data. The mirror is the starting point: once it matches the
original, new features will be added on top (not yet defined). So the code must
be easy to extend, and the mirror itself should not invent features.

## Goals

- Same behaviour as the original immobilier page: drill-down price map, side
  panel with stats and charts, property-type filter, search, sales table tab.
- Same data sources, called live from the browser.
- Same URL query parameters, so a link to the original works on the mirror
  when the host is swapped.
- Stack decided by the owner: Astro, SolidJS, Tailwind CSS.

## Non-goals

- The other explore.data.gouv.fr tools (entreprises, carburants, inclusion,
  tabular explorer…).
- English version. French UI only (builder's call: the owner did not object).
- Any backend, database, or data copy.
- New features beyond the original.

## Anti-goals

- Looking like an official French State site. The original uses the DSFR
  design system (Marianne logo, "République Française" block), which is
  reserved for government sites. Do not use DSFR, the Marianne typeface or
  logo, or the data.gouv.fr name/logo as our branding. Keep the layout and
  behaviour; use a neutral Tailwind look. Data attribution in a footer/map
  attribution is required and fine ("Données : DVF, data.gouv.fr / DGFiP",
  IGN, OpenMapTiles/OSM).

## Constraints

- Empty project folder, not a git repo yet. Node 24 / npm 11 available.
- All APIs below are public, need no key, and send
  `access-control-allow-origin: *` (verified 2026-11-28).
- The API is not ours: it can change or rate-limit. Keep every remote call in
  one module so it can later be swapped for a proxy.

## Approaches considered

- **A. One static Astro page with a single Solid app inside it — chosen by
  the owner.** Astro serves the shell (layout, header, footer, Tailwind); one
  Solid component, loaded client-side only (`client:only="solid-js"`), holds
  map, panel, filters, search and the sales table. One store synced to the URL.
  Deploys as static files. Astro does little, which is fine: the page is
  entirely interactive.
- **B. Several Solid islands sharing state.** More Astro-idiomatic, but map,
  panel and table all depend on the same selection, so it adds cross-island
  store wiring for no visible gain.
- **C. Astro with a server proxying the APIs.** Enables caching and mixing in
  our own data later, but needs server hosting the mirror does not require.
  A can move to C later by changing the API module only.

## Reference

The original is a Vue 2 app using MapLibre GL and Chart.js 3. Its minified
bundle is the source of truth for any behaviour this document does not spell
out: load `https://explore.data.gouv.fr/fr/immobilier`, the bundle is
`/js/app.<hash>.js`. Use it and the live site to settle details (labels,
number formatting, zoom behaviour). When this document and the live site
disagree on behaviour, the live site wins — except for branding (see
anti-goals).

## Data sources

Base: `https://dvf-api.data.gouv.fr`

| Endpoint | Returns |
|---|---|
| `/nation/mois` | monthly series for France |
| `/departement` | one row per département (totals) |
| `/epci` | one row per EPCI (totals) — colours the France-level map |
| `/departement/{dep}` | monthly series for a département |
| `/departement/{dep}/communes` | one row per commune of the département |
| `/commune/{insee}` | monthly series for a commune |
| `/commune/{insee}/sections` | one row per cadastral section |
| `/section/{sectionId}` | monthly series for a section (id = 10 chars, e.g. `715220000B`) |
| `/distribution/{code}` | price/m² histogram; `code` = `nation`, dep, commune or section code |
| `/mutations/{insee}/{section5}` | all sales in a section (parcel id chars 0–5 and 5–10) |
| `/dpe-copro/{parcelId}` | `{data: {dpe: [], copro: []}}` for a parcel (14 chars) |
| `/dvf?{level}={code}&page={n}` | paginated raw sales table (`tableau` tab); level key is `dep`, `com`, `section` or `parcelle` |
| `/dvf/csv/?{level}={code}` | CSV download (`tableau` tab) |

Stat rows share one shape: `c` code, `n` name, `p` parent code, `d` month
(`YYYY-MM`, series only), counts `m` (maisons), `a` (appartements), `l`
(locaux), `am` (both homes), medians €/m² `m_m`, `m_a`, `m_l`, `m_am`. Values
can be `null`.

Filter → median field: `tous`→`m_am`, `maison`→`m_m`, `appartement`→`m_a`,
`local`→`m_l`.

Distribution shape: `{code_geo, appartement, maison, apt_maison, local}`,
each `{xaxis: [[min,max]…], yaxis: [count…]}` or nulls.

Sales rows (`/mutations`, `/dvf`) use the standard DVF "géolocalisées" column
names (`id_mutation`, `date_mutation`, `nature_mutation`, `valeur_fonciere`,
`adresse_*`, `id_parcelle`, `type_local`, `surface_reelle_bati`,
`nombre_pieces_principales`, `surface_terrain`, …).

Map tiles (all on `https://openmaptiles.geo.data.gouv.fr`):

- Base map: `/data/planet-vector.json` (OpenMapTiles schema), fonts
  `/fonts/{fontstack}/{range}.pbf`, sprite
  `https://openmaptiles.github.io/osm-bright-gl-style/sprite`.
- Administrative boundaries: `/data/decoupage-administratif.json`, source
  layers `departements`, `epcis`, `communes`, `regions`.
- Cadastre: `/data/cadastre-dvf.json`, source layers `sections`, `parcelles`
  (parcels carry a `dvf` property when they have sales), `batiments`.
- Optional aerial imagery as in the original:
  `https://data.geopf.fr/wmts?layer=ORTHOIMAGERY.ORTHOPHOTOS&style=normal&tilematrixset=PM&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image%2Fjpeg&TileMatrix={z}&TileCol={x}&TileRow={y}`

Search and lookups:

- Address search: `https://data.geopf.fr/geocodage/search/?q=…`
- Parcel search: `https://data.geopf.fr/geocodage/search?index=parcel&q=…`
- Communes/départements: `https://geo.api.gouv.fr/communes?…`,
  `/departements?…` (also reverse lookup by `lat`/`lon`).

## Behaviour

**Levels.** Selection moves through `fra` → `departement` → `commune` →
`section` → `parcelle`. Clicking an area on the map selects it and zooms in;
a breadcrumb in the panel goes back up.

**Map colouring.** Each level colours the children of the current selection by
the active filter's median €/m²:

- France: EPCIs (from `/epci`), with département outlines.
- Département selected: its communes.
- Commune selected: its sections (shown zoom 10–14).
- Section selected: parcels with sales are highlighted (zoom ≥ 14, filter
  `["has","dvf"]`, translucent blue); the selected parcel is emphasised.

Colour scale: linear over `[min, median, max]` of the visible children's
values → `#028758`, `#FFF64E`, `#CC000A`. Legend shows min rounded down to
100, median rounded up to 100, max rounded up to 1000. Areas with no value are
uncoloured. Hovering an area shows a tooltip with its name and median.
Rotation and pitch are disabled.

**Side panel** for the current selection:

- Title/breadcrumb, median €/m² and number of sales for the active filter.
- Price history line chart from the monthly series, comparing the selection
  to its parent levels as the original does.
- Price distribution bar chart from `/distribution`.
- At parcel level: list of sales for that parcel (from `/mutations`, filtered
  by `id_parcelle`), grouped by mutation, with date, price, type, surface,
  rooms; neighbouring parcels' sales as in the original; DPE/copropriété
  block when `/dpe-copro` returns data.
- The panel can be collapsed.

**Filter.** `tous` / `maison` / `appartement` / `local`. Changes map colours,
headline figures and charts.

**Search.** One box: address, commune, département or parcel; choosing a
result moves the map and sets the selection.

**Tabs.** The original has four (`carte`, `tableau`, `faq`, `sources`); the
mirror has three.

- `carte`: everything above.
- `tableau`: raw sales table from `/dvf` for the URL's `level`/`code`
  (mapped to `dep`/`com`/`section`/`parcelle`); with no selection, a
  département picker only. Further pages load on scroll. CSV download via
  `/dvf/csv/`.
- `sources` (owner's decision): a short plain page listing the datasets used
  (DVF, cadastre, découpage administratif, DPE, registre des copropriétés,
  IGN/OpenMapTiles) with links to their data.gouv.fr pages. No embedded
  data.gouv.fr widgets, no copied prose.
- `faq` (owner's decision): not built. `onglet=faq`, like any unknown value,
  falls back to `carte`.

**URL.** Query parameters mirror the original and are kept in sync both ways:
`onglet` (`carte`|`tableau`|`sources`), `filtre`, `level`, `code`, `lat`, `lng`, `zoom`.
Example that must work: `?onglet=carte&filtre=tous&code=715220000B1249&level=parcelle&lat=46.60008&lng=4.98873&zoom=17.51`.
Path: serve the page at `/fr/immobilier` (and redirect `/` to it) so original
links work by swapping the host.

**Also in scope, as on the live site** (builder's call, from the reference
bundle): the cascading picker département → commune → arrondissement →
section → parcelle (uses
`https://cadastre.data.gouv.fr/bundler/cadastre-etalab/communes/{code}/geojson/{sections|parcelles}`,
CORS open); the outbound link cards at parcel level (ARCEP, Géorisques,
Géoportail de l'urbanisme, Go Rénove, acceslibre, registre des copropriétés);
level changes driven by zoom; the "no data" notice for départements 57, 67,
68 and 976 (not covered by DVF).

**Left out as State branding** (builder's call): the DSFR header and the
"Donnez votre avis" tally.so feedback links. Site name: neutral placeholder
"Immo Pricing". "Dernière mise à jour": derived from the latest month in
`/nation/mois` instead of the original's hard-coded text.

**Hosting** (builder's call): assume a domain root on a plain static host;
`/` redirects to `/fr/immobilier` with a static redirect page that carries
the query string over.

**Failures.** A failed or empty API response shows an empty state in the
affected block ("Pas de données"); the rest keeps working.

## Structure (builder's call, adjust freely)

```
src/pages/fr/immobilier.astro   shell, mounts <App client:only="solid-js" />
src/layouts/Base.astro          header, footer with attributions
src/app/App.tsx                 tabs, layout
src/app/store.ts                selection/filter/view state + URL sync
src/app/api.ts                  every remote call, with in-memory cache by URL
src/app/map/                    MapLibre setup, layers, colour scale
src/app/panel/                  stats, charts, sales list, DPE/copro
src/app/search/                 search box
src/app/tableau/                sales table tab
```

Libraries: `astro`, `@astrojs/solid-js`, `solid-js`, `tailwindcss` (v4 via
its Vite plugin), `maplibre-gl`, `chart.js`. TypeScript.

## Left to the builder

- Exact visual design within "neutral Tailwind, same layout as the original"
  (map filling the screen, panel on the left, stacked on mobile).
- Base-map style JSON (an OSM-Bright-like style over `planet-vector`).
- Exact zoom thresholds and fly-to behaviour — match the live site.
- Colour interpolation implementation (the original uses d3-scale; a small
  hand-written interpolation is fine).
- Test approach: unit tests for pure logic (URL ↔ state, colour scale, parcel
  id parsing, sales grouping); manual/browser check of the map against the
  original using the example URL above.
