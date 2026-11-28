import { initStore, state } from './store';

export default function App() {
  initStore();
  return <p class="p-4">Chargement… {state.level} {state.code}</p>;
}
