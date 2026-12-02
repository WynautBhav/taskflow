import { useState } from 'react';
import { Link, NavLink, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom';
import * as RD from '@radix-ui/react-dialog';
import * as DM from '@radix-ui/react-dropdown-menu';
import * as PO from '@radix-ui/react-popover';
import { Bell, CheckCheck, Inbox, KeyRound, LayoutGrid, ListChecks, LogOut, Menu, Plus, Shield, X } from 'lucide-react';
import clsx from 'clsx';
import { useQueryClient } from '@tanstack/react-query';
import { Wordmark } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { Avatar } from '../ui/Avatar';
import { Skeleton } from '../ui/States';
import { useAuth } from '../../stores/authStore';
import { keys, useBoards, useNotifications } from '../../hooks/useBoards';
import { useNotificationSocket } from '../../hooks/useLiveSocket';
import { closeSocket } from '../../lib/socket';
import { queryClient } from '../../lib/queryClient';
import { api } from '../../lib/api';
import { ago, firstName } from '../../lib/format';

const NOTE_TEXT = {
  assigned: (n) => <><b className="font-medium text-ink">{firstName(n.actor?.name)}</b> assigned you</>,
  mentioned: (n) => <><b className="font-medium text-ink">{firstName(n.actor?.name)}</b> mentioned you</>,
  due_soon: () => <>Due within a day</>,
  overdue: () => <>Overdue</>,
};

function NotificationBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, isLoading } = useNotifications();
  const [ringing, setRinging] = useState(0);
  const [open, setOpen] = useState(false);
  useNotificationSocket(() => setRinging(Date.now()));
  const unread = data?.unread || 0;

  const readAll = async () => {
    await api.post('/notifications/read-all');
    qc.setQueryData(keys.notifications, (d) => d && { notifications: d.notifications.map((n) => ({ ...n, read: true })), unread: 0 });
  };
  const openNote = async (n) => {
    setOpen(false);
    if (!n.read) {
      api.patch(`/notifications/${n._id}/read`).catch(() => {});
      qc.setQueryData(keys.notifications, (d) => d && { notifications: d.notifications.map((x) => (x._id === n._id ? { ...x, read: true } : x)), unread: Math.max(0, d.unread - 1) });
    }
    if (n.board?._id && n.task?._id) navigate(`/app/b/${n.board._id}?task=${n.task._id}`);
  };

  return (
    <PO.Root open={open} onOpenChange={setOpen}>
      <PO.Trigger
        className="relative inline-flex size-9 items-center justify-center rounded-md text-ink-3 transition-colors duration-150 [@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink pointer-coarse:size-11"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <Bell key={ringing} className={clsx('size-4', ringing && 'tf-ring')} strokeWidth={1.75} />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-flame px-1 font-mono text-2xs font-semibold text-flame-ink tabular">{unread > 9 ? '9+' : unread}</span>
        )}
      </PO.Trigger>
      <PO.Portal>
        <PO.Content align="end" sideOffset={8} className="rr-pop z-50 w-[min(380px,calc(100vw-16px))] overflow-hidden rounded-xl bg-surface-4 shadow-pop">
          <div className="flex items-center justify-between border-b border-line-2 px-4 py-3">
            <p className="font-display text-base font-medium">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={readAll} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-ink-3 [@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink">
                <CheckCheck className="size-3.5" /> Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-[420px] overflow-y-auto">
            {isLoading && (
              <li className="flex flex-col gap-3 p-4" aria-hidden>
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </li>
            )}
            {!isLoading && !data?.notifications?.length && (
              <li className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-ink-3">
                <Inbox className="size-5 text-ink-4" strokeWidth={1.5} /> Nothing yet. You will hear when someone assigns or mentions you.
              </li>
            )}
            {data?.notifications?.map((n) => (
              <li key={n._id}>
                <button type="button" onClick={() => openNote(n)} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-150 [@media(hover:hover)]:hover:bg-hover">
                  {n.actor ? (
                    <Avatar user={n.actor} size={28} />
                  ) : (
                    <span className={clsx('mt-0.5 inline-flex size-7 items-center justify-center rounded-full', n.type === 'overdue' ? 'bg-bad-soft text-bad' : 'bg-flame-soft text-flame-text')}>
                      <Bell className="size-3.5" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-ink-2">{NOTE_TEXT[n.type]?.(n)} · <span className="font-mono text-xs text-ink-3">{n.board?.key}-{n.task?.number}</span></span>
                    <span className="block truncate text-sm font-medium text-ink">{n.task?.title}</span>
                    <span className="block font-mono text-2xs text-ink-3">{ago(n.createdAt)}</span>
                  </span>
                  {!n.read && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-flame" aria-label="Unread" />}
                </button>
              </li>
            ))}
          </ul>
        </PO.Content>
      </PO.Portal>
    </PO.Root>
  );
}

const navLink = ({ isActive }) =>
  clsx(
    'flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors duration-150 ease-[var(--ease-hover)] pointer-coarse:h-11',
    isActive ? 'bg-hover-2 font-medium text-ink' : 'text-ink-2 [@media(hover:hover)]:hover:bg-hover [@media(hover:hover)]:hover:text-ink',
  );

function SideNav({ onNavigate }) {
  const user = useAuth((s) => s.user);
  const { data: boards = [], isLoading } = useBoards();
  return (
    <nav aria-label="Main" className="flex h-full flex-col gap-6">
      <div className="px-2.5 pt-1">
        <Wordmark to="/app" />
      </div>
      <ul className="flex flex-col gap-0.5">
        <li>
          <NavLink to="/app" end className={navLink} onClick={onNavigate}>
            <LayoutGrid className="size-4" strokeWidth={1.75} /> All boards
          </NavLink>
        </li>
        <li>
          <NavLink to="/app/my-tasks" className={navLink} onClick={onNavigate}>
            <Inbox className="size-4" strokeWidth={1.75} /> My tasks
          </NavLink>
        </li>
        <li>
          <NavLink to="/app/security" className={navLink} onClick={onNavigate}>
            <KeyRound className="size-4" strokeWidth={1.75} /> Security
          </NavLink>
        </li>
        {user?.role === 'admin' && (
          <>
            <li>
              <NavLink to="/app/admin" className={navLink} onClick={onNavigate}>
                <Shield className="size-4" strokeWidth={1.75} /> Admin
              </NavLink>
            </li>
            <li>
              <NavLink to="/app/jobs" className={navLink} onClick={onNavigate}>
                <ListChecks className="size-4" strokeWidth={1.75} /> Jobs
              </NavLink>
            </li>
          </>
        )}
      </ul>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mb-1 flex items-center justify-between px-2.5">
          <p className="text-xs font-medium text-ink-3">Boards</p>
          <Link
            to="/app?new=1"
            onClick={onNavigate}
            className="inline-flex size-6 items-center justify-center rounded-md text-ink-3 transition-colors [@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink pointer-coarse:size-11"
            aria-label="New board"
          >
            <Plus className="size-4" />
          </Link>
        </div>
        <ul className="flex flex-col gap-0.5">
          {isLoading && [0, 1, 2].map((i) => <li key={i} className="px-2.5 py-1.5" aria-hidden><Skeleton className="h-4" /></li>)}
          {boards.map((b) => (
            <li key={b._id}>
              <NavLink to={`/app/b/${b._id}`} className={navLink} onClick={onNavigate}>
                <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: b.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                <span className="font-mono text-xs text-ink-3 tabular">{b.taskCount - b.doneCount}</span>
              </NavLink>
            </li>
          ))}
          {!isLoading && !boards.length && <li className="px-2.5 py-1 text-xs text-ink-3">No boards yet</li>}
        </ul>
      </div>
    </nav>
  );
}

function AccountMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const signOut = async () => {
    await logout();
    closeSocket();
    queryClient.clear();
    navigate('/login');
  };
  return (
    <DM.Root>
      <DM.Trigger className="flex items-center gap-2 rounded-full p-0.5 pr-2.5 transition-colors duration-150 [@media(hover:hover)]:hover:bg-hover-2 pointer-coarse:p-1" aria-label="Account menu">
        <Avatar user={user} size={28} />
        <span className="hidden text-sm font-medium sm:inline">{firstName(user?.name)}</span>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={6} className="rr-pop z-50 w-56 rounded-xl bg-surface-4 p-1 shadow-pop">
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-medium">{user?.name}</p>
            <p className="truncate text-xs text-ink-3">{user?.email}</p>
          </div>
          <DM.Separator className="my-1 h-px bg-line-2" />
          <DM.Item onSelect={() => navigate('/app/security')} className="flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm outline-none data-[highlighted]:bg-hover-2 pointer-coarse:h-11">
            <KeyRound className="size-4 text-ink-3" /> Security
          </DM.Item>
          <DM.Item onSelect={signOut} className="flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm outline-none data-[highlighted]:bg-hover-2 pointer-coarse:h-11">
            <LogOut className="size-4 text-ink-3" /> Log out
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

// Phones get a thumb-height tab bar; the rail takes over from lg.
function TabBar({ onMenu }) {
  const tab = ({ isActive }) =>
    clsx('flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-2xs font-medium transition-colors duration-150', isActive ? 'text-ink' : 'text-ink-3');
  return (
    <nav aria-label="Primary" className="tf-blur fixed inset-x-0 bottom-0 z-30 flex border-t border-line-2 bg-surface-1/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 lg:hidden">
      <NavLink to="/app" end className={tab}><LayoutGrid className="size-5" strokeWidth={1.75} /> Boards</NavLink>
      <NavLink to="/app/my-tasks" className={tab}><Inbox className="size-5" strokeWidth={1.75} /> My tasks</NavLink>
      <NavLink to="/app/security" className={tab}><KeyRound className="size-5" strokeWidth={1.75} /> Security</NavLink>
      <button type="button" onClick={onMenu} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-2xs font-medium text-ink-3 active:text-ink">
        <Menu className="size-5" strokeWidth={1.75} /> More
      </button>
    </nav>
  );
}

export default function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  // Route change is a 120 ms fade. Board tabs share one key so switching tabs does not remount the board.
  const pageKey = matchPath('/app/b/:boardId/*', pathname)?.params.boardId || pathname;
  return (
    <div className="min-h-svh bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-on-ink">
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-[232px] border-r border-line-1 bg-surface-1 px-2 py-3 lg:block">
        <SideNav />
      </aside>
      <div className="lg:pl-[232px]">
        <header className="tf-blur sticky top-0 z-30 flex h-12 items-center justify-between gap-3 border-b border-line-1 bg-canvas/85 px-3 backdrop-blur-md lg:px-5">
          <div className="flex items-center gap-2 lg:hidden">
            <Wordmark to="/app" />
          </div>
          <RD.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <RD.Portal>
              <RD.Overlay className="rr-overlay fixed inset-0 z-40 bg-overlay" />
              <RD.Content className="rr-drawer fixed inset-y-0 left-0 z-50 outline-none w-[280px] border-r border-line-2 bg-surface-1 px-2 py-3">
                <RD.Title className="sr-only">Menu</RD.Title>
                <RD.Description className="sr-only">Navigate TaskFlow</RD.Description>
                <RD.Close className="absolute top-3 right-3 inline-flex size-11 items-center justify-center rounded-md text-ink-3 hover:bg-hover-2" aria-label="Close menu">
                  <X className="size-4" />
                </RD.Close>
                <SideNav onNavigate={() => setMenuOpen(false)} />
              </RD.Content>
            </RD.Portal>
          </RD.Root>
          <div id="topbar-slot" className="hidden min-w-0 flex-1 items-center lg:flex" />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <NotificationBell />
            <AccountMenu />
          </div>
        </header>
        <main id="main" key={pageKey} className="tf-page min-h-[calc(100svh-48px)] overflow-x-clip pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
          <Outlet />
        </main>
      </div>
      <TabBar onMenu={() => setMenuOpen(true)} />
    </div>
  );
}
