import { For, Show, createMemo, createResource, createSignal } from 'solid-js';
import { cadastreList, children, departements } from '../api';
import { ancestors, type Level } from '../codes';
import { goTo } from '../map/MapView';
import { current } from '../resource';
import { state } from '../store';
import { communeOptions, parcelsOfSection, type ParcelOption } from './parcels';

function Select(props: {
  id: string; label: string; value: string; placeholder: string; disabled?: boolean;
  options: { value: string; label: string }[]; onChange: (value: string) => void;
}) {
  return (
    <div class="flex flex-col gap-0.5 text-xs text-slate-600">
      <label for={props.id}>{props.label}</label>
      <select
        id={props.id}
        class="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
        disabled={props.disabled || props.options.length === 0}
        onChange={(e) => props.onChange(e.currentTarget.value)}
      >
        <option value="" selected={props.value === ''}>{props.placeholder}</option>
        <For each={props.options}>
          {(o) => <option value={o.value} selected={o.value === props.value}>{o.label}</option>}
        </For>
      </select>
    </div>
  );
}

/** Step-by-step choice: département, commune (or arrondissement), section, parcel. */
export default function Picker() {
  const sel = createMemo(() => ancestors(state.level, state.code));
  const [deps] = createResource(departements);
  const [communes] = createResource(() => sel().dep, (d) => children('departement', d));
  const [sections] = createResource(() => sel().commune, (c) => children('commune', c));
  const [open, setOpen] = createSignal(false);
  // A commune's parcel list is large (tens of MB in a city): fetched only while the picker
  // is open on a section, and only that section's options are kept.
  const [parcelOptions] = createResource(
    () => (open() && sel().section ? sel().section : undefined),
    async (section): Promise<ParcelOption[]> => parcelsOfSection(await cadastreList(section.slice(0, 5), 'parcelles'), section),
  );
  const parcels = () => (parcelOptions.loading ? [] : parcelOptions() ?? []);

  const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, 'fr');
  const pick = (level: Level, parent: { level: Level; code: string }) => (code: string) => {
    if (code) goTo(level, code);
    else goTo(parent.level, parent.code);
  };

  return (
    <details class="rounded-md border border-slate-200 text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary class="cursor-pointer px-3 py-2 font-medium">Choisir un lieu pas à pas</summary>
      <div class="grid grid-cols-2 gap-2 px-3 pb-3">
        <Select
          id="choix-departement" label="Département" placeholder="France entière" value={sel().dep ?? ''}
          options={(deps() ?? []).map((d) => ({ value: d.c, label: `${d.c} – ${d.n}` })).sort((a, b) => a.value.localeCompare(b.value))}
          onChange={pick('departement', { level: 'fra', code: '' })}
        />
        <Select
          id="choix-commune" label="Commune" placeholder="Toutes" value={sel().commune ?? ''} disabled={!sel().dep}
          options={communeOptions(current(communes) ?? null)}
          onChange={pick('commune', { level: 'departement', code: sel().dep ?? '' })}
        />
        <Select
          id="choix-section" label="Section" placeholder="Toutes" value={sel().section ?? ''} disabled={!sel().commune}
          options={(current(sections) ?? []).map((s) => ({ value: s.c, label: s.c.slice(5).replace(/^0+/, '') })).sort(byLabel)}
          onChange={pick('section', { level: 'commune', code: sel().commune ?? '' })}
        />
        <Select
          id="choix-parcelle" label="Parcelle" placeholder={parcelOptions.loading ? 'Chargement…' : 'Toutes'} value={sel().parcelle ?? ''} disabled={!sel().section}
          options={parcels().map((p) => ({ value: p.id, label: p.numero }))}
          onChange={(id) => {
            const p = parcels().find((x) => x.id === id);
            if (p) goTo('parcelle', p.id, { lat: p.lat, lng: p.lng });
            else goTo('section', sel().section ?? '');
          }}
        />
      </div>
      <Show when={open() && sel().section && !parcelOptions.loading && parcels().length === 0}>
        <p class="px-3 pb-3 text-xs text-slate-500">Liste des parcelles indisponible pour cette section.</p>
      </Show>
    </details>
  );
}
