import { For, Show, createMemo, createResource, type Resource } from 'solid-js';
import { children, departements, distribution, nation, series } from '../api';
import { FILTRES, NO_DATA_DEPS, ancestors, type Filtre, type Level } from '../codes';
import { entier, eurosM2, moisFr } from '../format';
import { select, setFiltre, state } from '../store';
import { DistributionChart, HistoryChart } from './Charts';
import Parcel from './Parcel';
import Picker from '../search/Picker';
import SearchBox from '../search/SearchBox';
import { distributionData, headline, historyData, lastMonth } from './series';

const FILTRE_LABEL: Record<Filtre, string> = {
  tous: 'Tous', maison: 'Maisons', appartement: 'Appartements', local: 'Locaux',
};
const SALES_LABEL: Record<Filtre, string> = {
  tous: 'ventes de maisons et appartements', maison: 'ventes de maisons',
  appartement: "ventes d'appartements", local: 'ventes de locaux',
};
// One fixed colour per level, so an area keeps its colour while drilling down.
const LEVEL_COLOR = { fra: '#257de0', departement: '#f47230', commune: '#00b894', section: '#f2a600' } as const;

// A resource keeps its previous value while it reloads: never show that under the new selection.
const current = <T,>(r: Resource<T>): T | undefined => (r.loading ? undefined : r());

export default function Panel() {
  const sel = createMemo(() => ancestors(state.level, state.code));

  const [nationRows] = createResource(nation);
  const [depRows] = createResource(departements);
  const [communeRows] = createResource(() => sel().dep, (dep) => children('departement', dep));
  const [sectionRows] = createResource(() => sel().commune, (c) => children('commune', c));

  const [nationSeries] = createResource(() => series('fra', ''));
  const [depSeries] = createResource(() => sel().dep, (c) => series('departement', c));
  const [communeSeries] = createResource(() => sel().commune, (c) => series('commune', c));
  const [sectionSeries] = createResource(() => sel().section, (c) => series('section', c));
  const [dist] = createResource(() => [state.level, state.code] as const, ([l, c]) => distribution(l, c));

  const depRow = () => depRows()?.find((r) => r.c === sel().dep);
  const communeRow = () => current(communeRows)?.find((r) => r.c === sel().commune);
  const sectionRow = () => current(sectionRows)?.find((r) => r.c === sel().section);

  const depName = () => depRow()?.n ?? sel().dep ?? '';
  const communeName = () => communeRow()?.n ?? sel().commune ?? '';
  const sectionName = () => `Section ${sel().section?.slice(5).replace(/^0+/, '') ?? ''}`;
  const parcelName = () => `Parcelle ${sel().parcelle?.slice(10).replace(/^0+/, '') ?? ''}`;

  const crumbs = createMemo(() => {
    const s = sel();
    const list: { label: string; level: Level; code: string }[] = [{ label: 'France', level: 'fra', code: '' }];
    if (s.dep) list.push({ label: depName(), level: 'departement', code: s.dep });
    if (s.commune) list.push({ label: communeName(), level: 'commune', code: s.commune });
    if (s.section) list.push({ label: sectionName(), level: 'section', code: s.section });
    if (s.parcelle) list.push({ label: parcelName(), level: 'parcelle', code: s.parcelle });
    return list;
  });

  const title = () => crumbs().at(-1)!.label;
  const noData = () => NO_DATA_DEPS.includes(sel().dep ?? '');

  const figures = createMemo(() => {
    const s = sel();
    const row = s.section ? sectionRow() : s.commune ? communeRow() : s.dep ? depRow() : nationRows()?.[0];
    return headline(row, state.filtre);
  });
  const figuresLoading = () => nationRows.loading || depRows.loading || communeRows.loading || sectionRows.loading;
  const figuresScope = () => (state.level === 'parcelle' ? ` (${sectionName()})` : '');

  const history = createMemo(() => {
    const s = sel();
    const named = [
      ...(s.section ? [{ label: sectionName(), rows: current(sectionSeries) ?? null }] : []),
      ...(s.commune ? [{ label: communeName(), rows: current(communeSeries) ?? null }] : []),
      ...(s.dep ? [{ label: depName(), rows: current(depSeries) ?? null }] : []),
      { label: 'France', rows: nationSeries() ?? null },
    ];
    return historyData(named, state.filtre);
  });
  const historyColors = () => ({
    [sectionName()]: LEVEL_COLOR.section, [communeName()]: LEVEL_COLOR.commune,
    [depName()]: LEVEL_COLOR.departement, France: LEVEL_COLOR.fra,
  });
  const updated = () => { const m = lastMonth(nationSeries() ?? null); return m ? moisFr(m) : null; };

  return (
    <div class="flex flex-col gap-4 p-4">
      <SearchBox />
      <Picker />
      <nav aria-label="Fil d'Ariane" class="text-sm text-slate-600">
        <For each={crumbs()}>
          {(c, i) => (
            <>
              <Show when={i() > 0}><span class="mx-1 text-slate-400">›</span></Show>
              <Show
                when={i() < crumbs().length - 1}
                fallback={<span class="font-medium text-slate-900" aria-current="page">{c.label}</span>}
              >
                <button type="button" class="underline decoration-slate-300 hover:text-slate-900" onClick={() => select(c.level, c.code)}>
                  {c.label}
                </button>
              </Show>
            </>
          )}
        </For>
      </nav>

      <div role="group" aria-label="Type de bien" class="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        <For each={FILTRES}>
          {(f) => (
            <button
              type="button"
              aria-pressed={state.filtre === f}
              class="rounded-md px-1 py-1.5"
              classList={{ 'bg-white font-medium shadow-sm': state.filtre === f, 'text-slate-600 hover:text-slate-900': state.filtre !== f }}
              onClick={() => setFiltre(f)}
            >
              {FILTRE_LABEL[f]}
            </button>
          )}
        </For>
      </div>

      <section>
        <h1 class="text-xl font-semibold">{title()}</h1>
        <Show
          when={!noData()}
          fallback={
            <p class="mt-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
              Les données de ventes ne sont pas disponibles pour ce département : l'Alsace, la Moselle et Mayotte
              ne sont pas couvertes par la base DVF.
            </p>
          }
        >
          <Show when={figures().median !== null} fallback={<p class="mt-2 text-sm text-slate-500">{figuresLoading() ? 'Chargement…' : 'Pas de données'}</p>}>
            <p class="mt-1 text-3xl font-semibold tabular-nums">{eurosM2(figures().median)}</p>
            <p class="text-sm text-slate-600">
              prix médian{figuresScope()} · {entier(figures().count)} {SALES_LABEL[state.filtre]}
            </p>
          </Show>
        </Show>
      </section>

      <Show when={state.level === 'parcelle' && !noData()}>
        <Parcel communeName={communeName()} />
      </Show>

      <Show when={!noData()}>
        <section>
          <h2 class="mb-1 text-sm font-medium">Évolution du prix médian au m²</h2>
          <HistoryChart data={history()} colors={historyColors()} />
        </section>
        <section>
          <h2 class="mb-1 text-sm font-medium">Distribution des prix au m²</h2>
          <DistributionChart data={distributionData(current(dist) ?? null, state.filtre)} />
        </section>
      </Show>

      <Show when={updated()}>
        <p class="text-xs text-slate-500">Dernière mise à jour des données : {updated()}</p>
      </Show>
    </div>
  );
}
