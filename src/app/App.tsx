import MapView from './map/MapView';
import { initStore } from './store';

export default function App() {
  initStore();
  return (
    <div class="h-full">
      <MapView />
    </div>
  );
}
