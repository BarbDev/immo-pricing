import { For, Show, createMemo, createResource } from 'solid-js';
import { dpeCopro, locate, sectionSales } from '../api';
import { dateFr, entier, euros } from '../format';
import { select, state } from '../store';
import { forNeighbours, forParcel, groupSales, linkCards, matchesFiltre, type Mutation } from './sales';

const NEIGHBOURS_SHOWN = 30;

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

function SaleCard(props: { sale: Mutation; onOpen?: () => void }) {
  const m = () => props.sale;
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
      <Show when={props.onOpen}>
        <button type="button" class="mt-1 text-xs underline decoration-slate-300 hover:text-slate-900" onClick={props.onOpen}>
          Voir la parcelle {m().parcels[0].slice(10).replace(/^0+/, '')}
        </button>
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

  const sales = createMemo(() => groupSales(rows() ?? []).filter((m) => matchesFiltre(m, state.filtre)));
  const here = () => forParcel(sales(), parcel());
  const nearby = () => forNeighbours(sales(), parcel());
  const dpe = () => (extra()?.dpe ?? []).filter((d) => d.classe_bilan_dpe != null);
  const copro = () => extra()?.copro ?? [];
  const links = () => {
    const p = position();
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
        <Show when={here().length} fallback={<p class="text-sm text-slate-500">Aucune vente enregistrée</p>}>
          <ul class="flex flex-col gap-2"><For each={here()}>{(m) => <SaleCard sale={m} />}</For></ul>
        </Show>
      </section>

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

      <section>
        <h2 class="mb-2 text-sm font-medium">Ventes à proximité (même section)</h2>
        <Show when={nearby().length} fallback={<p class="text-sm text-slate-500">Aucune vente enregistrée</p>}>
          <ul class="flex flex-col gap-2">
            <For each={nearby().slice(0, NEIGHBOURS_SHOWN)}>
              {(m) => <SaleCard sale={m} onOpen={() => select('parcelle', m.parcels[0])} />}
            </For>
          </ul>
          <Show when={nearby().length > NEIGHBOURS_SHOWN}>
            <p class="mt-2 text-xs text-slate-500">
              {NEIGHBOURS_SHOWN} ventes les plus récentes sur {entier(nearby().length)} — la liste complète est dans l'onglet Tableau.
            </p>
          </Show>
        </Show>
      </section>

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
