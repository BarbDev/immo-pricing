import { For, Show, createSignal, onCleanup } from 'solid-js';
import { latest, searchPlaces, type Place } from '../api';
import { goTo } from '../map/MapView';

const KIND_LABEL: Record<Place['kind'], string> = {
  adresse: 'Adresse', commune: 'Commune', departement: 'Département', parcelle: 'Parcelle',
};
const DEBOUNCE_MS = 300;
const MIN_CHARS = 3;

export default function SearchBox() {
  const [text, setText] = createSignal('');
  const [results, setResults] = createSignal<Place[] | null>(null);
  const [active, setActive] = createSignal(0);
  const [open, setOpen] = createSignal(false);
  const search = latest(searchPlaces);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let input!: HTMLInputElement;
  onCleanup(() => clearTimeout(timer));

  function onInput(value: string) {
    setText(value);
    clearTimeout(timer);
    if (value.trim().length < MIN_CHARS) {
      search(''); // supersede any request still in flight
      setResults(null);
      return;
    }
    timer = setTimeout(async () => {
      const found = await search(value);
      if (found === undefined) return;
      setResults(found);
      setActive(0);
      // Results that arrive after the field lost focus wait for it to come back.
      if (document.activeElement === input) setOpen(true);
    }, DEBOUNCE_MS);
  }

  function choose(p: Place) {
    // Nothing still on its way may reopen the list.
    clearTimeout(timer);
    search('');
    setOpen(false);
    setText(p.label);
    const at = p.lat !== null && p.lng !== null
      ? { lat: p.lat, lng: p.lng, zoom: p.kind === 'adresse' ? 17 : undefined }
      : undefined;
    goTo(p.level, p.code, at);
  }

  function onKeyDown(e: KeyboardEvent) {
    const list = results() ?? [];
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); setOpen(true); setActive((active() + 1) % list.length); }
    else if (e.key === 'ArrowUp' && list.length) { e.preventDefault(); setActive((active() - 1 + list.length) % list.length); }
    else if (e.key === 'Enter' && open() && list[active()]) { e.preventDefault(); choose(list[active()]); }
  }

  return (
    <div class="relative">
      <label for="recherche" class="sr-only">Rechercher une adresse, une commune, un département ou une parcelle</label>
      <input
        ref={input}
        id="recherche"
        type="search"
        role="combobox"
        aria-expanded={open() && results() !== null}
        aria-controls="recherche-resultats"
        aria-autocomplete="list"
        aria-activedescendant={open() && results()?.length ? `resultat-${active()}` : undefined}
        autocomplete="off"
        placeholder="Adresse, commune, département, parcelle…"
        class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
        value={text()}
        onInput={(e) => onInput(e.currentTarget.value)}
        onKeyDown={onKeyDown}
        onFocus={() => results() && setOpen(true)}
        onBlur={() => setOpen(false)}
      />
      <Show when={open() && results() !== null}>
        <ul
          id="recherche-resultats"
          role="listbox"
          class="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg"
        >
          <For each={results()} fallback={<li class="px-3 py-2 text-slate-500">Aucun résultat</li>}>
            {(p, i) => (
              <li
                id={`resultat-${i()}`}
                role="option"
                aria-selected={i() === active()}
                class="flex cursor-pointer items-baseline justify-between gap-2 px-3 py-1.5"
                classList={{ 'bg-slate-100': i() === active() }}
                // mousedown, not click: it fires before the input's blur closes the list
                onMouseDown={(e) => { e.preventDefault(); choose(p); }}
                onMouseEnter={() => setActive(i())}
              >
                <span>{p.label}</span>
                <span class="shrink-0 text-xs text-slate-500">{KIND_LABEL[p.kind]}</span>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}
