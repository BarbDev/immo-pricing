import { For, Show, createSignal } from 'solid-js';
import MapView from './map/MapView';
import Panel from './panel/Panel';
import Sources from './sources/Sources';
import { initStore, setOnglet, state } from './store';
import Tableau from './tableau/Tableau';
import type { Onglet } from './url';

const TABS: { id: Onglet; label: string }[] = [
  { id: 'carte', label: 'Carte' },
  { id: 'tableau', label: 'Tableau' },
  { id: 'sources', label: 'Sources' },
];

export default function App() {
  initStore();
  const [open, setOpen] = createSignal(true);

  function onTabKey(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = TABS[(TABS.findIndex((t) => t.id === state.onglet) + step + TABS.length) % TABS.length];
    setOnglet(next.id);
    document.getElementById(`onglet-${next.id}`)?.focus();
  }

  return (
    <div class="flex h-full flex-col">
      <div role="tablist" aria-label="Vues" class="flex gap-1 border-b border-slate-200 bg-white px-4" onKeyDown={onTabKey}>
        <For each={TABS}>
          {(t) => (
            <button
              type="button"
              role="tab"
              id={`onglet-${t.id}`}
              aria-selected={state.onglet === t.id}
              aria-controls={`vue-${t.id}`}
              tabindex={state.onglet === t.id ? 0 : -1}
              class="-mb-px border-b-2 px-3 py-2 text-sm"
              classList={{
                'border-slate-900 font-medium text-slate-900': state.onglet === t.id,
                'border-transparent text-slate-600 hover:text-slate-900': state.onglet !== t.id,
              }}
              onClick={() => setOnglet(t.id)}
            >
              {t.label}
            </button>
          )}
        </For>
      </div>

      {/* The map stays mounted while another tab is shown, so it keeps its state. */}
      <div
        id="vue-carte" role="tabpanel" aria-labelledby="onglet-carte"
        class="min-h-0 flex-1 flex-col-reverse md:flex-row"
        classList={{ flex: state.onglet === 'carte', hidden: state.onglet !== 'carte' }}
      >
        {/* Hidden, not unmounted: the panel keeps its state and the estimate stays drawn on the map. */}
        <aside
          class="h-1/2 w-full shrink-0 overflow-y-auto border-slate-200 bg-white max-md:border-t md:h-full md:w-[400px] md:border-r"
          classList={{ hidden: !open() }}
        >
          <Panel />
        </aside>
        <div class="relative min-h-0 min-w-0 flex-1">
          <MapView />
          <button
            type="button"
            class="absolute bottom-8 left-2 z-10 rounded-md bg-white px-2 py-1 text-xs font-medium shadow hover:bg-slate-100"
            aria-expanded={open()}
            onClick={() => setOpen(!open())}
          >
            {open() ? 'Masquer le panneau' : 'Afficher le panneau'}
          </button>
        </div>
      </div>
      <Show when={state.onglet === 'tableau'}>
        <div id="vue-tableau" role="tabpanel" aria-labelledby="onglet-tableau" class="relative min-h-0 flex-1"><Tableau /></div>
      </Show>
      <Show when={state.onglet === 'sources'}>
        <div id="vue-sources" role="tabpanel" aria-labelledby="onglet-sources" class="relative min-h-0 flex-1"><Sources /></div>
      </Show>
    </div>
  );
}
