# Any parcel selectable, and parcels grouped into one property — design

Date: 2026-11-28

## Intent

The owner judges the price of a property picked on the map. Two things get
in the way today: a parcel that was never sold cannot be clicked (the click
selects its section instead), and a property is often several parcels
(house + garden, a field in pieces) while the app only knows one at a time,
so the land area used by the estimator is wrong.

## Goals

- Every parcel on the map can be selected, sold or not.
- A selection can hold several parcels treated as one property ("the
  group"): joined automatically when a sale proves they went together,
  added or removed by hand otherwise.
- The estimator uses the group: combined land area, and past sales of any
  parcel of the group count as "ce bien".

## Non-goals

- Knowing the actual owner. Neither DVF nor the cadastre carries it, and
  for individuals it is not published. The owner chose evidence from sales
  plus manual grouping over the legal-entities file (companies and public
  bodies only, large downloads, needs a data pipeline).
- Changing what a single sold parcel shows today.
- Guessing groups from geometry (shared buildings, adjacency).

## Anti-goals

- Suggesting the app knows who owns what. The wording says "vendues
  ensemble" and "parcelles du bien", never "même propriétaire".

## Approaches considered

- **A. Sale evidence + manual grouping — chosen by the owner.** Works for
  every parcel, no new data source, honest about what is known.
- **B. Legal-entities ownership file.** Real owner names, but only for
  companies and public bodies, and needs prepared, hosted data.
- **C. Sale evidence only.** Nothing to build beyond the click, but a
  never-sold parcel — the case that started this — would never get a group.

## Behaviour

### Selecting any parcel

- From zoom 14, a click on any parcel selects it. Sold parcels keep their
  blue tint; unsold ones have no tint but show the pointer cursor.
- Consequence (design call): from zoom 14 a map click no longer selects a
  section. Sections stay reachable through the breadcrumb, the picker and
  zooming out.
- An unsold parcel's panel shows « Aucune vente enregistrée », the
  estimator, and the DPE / copropriété / links blocks when they have data.
- The property-type filter still only changes which parcels are tinted.

### The group

- The selected parcel is the **main parcel** (`code`, unchanged). The other
  parcels of the property are the **group**, kept in the URL as a new
  parameter `avec` (comma-separated parcel ids, appended after the
  estimator parameters; absent when empty). Only read at parcel level.
  Limit: 60 parcels (raised from 20 during the build: real sales cover
  40+ parcels), same commune as the main parcel; anything else in the
  URL is dropped.
- **Automatic.** When a parcel is selected in the app (click, picker,
  search, link in a sale card) and it has sales, the group is filled with
  the other parcels of its **most recent** sale (design call: older sales
  may predate a split). It is filled once, when the sales arrive; it is
  not re-applied after the user edits the group. A page opened from a link
  uses the link's `avec` as it is, even when absent.
- **By hand.** Ctrl/Cmd-click on a parcel adds it to the group, or removes
  it if it is already in. For touch screens and discoverability the panel
  has a button « Ajouter des parcelles » that makes plain clicks do the
  same until it is switched off (it switches off when the selection
  changes). Ctrl/Cmd-click on the main parcel does nothing.
- Selecting another parcel (plain click) or leaving parcel level empties
  the group, like the estimator fields. Group edits replace the history
  entry.
- **On the map**, group parcels are drawn like the selected parcel. The
  existing lighter tint for parcels sold together stays as it is.
- **In the panel**, a block « Parcelles du bien » sits above « Ventes sur
  la parcelle », shown when the group is not empty or add mode is on: one
  line per parcel (short id, area in m² when its tile is loaded, « — »
  otherwise), a remove button on each group parcel, the total area, and
  for auto-filled groups the note « Parcelles vendues ensemble le
  JJ/MM/AAAA ».
- « Ventes sur la parcelle » lists the sales that include any parcel of
  the property (main or group). With an empty group this is exactly
  today's list.
- DPE, copropriété and links keep describing the main parcel only
  (design call).

### Estimator

- Land-area pre-fill is the sum of the areas of the main parcel and the
  group; left empty if any area is unknown. If the group changes while the
  field still holds the value that was pre-filled, it is updated;
  a value typed by the user is never overwritten.
- « Ce bien »: Maison — a clean sale whose home is on any parcel of the
  property; Terrain — a clean sale that includes any parcel of the
  property. Appartement — unchanged (same building = main parcel).
- Distances and the search origin stay on the main parcel.

## Known limits

- Sale evidence only covers parcels of the main parcel's section (the
  sales endpoint returns one section at a time).
- Areas come from the map tiles, so they are unknown for a parcel that is
  not on screen.

## Left to the builder

- Module layout; where the "already auto-filled / edited" flag lives.
- Exact wording and layout within the panel's existing look.
- TDD for the pure parts (URL parsing of `avec`, group toggle rules,
  most-recent-sale choice, area sum, own-sale matching with a group).
