import { Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from '@/components/Shell';
import { Alerts } from '@/screens/Alerts';
import { Cameras } from '@/screens/Cameras';
import { Command } from '@/screens/Command';
import { Corridors } from '@/screens/Corridors';
import { Forecast } from '@/screens/Forecast';
import { Habitat } from '@/screens/Habitat';
import { Admin } from '@/screens/Admin';
import { Method } from '@/screens/Method';
import { Register } from '@/screens/Register';
import { Timeline } from '@/screens/Timeline';
import { Reports } from '@/screens/Reports';
import { DEFAULT_ROUTE } from '@/routes';

/**
 * Route table. Every path in ROUTES resolves to something renderable, so the
 * navigation can never produce a blank screen, and an unknown path redirects
 * to the Command Centre rather than 404-ing inside a single-page app.
 */
export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Navigate to={DEFAULT_ROUTE} replace />} />
        <Route path="/command" element={<Command />} />
        <Route path="/register" element={<Register />} />
        <Route path="/alerts" element={<Alerts />} />
        <Route path="/habitat" element={<Habitat />} />
        <Route path="/cameras" element={<Cameras />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/corridors" element={<Corridors />} />
        <Route path="/timeline" element={<Timeline />} />
        <Route path="/method" element={<Method />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/forecast" element={<Forecast />} />
        <Route path="*" element={<Navigate to={DEFAULT_ROUTE} replace />} />
      </Route>
    </Routes>
  );
}
