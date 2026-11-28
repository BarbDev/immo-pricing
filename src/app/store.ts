import { batch, createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import type { Filtre, Level } from './codes';
import { toggle } from './group';
import {
  DEFAULT_STATE, NO_ESTIMATE, parseQuery, toQuery, type AppState, type EstimatorFields, type Onglet,
} from './url';

const [state, setState] = createStore<AppState>({ ...DEFAULT_STATE });
export { state };

/** Parcels sold together with the selected parcel, tinted on the map. Not part of the URL. */
export const [adjacentParcels, setAdjacentParcels] = createSignal<string[]>([]);

function writeUrl(push: boolean) {
  const url = `${location.pathname}?${toQuery(state)}`;
  if (url === location.pathname + location.search) return;
  if (push) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}

export function select(level: Level, code: string) {
  if (state.level === level && state.code === code) return;
  // The estimator's inputs describe one parcel: they never follow to another selection.
  // One batch: the history entry is pushed before anything reacts to the new selection.
  batch(() => {
    setAddMode(false);
    setGroupDate(null);
    armed = level === 'parcelle';
    setState({ level, code, ...NO_ESTIMATE, avec: [] });
    writeUrl(true);
  });
}

/** While on, plain map clicks add parcels to the property instead of selecting them. */
export const [addMode, setAddMode] = createSignal(false);
/** Date of the sale behind an automatically filled group; null once edited by hand. */
const [groupDate, setGroupDate] = createSignal<string | null>(null);
export { groupDate };
// The automatic group is offered once, for a parcel selected in the app — never for an opened link.
let armed = false;
export const autoFillArmed = () => armed;

/** Group edits replace the history entry. */
export function setGroup(ids: string[], auto?: { date: string }) {
  armed = false;
  setGroupDate(auto?.date ?? null);
  setState({ avec: ids });
  writeUrl(false);
}

export function toggleGroup(id: string) {
  if (state.level === 'parcelle') setGroup(toggle(state.avec, state.code, id));
}

export function setFiltre(filtre: Filtre) {
  if (state.filtre === filtre) return;
  setState({ filtre });
  writeUrl(true);
}

export function setOnglet(onglet: Onglet) {
  if (state.onglet === onglet) return;
  setState({ onglet });
  writeUrl(true);
}

/** Parcels of the comparable sales shown by the estimator, tinted on the map. Not part of the URL. */
export const [comparableParcels, setComparableParcels] = createSignal<string[]>([]);

/** Estimator inputs replace the history entry, like typing in a form. */
export function setEstimate(values: Partial<EstimatorFields>) {
  setState(values);
  writeUrl(false);
}

/** Map moves replace the history entry so panning does not flood the back button. */
export function setView(lat: number, lng: number, zoom: number) {
  setState({ lat, lng, zoom });
  writeUrl(false);
}

let started = false;
export function initStore() {
  if (started) return;
  started = true;
  setState(parseQuery(location.search));
  writeUrl(false);
  addEventListener('popstate', () => {
    armed = false;
    setAddMode(false);
    setGroupDate(null);
    setState(parseQuery(location.search));
  });
}
