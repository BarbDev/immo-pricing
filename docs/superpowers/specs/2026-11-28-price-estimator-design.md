# Price estimator — design

Date: 2026-11-28

## Intent

The owner wants to judge the price of a property they select on the map,
including one that has never been sold: an estimate of what it is probably
worth, built from comparable sales, compared fairly — per m², and with the
energy rating visible. Typical use: looking at a listing or a property they
know, and asking "is this price fair?".

This is the first feature added on top of the mirror
(`docs/superpowers/specs/2026-11-28-immobilier-mirror-design.md`).

## Goals

- For any selected parcel, estimate the price of a house, an apartment or a
  plot of land from details the user enters.
- Show the evidence: the comparable sales used, each with its price per m²
  and its energy rating when known, so the user can judge the estimate.
- Be honest about uncertainty: a range, not a single number, and a clear
  signal when there are too few comparables.

## Non-goals

- Changing existing behaviour. Everything the mirror does stays as it is —
  in particular, clicking a parcel that has sales still shows those sales.
  This feature only adds (owner's decision).
- Adjusting the estimate by energy rating. Ratings are shown, and can be used
  to narrow the comparables, but no percentage correction is applied (owner's
  decision).
- A server, a database, or a trained statistical model (owner chose the
  in-browser comparable-sales approach).
- Estimating rents, commercial premises, or whole buildings.

## Anti-goals

- A confident-looking number with nothing behind it. If the data is thin the
  feature must say so rather than produce a figure.
- Presenting the result as an official or professional valuation.

## Constraints

- Same stack and rules as the mirror: Astro + SolidJS + Tailwind, static
  site, every remote call inside `src/app/api.ts`, French UI, TDD for pure
  logic, state that matters in the URL.
- Data available (all already wrapped in `api.ts`):
  - `sectionSales(section)` → every sale row of a cadastral section for the
    last ~5 years. Rows carry `valeur_fonciere`, `type_local`
    (`Maison`, `Appartement`, `Dépendance`, `Local industriel. commercial ou
    assimilé`), `surface_reelle_bati`, `nombre_pieces_principales`,
    `nature_culture`, `surface_terrain`, `id_parcelle`, `date_mutation`,
    `longitude`, `latitude`. `groupSales()` in `src/app/panel/sales.ts`
    already groups rows into sales.
  - `children('commune', insee)` → the commune's sections that have sales.
  - `series(level, code)` → monthly median €/m² per type for France,
    département, commune, section.
  - `dpeCopro(parcel)` → energy rating(s) of the buildings on ONE parcel
    (`classe_bilan_dpe` A–G, `periode_construction_dpe`,
    `surface_habitable_immeuble`). There is no bulk endpoint (checked:
    section and commune codes return empty), so ratings cost one request per
    parcel.
  - `cadastreList(commune, 'sections')` → section outlines (GeoJSON), to find
    which sections are near a parcel. `locate('parcelle', id)` → a point for
    the parcel. Parcel tiles carry `contenance` (land area in m²).
- Known data limits the design must respect:
  - One price can cover several lots and parcels; price ÷ m² is only
    meaningful for sales of a single home.
  - Land sold together with a building has no price of its own.
  - The energy rating is the building's current one, not the rating at the
    sale date, and many parcels have none.
  - Départements 57, 67, 68 and 976 have no sales data.

## Approaches considered

- **A. Comparable sales computed in the browser — chosen by the owner.**
  Take recent sales of the same kind and similar size around the parcel,
  bring them to today's price level, and report the spread of their price per
  m² applied to the user's surface, with the sales listed. No server; every
  number can be checked. Weak where sales are few, which the UI must show.
- **B. Statistical model trained on national data.** Potentially more
  precise and able to weigh rating, but needs an offline pipeline, hosting or
  large pre-computed files, and yields a number the user cannot verify.
- **C. Area median × surface.** Trivial, but ignores size effects, mixes
  property kinds and has no place for rating.

Rating handling within A: **show only — chosen by the owner** (each
comparable shows its rating; the user can restrict comparables to similar
ratings). The alternative, a percentage correction per rating class taken
from a published study, was set aside.

## Behaviour

### Where it lives

At parcel level (`level=parcelle`), the side panel gains a section
**« Estimer ce bien »**, placed after « Ventes sur la parcelle » and before
the DPE block. It is present whether or not the parcel has sales. It is
hidden in départements without data.

### Inputs

| Field | Values | Notes |
|---|---|---|
| Type de bien | Maison · Appartement · Terrain | required |
| Surface habitable (m²) | number > 0 | Maison / Appartement; required |
| Surface du terrain (m²) | number > 0 | Terrain: required, pre-filled with the parcel's cadastral area (`contenance`, read from the map tile when it is loaded; left empty otherwise). Maison: optional, pre-filled, shown for information only |
| Nature du terrain | Terrain à bâtir · Autre (agricole, naturel, jardin) | Terrain only; required |
| Nombre de pièces | integer | optional, information only |
| Classe énergie | A–G or « inconnue » | optional; pre-filled when `dpeCopro` gives exactly one class for the parcel |

Nothing is fetched or computed until the required fields are valid. The
inputs live in the URL so an estimate can be shared and survives a reload
(builder's call: parameter names `est`, `surf`, `terrain`, `nature`,
`pieces`, `dpe`). Design call: they are dropped whenever the selected parcel
changes or the selection leaves parcel level, so pre-filled values never
carry over to another parcel; the back button restores them.
Existing parameters and their order are untouched.

### Finding comparables

1. **Candidate sales.** Load the parcel's section, then the nearest other
   sections of the same commune (by distance from the parcel to the section
   outline), one at a time, until there are enough comparables or a cap is
   reached. Builder's call on the numbers; starting values: enough = 12
   after all filters below, cap = 8 sections (Terrain: up to 30 sections,
   because land sales are rare). `/mutations` returns each row several
   times: de-duplicate (the existing `groupSales()` does).
2. **Clean sales only.**
   - Maison / Appartement: the sale contains exactly one home (`Maison` or
     `Appartement`) of the requested type; outbuildings (`Dépendance`) are
     allowed; no commercial premises; `valeur_fonciere` and the home's
     `surface_reelle_bati` present and > 0; `nature_mutation` is `Vente`.
   - Terrain: the sale contains no building at all; land rows only;
     total `surface_terrain` > 0. « Terrain à bâtir » keeps sales whose land
     nature is building land (`terrains à bâtir`, strict — design call:
     `sols`, gardens and sales with no land nature are NOT building land);
     « Autre » keeps the rest. Known consequence, accepted and to be told to
     the user by the not-enough-comparables message: building-land estimates
     will often have too few comparables (e.g. 4 such sales in all of
     Simandre in five years), and « Autre » pools farmland, woodland and
     gardens, so its range is wide.
3. **Similar size.** Surface within ±30 % of the user's; widened to ±50 %
   when fewer than 5 remain (stated in the result). For Terrain the surface
   is the sale's total land area.
4. **Today's level** (Maison / Appartement only). Each comparable's price is
   multiplied by the ratio of the département's recent median €/m² for that
   type to its median around the sale date (12-month windows, from
   `series('departement', dep)`). If the series cannot support it, no
   adjustment is made and the result says so. Land is never adjusted (no
   index exists) and the result says so.
5. **Rating filter (optional).** When the user gave a class and ticks
   « Uniquement les biens de classe proche », keep comparables whose building
   rating is within one class. Offered only when at least 5 comparables would
   remain.
6. **Too many is normal in cities** (a Paris section has 170 similar-size
   apartment sales). Design call: rank the comparables by distance to the
   parcel, then most recent first, and keep the 30 best. Those 30 are both
   the computation set and the list, so the figure always matches the
   evidence shown under it. Step 5 filters within those 30; a comparable
   with no known rating is dropped when the box is ticked.
7. Extreme values (builder's call: outside 1.5 × IQR) are excluded from the
   computation but stay visible in the list, marked as excluded.

### Result

```
Estimation                               12 ventes comparables
┌────────────────────────────────────────────────────────────┐
│  142 000 €  —  168 000 €  —  189 000 €                     │
│  bas          médian         haut                          │
│  2 030 – 2 700 €/m² pour 70 m²                             │
└────────────────────────────────────────────────────────────┘
Fiabilité : moyenne — 12 ventes dans 3 sections, 2021–2026
Prix ramenés au niveau d'aujourd'hui (indice départemental).

Ventes comparables
 185 000 €  · 03/2025 · Maison 4 p · 72 m² · 2 569 €/m² · DPE D · à 180 m
 151 000 €  · 11/2023 · Maison 3 p · 66 m² · 2 288 €/m² · DPE —  · à 320 m
 …
```

- Low / median / high = 1st quartile, median, 3rd quartile of the
  comparables' adjusted price per m², times the user's surface, rounded to
  the nearest 1 000 €.
- Reliability label from the number of comparables and their spread
  (builder's call on thresholds). Fewer than 5 comparables after widening:
  no figure, message « Pas assez de ventes comparables pour estimer », list
  still shown.
- Each comparable shows price, date, type and rooms, surface, price per m²
  (adjusted, with the original on hover or beside it), energy rating when
  known, and distance from the parcel. For houses, also the land area.
- Comparables are highlighted on the map while the estimate is shown.
  Clicking a comparable in the list does NOT change the selection (design
  call: that would discard the estimate): it centres the map on that parcel
  and emphasises it, and the estimate stays.
- Maison and Terrain: if the selected parcel itself has clean sales of the
  same type, they appear first in the list, marked « ce bien », and are not
  used in the computation (they are the thing being judged).
- Appartement (design call): the parcel is the whole building, and the data
  cannot tell which flat is the user's. Other sales on the same parcel are
  ordinary comparables at distance 0 — the best evidence there is — labelled
  « même immeuble ». No « ce bien » marking.
- A fixed note under the result: « Estimation indicative calculée à partir
  des ventes enregistrées (DVF). Ce n'est pas une expertise. »

### Energy ratings of comparables

Fetched with `dpeCopro` per comparable parcel, only for the comparables
displayed (at most the 30 kept above), a few at a time, cached.
A parcel with several rated buildings shows all distinct classes. Ratings
load after the estimate; the estimate does not wait for them. The rating
filter becomes available once they have loaded.

### Failure and edge cases

- Any API failure degrades the affected part only: no ratings → « DPE — »;
  no section outlines → use the parcel's own section only; no sales → the
  not-enough-comparables message.
- Changing the selection or the inputs mid-load never shows results for the
  previous parcel or inputs.
- Invalid input (empty, zero, negative, non-numeric, absurdly large) shows a
  field message and computes nothing.

## Structure (builder's call)

```
src/app/estimate/comparables.ts   clean-sale rules, size and rating filters (pure)
src/app/estimate/estimate.ts      time adjustment, quartiles, reliability (pure)
src/app/estimate/nearby.ts        ordering sections by distance (pure)
src/app/estimate/Estimator.tsx    form + result + list
src/app/url.ts, store.ts          estimator inputs in the URL
src/app/map/…                     highlight layer for comparables
tests/…                           one file per pure module
```

## Left to the builder

- Exact thresholds named above as builder's calls.
- Wording and layout of the form and result within the panel's existing
  look.
- How many sections to load in parallel versus one at a time, as long as the
  nearest-first rule and the cap hold.
- Whether distance is measured to the sale's own coordinates or its parcel.
