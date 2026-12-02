import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { queryClient } from './lib/queryClient';
import { useAuth } from './stores/authStore';
import { AdminRoute, GuestRoute, ProtectedRoute } from './components/layout/Guards';
import AppShell from './components/layout/AppShell';
import BoardLayout from './components/board/BoardLayout';

const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/auth/Login'));
const Register = lazy(() => import('./pages/auth/Register'));
const Home = lazy(() => import('./pages/app/Home'));
const MyTasks = lazy(() => import('./pages/app/MyTasks'));
const BoardView = lazy(() => import('./components/board/BoardView'));
const CalendarView = lazy(() => import('./pages/app/CalendarView'));
const DashboardView = lazy(() => import('./pages/app/DashboardView'));
const FlowView = lazy(() => import('./pages/app/FlowView'));
const AutomationsView = lazy(() => import('./pages/app/AutomationsView'));
const TeamView = lazy(() => import('./pages/app/TeamView'));
const StandupView = lazy(() => import('./pages/app/StandupView'));
const PublicBoard = lazy(() => import('./pages/PublicBoard'));
const AccountSecurity = lazy(() => import('./pages/app/AccountSecurity'));
const JobsPage = lazy(() => import('./pages/app/JobsPage'));
const BoardSettings = lazy(() => import('./pages/app/BoardSettings'));
const AdminPage = lazy(() => import('./pages/app/AdminPage'));
const NotFound = lazy(() => import('./pages/NotFound'));

function Fallback() {
  return <div className="min-h-svh bg-bg" aria-busy="true" />;
}

export default function App() {
  const load = useAuth((s) => s.load);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<Fallback />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/s/:token" element={<PublicBoard />} />
            <Route element={<GuestRoute />}>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route path="/app" element={<AppShell />}>
                <Route index element={<Home />} />
                <Route path="my-tasks" element={<MyTasks />} />
                <Route path="b/:boardId" element={<BoardLayout />}>
                  <Route index element={<BoardView />} />
                  <Route path="flow" element={<FlowView />} />
                  <Route path="calendar" element={<CalendarView />} />
                  <Route path="dashboard" element={<DashboardView />} />
                  <Route path="automations" element={<AutomationsView />} />
                  <Route path="team" element={<TeamView />} />
                  <Route path="standup" element={<StandupView />} />
                  <Route path="settings" element={<BoardSettings />} />
                </Route>
                <Route path="security" element={<AccountSecurity />} />
                <Route element={<AdminRoute />}>
                  <Route path="admin" element={<AdminPage />} />
                  <Route path="jobs" element={<JobsPage />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster
        position="bottom-right"
        toastOptions={{ style: { background: 'var(--ink)', color: '#fff', border: 'none', fontFamily: 'var(--font-sans)', borderRadius: '10px' }, classNames: { description: '!text-white/70' } }}
      />
    </QueryClientProvider>
  );
}
