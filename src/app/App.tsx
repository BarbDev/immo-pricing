import { Show, createSignal } from 'solid-js';
import MapView from './map/MapView';
import Panel from './panel/Panel';
import { initStore } from './store';

export default function App() {
  initStore();
  const [open, setOpen] = createSignal(true);
  return (
    <div class="flex h-full flex-col-reverse md:flex-row">
      <Show when={open()}>
        <aside class="h-1/2 w-full shrink-0 overflow-y-auto border-slate-200 bg-white max-md:border-t md:h-full md:w-[400px] md:border-r">
          <Panel />
        </aside>
      </Show>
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
  );
}
