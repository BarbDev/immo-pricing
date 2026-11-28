import { For, Show, createEffect, createMemo, createResource, onCleanup, type Resource } from 'solid-js';
import { dpeCopro, locate, sectionSales } from '../api';
import Estimator from '../estimate/Estimator';
import { dateFr, entier, euros } from '../format';
import { autoGroup, totalArea } from '../group';
import { mapIdle, parcelArea } from '../map/MapView';
import {
  addMode, autoFillArmed, groupDate, select, setAddMode, setAdjacentParcels, setGroup, state, toggleGroup,
} from '../store';
import { forParcel, groupSales, linkCards, matchesFiltre, otherParcels, saleScope, type Mutation } from './sales';

// A resource keeps its previous value while it reloads: never show that under the new selection.
const current = <T,>(r: Resource<T>): T | undefined => (r.loading ? undefined : r());
const shortId = (parcel: string) => `${parcel.slice(5, 10).replace(/^0+/, '')} ${parcel.slice(10).replace(/^0+/, '')}`;

const COPRO_FIELDS: [string, string][] = [
  ['nom_usage_copropriete', "Nom d'usage de la copropriété"],
  ['numero_immatriculation', "Numéro d'immatriculation"],
  ['identification_representant_legal', 'Représentant légal'],
  ['syndicat_cooperatif', 'Syndicat coopératif'],
  ['nombre_total_lots', 'Nombre total de lots'],
  ['nombre_lots_usage_habitation', "Lots à usage d'habitation"],
];
const DPE_FIELDS: [string, string][] = [
  ['classe_bilan_dpe', 'Classe énergétique (DPE)'],
  ['classe_emission_ges', 'Émissions de gaz à effet de serre'],
  ['periode_construction_dpe', 'Période de construction'],
  ['surface_habitable_immeuble', "Surface habitable de l'immeuble (m²)"],
  ['nombre_niveau_immeuble', 'Nombre de niveaux'],
];

function Facts(props: { item: Record<string, unknown>; fields: [string, string][] }) {
  return (
    <dl class="rounded-md border border-slate-200 p-3 text-sm">
      <For each={props.fields.filter(([key]) => props.item[key] != null)}>
        {([key, label]) => (
          <div class="flex justify-between gap-3">
            <dt class="text-slate-600">{label}</dt>
            <dd class="text-right font-medium">{String(props.item[key])}</dd>
          </div>
        )}
      </For>
    </dl>
  );
}

function SaleCard(props: { sale: Mutation; parcel: string; property: string[] }) {
  const m = () => props.sale;
  const scope = () => saleScope(m().parcels, props.parcel, props.property);
  const others = () => scope().others;
  return (
    <li class="rounded-md border border-slate-200 p-3 text-sm">
      <div class="flex items-baseline justify-between gap-2">
        <span class="font-semibold tabular-nums">{euros(m().price)}</span>
        <span class="text-slate-600">{dateFr(m().date)}</span>
      </div>
      <div class="text-slate-600">{m().nature}<Show when={m().address}> · {m().address}</Show></div>
      <ul class="mt-1">
        <For each={m().lots}>
          {(l) => (
            <li>
              {l.type}
              <Show when={l.rooms}> / {l.rooms} p</Show>
              <Show when={l.surface}> — {entier(l.surface)} m²</Show>
            </li>
          )}
        </For>
        <For each={m().land}>{(l) => <li class="text-slate-600">Terrain ({l.nature}) — {entier(l.surface)} m²</li>}</For>
      </ul>
      <Show when={scope().via.length}>
        <p class="mt-2 text-xs text-slate-600">
          Vente d'une autre parcelle du bien : {scope().via.map(shortId).join(', ')}
        </p>
      </Show>
      <Show when={others().length}>
        <p class="mt-2 text-xs text-slate-600">
          Cette vente porte sur plusieurs parcelles. Parcelles complémentaires :{' '}
          <For each={others()}>
            {(id, i) => (
              <>
                <Show when={i() > 0}>, </Show>
                <button type="button" class="underline decoration-slate-300 hover:text-slate-900" onClick={() => select('parcelle', id)}>
                  {shortId(id)}
                </button>
              </>
            )}
          </For>
        </p>
      </Show>
    </li>
  );
}

