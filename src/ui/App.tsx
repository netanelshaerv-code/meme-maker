import { t } from './strings';
import { DeviceCheck } from './screens/DeviceCheck';

export function App() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('mmdebug') && params.has('device')) return <DeviceCheck />;
  return (
    <main class="app">
      <h1>{t.homeTitle}</h1>
    </main>
  );
}
