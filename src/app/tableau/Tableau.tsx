import { For, Show, createEffect, createResource, createSignal, on, onCleanup } from 'solid-js';
import { csvUrl, departements, latest, salesPage, type Sale } from '../api';
import { tableKey } from '../codes';
import { dateFr, entier, euros } from '../format';
import { select, state } from '../store';
import { afterBatch, type PagingStatus } from './paging';

const PAGE_SIZE = 20;

export default function Tableau() {
  const key = () => tableKey(state.level, state.code);
  const [deps] = createResource(departements);
  const [rows, setRows] = createSignal<Sale[]>([]);
  const [status, setStatus] = createSignal<PagingStatus>('idle');
  const load = latest(salesPage);
  let page = 0;
  let sentinel: HTMLDivElement | undefined;

  async function more() {
    const k = key();
    if (!k || status() === 'loading' || status() === 'done' || status() === 'error') return;
    setStatus('loading');
    const batch = await load(k.key, k.code, page + 1);
    if (batch === undefined) return; // the selection changed meanwhile
    setStatus(afterBatch(batch, PAGE_SIZE));
    if (batch === null) return;
    page += 1;
    setRows([...rows(), ...batch]);
    // Re-observe: an observer only reports changes, and the end of the list may still be on screen.
    if (sentinel && status() === 'idle') { observer.unobserve(sentinel); observer.observe(sentinel); }
  }

  createEffect(on(() => [state.level, state.code], () => {
    page = 0;
    setRows([]);
    setStatus('idle');
    more();
  }));

  const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) more(); });
  onCleanup(() => observer.disconnect());

  const address = (r: Sale) =>
    [[r.adresse_numero, r.adresse_suffixe].filter((x) => x != null).join(''), r.adresse_nom_voie].filter(Boolean).join(' ');

  return (
    <div class="absolute inset-0 flex flex-col gap-3 overflow-hidden p-4">
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex flex-col gap-0.5 text-xs text-slate-600" for="tableau-departement">
          Département
          <select
            id="tableau-departement"
            class="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900"
            onChange={(e) => e.currentTarget.value && select('departement', e.currentTarget.value)}
          >
            <option value="" selected={state.level === 'fra'}>Choisir un département</option>
            <For each={[...(deps() ?? [])].sort((a, b) => a.c.localeCompare(b.c))}>
              {(d) => <option value={d.c} selected={state.level === 'departement' && state.code === d.c}>{d.c} – {d.n}</option>}
            </For>
          </select>
        </label>
        <Show when={key()}>
          {(k) => (
            <>
              <p class="text-sm text-slate-600">
                Ventes pour : <span class="font-medium text-slate-900">{state.code}</span>
              </p>
              <a
                class="ml-auto rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
                href={csvUrl(k().key, k().code)}
              >
                Télécharger en CSV
              </a>
            </>
          )}
        </Show>
      </div>

      <Show when={key()} fallback={<p class="text-sm text-slate-600">Choisissez un département, ou sélectionnez un lieu sur la carte, pour afficher ses ventes.</p>}>
        <div class="min-h-0 flex-1 overflow-auto rounded-md border border-slate-200 bg-white">
          <table class="w-full border-collapse text-left text-sm">
            <thead class="sticky top-0 bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <For each={['Date', 'Nature', 'Prix', 'Adresse', 'Commune', 'Parcelle', 'Type de bien', 'Surface', 'Pièces', 'Terrain']}>
                  {(h) => <th scope="col" class="whitespace-nowrap px-3 py-2 font-medium">{h}</th>}
                </For>
              </tr>
            </thead>
            <tbody>
              <For each={rows()}>
                {(r) => (
                  <tr class="border-t border-slate-100">
                    <td class="whitespace-nowrap px-3 py-1.5 tabular-nums">{dateFr(r.date_mutation)}</td>
                    <td class="px-3 py-1.5">{r.nature_mutation}</td>
                    <td class="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{euros(r.valeur_fonciere)}</td>
                    <td class="px-3 py-1.5">{address(r)}</td>
                    <td class="px-3 py-1.5">{r.nom_commune}</td>
                    <td class="px-3 py-1.5 font-mono text-xs">{r.id_parcelle}</td>
                    <td class="px-3 py-1.5">{r.type_local ?? ''}</td>
                    <td class="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{r.surface_reelle_bati ? `${entier(r.surface_reelle_bati)} m²` : ''}</td>
                    <td class="px-3 py-1.5 text-right tabular-nums">{r.nombre_pieces_principales || ''}</td>
                    <td class="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{r.surface_terrain ? `${entier(r.surface_terrain)} m²` : ''}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
          <div ref={(el) => { sentinel = el; observer.observe(el); }} class="px-3 py-3 text-center text-sm text-slate-500" aria-live="polite">
            <Show when={status() === 'loading'}>Chargement…</Show>
            <Show when={status() === 'done' && rows().length === 0}>Pas de données</Show>
            <Show when={status() === 'error'}>
              Le chargement a échoué.{' '}
              <button type="button" class="underline" onClick={() => { setStatus('idle'); more(); }}>Réessayer</button>
            </Show>
            <Show when={status() === 'done' && rows().length > 0}>{entier(rows().length)} lignes — fin de la liste</Show>
          </div>
        </div>
      </Show>
    </div>
  );
}
