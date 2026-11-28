import { Show } from 'solid-js';
import { entier } from '../format';
import type { Scale } from './scale';

export default function Legend(props: { scale: Scale | null; title: string }) {
  return (
    <Show when={props.scale}>
      {(scale) => (
        <div class="absolute bottom-8 right-2 z-10 w-56 rounded-md bg-white/95 p-2 text-xs shadow">
          <div class="mb-1 font-medium">{props.title}</div>
          <div class="h-2 rounded" style={{ background: 'linear-gradient(to right, #028758, #FFF64E, #CC000A)' }} />
          <div class="mt-1 flex justify-between tabular-nums text-slate-600">
            <span>{entier(scale().legend.min)} €</span>
            <span>{entier(scale().legend.pivot)} €</span>
            <span>{entier(scale().legend.max)} €</span>
          </div>
        </div>
      )}
    </Show>
  );
}
