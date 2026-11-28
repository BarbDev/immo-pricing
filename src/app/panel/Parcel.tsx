import { For, Show, createEffect, createMemo, createResource, onCleanup, type Resource } from 'solid-js';
import { dpeCopro, locate, sectionSales } from '../api';
import Estimator from '../estimate/Estimator';
import { dateFr, entier, euros } from '../format';
import { select, setAdjacentParcels, state } from '../store';
import { forParcel, groupSales, linkCards, matchesFiltre, otherParcels, type Mutation } from './sales';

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

function SaleCard(props: { sale: Mutation; parcel: string }) {
  const m = () => props.sale;
  const others = () => m().parcels.filter((id) => id !== props.parcel);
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
  const here = createMemo(() =>
    forParcel(groupSales(current(rows) ?? []), parcel()).filter((m) => matchesFiltre(m, state.filtre)));
  const dpe = () => (current(extra)?.dpe ?? []).filter((d) => d.classe_bilan_dpe != null);
  const copro = () => current(extra)?.copro ?? [];

  // Parcels sold together with this one are tinted on the map.
  createEffect(() => setAdjacentParcels(otherParcels(here(), parcel())));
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
        <h2 class="mb-2 text-sm font-medium">Ventes sur la parcelle</h2>
        <Show
          when={here().length}
          fallback={<p class="text-sm text-slate-500">{loading() ? 'Chargement…' : 'Aucune vente enregistrée'}</p>}
        >
          <ul class="flex flex-col gap-2"><For each={here()}>{(m) => <SaleCard sale={m} parcel={parcel()} />}</For></ul>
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
