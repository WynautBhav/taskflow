import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../stores/authStore';
import { LogoMark } from './Logo';

// While the session loads, the mark breathes on the canvas: no spinner, no layout shift.
function FullPageLoader() {
  return (
    <div className="grid min-h-svh place-items-center bg-canvas" role="status" aria-label="Loading">
      <span className="rr-skeleton"><LogoMark size={32} /></span>
    </div>
  );
}

// Only logged-in users get past; others are sent to /login and come back afterwards.
export function ProtectedRoute() {
  const { user, status } = useAuth();
  const location = useLocation();
  if (status !== 'ready') return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

export function AdminRoute() {
  const user = useAuth((s) => s.user);
  if (user?.role !== 'admin') return <Navigate to="/app" replace />;
  return <Outlet />;
}

// Login and register pages bounce logged-in users into the app.
export function GuestRoute() {
  const { user, status } = useAuth();
  if (status !== 'ready') return <FullPageLoader />;
  if (user) return <Navigate to="/app" replace />;
  return <Outlet />;
}