export default function Parcel(props: { communeName: string }) {
  const parcel = () => state.code;
  // Keyed on the section so moving between parcels of a section does not refetch.
  const [rows] = createResource(() => state.code.slice(0, 10), sectionSales);
  const [extra] = createResource(parcel, dpeCopro);
  const [position] = createResource(parcel, (p) => locate('parcelle', p));

  const loading = () => rows.loading;
  const sales = createMemo(() => groupSales(current(rows) ?? []));
  // The property: the selected parcel and the parcels grouped with it.
  const property = () => [parcel(), ...state.avec];
  const here = createMemo(() =>
    sales().filter((m) => property().some((p) => m.parcels.includes(p)) && matchesFiltre(m, state.filtre)));
  const areas = createMemo(() => { mapIdle(); return property().map((id) => ({ id, area: parcelArea(id) })); });
  const total = () => totalArea(areas().map((a) => a.area));

  // Parcels sold with a freshly selected parcel join its property, once.
  createEffect(() => {
    const main = parcel();
    if (rows.loading || rows.error || !rows() || !autoFillArmed()) return;
    const found = autoGroup(sales(), main);
    setGroup(found?.parcels ?? [], found ?? undefined);
  });
  const dpe = () => (current(extra)?.dpe ?? []).filter((d) => d.classe_bilan_dpe != null);
  const copro = () => current(extra)?.copro ?? [];

  // Parcels sold together with this one are tinted on the map.
  createEffect(() => setAdjacentParcels(otherParcels(forParcel(here(), parcel()), parcel())));
  onCleanup(() => setAdjacentParcels([]));

  const links = () => {
    const p = current(position);
    return p ? linkCards({
      commune: parcel().slice(0, 5), communeName: props.communeName,
      lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)),
      bnbId: (dpe()[0]?.batiment_groupe_id as string | undefined) ?? null,
    }) : [];
  };

  return (
    <>
      <section>
        <Show when={state.avec.length || addMode()}>
          <h2 class="mb-2 text-sm font-medium">Parcelles du bien</h2>
          <ul class="mb-2 rounded-md border border-slate-200 p-3 text-sm">
            <For each={areas()}>
              {(a) => (
                <li class="flex items-baseline justify-between gap-3">
                  <span>{shortId(a.id)}</span>
                  <span class="flex gap-3">
                    <span class="tabular-nums text-slate-600">{a.area === null ? '—' : `${entier(a.area)} m²`}</span>
                    <Show when={a.id !== parcel()} fallback={<span class="w-12 text-right text-xs text-slate-500">choisie</span>}>
                      <button type="button" class="w-12 text-right text-xs underline decoration-slate-300 hover:text-slate-900"
                        onClick={() => toggleGroup(a.id)}>Retirer</button>
                    </Show>
                  </span>
                </li>
              )}
            </For>
            <Show when={total() !== null && state.avec.length}>
              <li class="mt-1 flex justify-between border-t border-slate-200 pt-1 font-medium">
                <span>Total</span><span class="mr-15 tabular-nums">{entier(total()!)} m²</span>
              </li>
            </Show>
          </ul>
          <Show when={groupDate()}>
            <p class="mb-2 text-xs text-slate-600">Parcelles vendues ensemble le {dateFr(groupDate()!)}.</p>
          </Show>
        </Show>
        <button type="button" aria-pressed={addMode()} onClick={() => setAddMode(!addMode())}
          class="rounded-md border border-slate-300 px-2 py-1 text-sm hover:bg-slate-50"
          classList={{ 'bg-slate-100': addMode() }}>
          {addMode() ? 'Terminer' : 'Ajouter des parcelles'}
        </button>
        <Show when={addMode()}>
          <p class="mt-1 text-xs text-slate-600">Cliquez sur les parcelles à ajouter (ou Ctrl + clic à tout moment).</p>
        </Show>
      </section>

      <section>
        <h2 class="mb-2 text-sm font-medium">Ventes sur la parcelle</h2>
        <Show
          when={here().length}
          fallback={<p class="text-sm text-slate-500">{loading() ? 'Chargement…' : 'Aucune vente enregistrée'}</p>}
        >
          <ul class="flex flex-col gap-2"><For each={here()}>{(m) => <SaleCard sale={m} parcel={parcel()} property={property()} />}</For></ul>
        </Show>
      </section>

      <Estimator />

      <Show when={dpe().length}>
        <section>
          <h2 class="mb-2 text-sm font-medium">Diagnostic de performance énergétique</h2>
          <div class="flex flex-col gap-2"><For each={dpe()}>{(d) => <Facts item={d} fields={DPE_FIELDS} />}</For></div>
        </section>
      </Show>

      <Show when={copro().length}>
        <section>
          <h2 class="mb-2 text-sm font-medium">Copropriété</h2>
          <Show when={copro().length > 1}>
            <p class="mb-2 text-sm text-slate-600">Plusieurs copropriétés sont référencées sur cette parcelle.</p>
          </Show>
          <div class="flex flex-col gap-2"><For each={copro()}>{(c) => <Facts item={c} fields={COPRO_FIELDS} />}</For></div>
        </section>
      </Show>

      <Show when={links().length}>
        <section>
          <h2 class="mb-2 text-sm font-medium">En savoir plus sur ce lieu</h2>
          <ul class="grid grid-cols-2 gap-2 text-sm">
            <For each={links()}>
              {(l) => (
                <li>
                  <a class="block h-full rounded-md border border-slate-200 p-2 hover:bg-slate-50" href={l.href} target="_blank" rel="noopener noreferrer">
                    {l.label} ↗
                  </a>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
    </>
  );
}
