import { useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import clsx from 'clsx';
import { Avatar, AvatarStack } from '../../components/ui/Avatar';
import { Button, buttonStyles } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { EmptyState, ErrorState, Pill, Skeleton } from '../../components/ui/States';
import { useDebounced } from '../../hooks/useDebounced';
import { api, errorMessage } from '../../lib/api';
import { ago } from '../../lib/format';
import { useAuth } from '../../stores/authStore';
import { CacheChip, KpiSkeleton, Kpis, Panel, Tip } from './DashboardView';

const PAGE = 8;
const AXIS = { fontSize: 11, fill: 'var(--ink-3)' };
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

// Every one of the last 30 days, with a zero where nobody signed up. Days are UTC dates, like the server's.
function fill30(signups = []) {
  const n = Object.fromEntries(signups.map((s) => [s.day, s.n]));
  return Array.from({ length: 30 }, (_, i) => {
    const day = new Date(Date.now() - (29 - i) * 86400000).toISOString().slice(0, 10);
    const [y, m, d] = day.split('-').map(Number);
    return { day, n: n[day] || 0, label: dayFmt.format(new Date(y, m - 1, d)) };
  });
}

function Signups({ data }) {
  const rows = useMemo(() => fill30(data), [data]);
  const total = rows.reduce((s, r) => s + r.n, 0);
  return (
    <Panel title="Sign-ups" note={`${total} in the last 30 days`} className="lg:col-span-2">
      {total === 0 ? (
        <EmptyState art="chart" title="Invite the first sign-up" className="border-0">
          Each new account is charted by day, for the last 30 days.
        </EmptyState>
      ) : (
        <div className="h-[220px]" role="img" aria-label={`Sign-ups per day for the last 30 days, ${total} in total`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: -22 }} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="var(--line-1)" />
              <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: 'var(--line-1)' }} interval={6} />
              <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} tickCount={5} domain={[0, (m) => Math.max(4, Math.ceil(m * 1.2))]} />
              <Tooltip cursor={{ fill: 'var(--hover)' }} content={<Tip format={(l) => l} />} />
              <Bar dataKey="n" name="sign-ups" fill="var(--flame)" radius={[2, 2, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

function BoardsList() {
  const q = useQuery({ queryKey: ['admin', 'boards'], queryFn: () => api.get('/admin/boards').then((r) => r.data.boards) });
  const [all, setAll] = useState(false);
  const boards = q.data || [];
  const shown = all ? boards : boards.slice(0, 5);
  return (
    <Panel title="Boards" note={q.data ? `${boards.length} in total` : undefined}>
      {q.isLoading ? (
        <div className="flex flex-col gap-1" role="status" aria-label="Loading boards">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
      ) : q.error ? (
        <ErrorState message={errorMessage(q.error)} onRetry={q.refetch} className="border-0" />
      ) : !boards.length ? (
        <EmptyState art="board" title="Create a board" action={<Link to="/app?new=1" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>New board</Link>} className="border-0">
          Boards from every account are listed here.
        </EmptyState>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-line-1">
            {shown.map((b) => {
              const people = Array.isArray(b.members) ? b.members.map((m) => m.user || m) : [];
              return (
                <li key={b._id} className="flex min-h-9 items-center gap-3 py-1.5 pointer-coarse:min-h-11">
                  <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: b.color }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{b.name}</span>
                    <span className="block font-mono text-xs text-ink-3 tabular">{b.key}{!people.length && typeof b.members === 'number' ? ` · ${b.members} members` : ''}</span>
                  </span>
                  {people.length > 0 && <AvatarStack users={people} size={22} max={3} />}
                  <span className="w-16 text-right font-mono text-xs text-ink-3 tabular">{b.taskCount} {b.taskCount === 1 ? 'task' : 'tasks'}</span>
                </li>
              );
            })}
          </ul>
          {boards.length > 5 && (
            <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 rounded-md px-1 py-1 text-xs font-medium text-ink-2 pointer-coarse:min-h-11 [@media(hover:hover)]:hover:text-ink">
              {all ? 'Show fewer' : `View all ${boards.length}`}
            </button>
          )}
        </>
      )}
    </Panel>
  );
}

function Users() {
  const me = useAuth((s) => s.user);
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim(), 300);
  const query = useQuery({
    queryKey: ['admin', 'users', q, page],
    queryFn: () => api.get('/admin/users', { params: { q: q || undefined, page, limit: PAGE } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const setRole = useMutation({
    mutationFn: ({ user, role }) => api.patch(`/admin/users/${user._id}/role`, { role }).then((r) => r.data),
    onSuccess: (_d, { user, role }) => {
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      toast.success(`${user.name} is now ${role === 'admin' ? 'an admin' : 'a regular user'}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const users = query.data?.users || [];
  const total = query.data?.total ?? 0;
  const from = total ? (page - 1) * PAGE + 1 : 0;
  const to = (page - 1) * PAGE + users.length;
  const pages = query.data?.pages || 1;
  const alone = !q && query.data && total <= 1;
  const th = 'sticky top-0 z-10 bg-surface-1 px-3 py-2 text-xs font-medium text-ink-3';

  return (
    <section className="overflow-hidden rounded-xl bg-surface-1 pt-5 shadow-[0_0_0_1px_var(--line-1)]">
      <header className="mb-3 flex items-baseline justify-between gap-3 px-5">
        <h2 className="text-sm font-medium">Users</h2>
        {query.data && <p className="text-xs text-ink-3"><span className="font-mono tabular">{total}</span> {total === 1 ? 'person' : 'people'}</p>}
      </header>
      <div className="px-5 pb-3">
        <label className="relative block max-w-sm">
          <span className="sr-only">Search users</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search by name or email" className="h-9 pl-9 text-sm" />
        </label>
      </div>
      {query.isLoading ? (
        <div className="flex flex-col gap-1 px-5 pb-5" role="status" aria-label="Loading users">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
      ) : query.error ? (
        <div className="px-5 pb-5"><ErrorState message={errorMessage(query.error)} onRetry={query.refetch} /></div>
      ) : (
        <div className={clsx('max-h-[520px] overflow-auto transition-opacity duration-150', query.isPlaceholderData && 'opacity-60')}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="[&>th]:border-y [&>th]:border-line-1">
                <th className={clsx(th, 'pl-5')}>Name</th>
                <th className={clsx(th, 'hidden sm:table-cell')}>Role</th>
                <th className={clsx(th, 'hidden text-right sm:table-cell')}>Boards</th>
                <th className={clsx(th, 'hidden text-right md:table-cell')}>Last active</th>
                <th className={clsx(th, 'pr-5 text-right')}><span className="sr-only">Change role</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-1">
              {users.map((u) => {
                const self = u._id === me?._id;
                const next = u.role === 'admin' ? 'user' : 'admin';
                return (
                  <tr key={u._id} className="h-11 transition-colors duration-150 sm:h-9 pointer-coarse:h-11 [@media(hover:hover)]:hover:bg-hover">
                    <td className="py-1.5 pr-3 pl-5">
                      <div className="flex items-center gap-2.5">
                        <Avatar user={u} size={24} />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{u.name}{self && <span className="ml-1.5 text-xs font-normal text-ink-3">You</span>}</p>
                          <p className="truncate text-xs text-ink-3">{u.email}</p>
                          <p className="text-xs text-ink-3 sm:hidden">{u.role === 'admin' ? 'Admin' : 'User'} · <span className="font-mono tabular">{u.boards ?? 0}</span> boards</p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 py-1.5 sm:table-cell"><Pill tone={u.role === 'admin' ? 'flame' : 'neutral'}>{u.role === 'admin' ? 'Admin' : 'User'}</Pill></td>
                    <td className="hidden px-3 py-1.5 text-right font-mono text-xs tabular sm:table-cell">{u.boards ?? 0}</td>
                    <td className="hidden px-3 py-1.5 text-right font-mono text-xs text-ink-3 md:table-cell">{u.lastActiveAt ? ago(u.lastActiveAt) : '-'}</td>
                    <td className="py-1.5 pr-5 pl-3 text-right">
                      <Button
                        size="sm"
                        variant={next === 'admin' ? 'secondary' : 'danger'}
                        className="h-7 px-2.5 text-xs whitespace-nowrap"
                        disabled={self || setRole.isPending}
                        title={self ? 'You cannot change your own role' : undefined}
                        onClick={() => setRole.mutate({ user: u, role: next })}
                        aria-label={`${next === 'admin' ? 'Make' : 'Remove admin from'} ${u.name}`}
                      >
                        {next === 'admin' ? 'Make admin' : 'Remove admin'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {!users.length && (
                <tr>
                  <td colSpan={5} className="p-5">
                    {q ? (
                      <EmptyState art="search" title={`No one matches "${q}"`} action={<Button size="sm" variant="secondary" onClick={() => { setSearch(''); setPage(1); }}>Clear search</Button>} className="border-0">
                        Check the spelling, or search by email instead.
                      </EmptyState>
                    ) : (
                      <EmptyState art="people" title="Invite the first people" className="border-0">
                        Accounts show up here as soon as someone signs up.
                      </EmptyState>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {alone && users.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-1 px-5 py-3">
          <p className="text-sm text-ink-3">It is only you so far. Share a board&apos;s invite code and people appear here once they sign up.</p>
          <Link to="/app" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Open your boards</Link>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-line-1 px-5 py-3">
        <p className="font-mono text-xs text-ink-3 tabular">{from}-{to} of {total}</p>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /> Previous</Button>
          <span className="hidden px-2 font-mono text-xs text-ink-3 tabular sm:inline">Page {page} of {pages}</span>
          <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next <ChevronRight className="size-4" /></Button>
        </div>
      </div>
    </section>
  );
}

export default function AdminPage() {
  const stats = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: () => api.get('/admin/stats').then((r) => ({ ...r.data, xCache: r.headers['x-cache'] })),
  });
  const s = stats.data;

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 py-8 sm:px-6 lg:py-10">
      <div>
        <h1 className="font-display text-2xl font-semibold">Admin</h1>
        <p className="mt-1.5 text-sm text-ink-3">Everyone and everything on TaskFlow.</p>
      </div>
      {stats.isLoading ? (
        <KpiSkeleton n={5} />
      ) : stats.error ? (
        <ErrorState message={errorMessage(stats.error)} onRetry={stats.refetch} />
      ) : (
        <>
          <Kpis
            items={[
              { label: 'Users', value: s.users ?? 0 },
              { label: 'Boards', value: s.boards ?? 0 },
              { label: 'Tasks', value: s.tasks ?? 0 },
              { label: 'Open', value: s.open ?? 0 },
              { label: 'Shipped this week', value: s.doneThisWeek ?? 0 },
            ]}
          />
          <CacheChip xCache={s.xCache} cache={s.cache} onRefresh={() => stats.refetch()} refreshing={stats.isFetching} />
          <div className="grid gap-4 lg:grid-cols-3">
            <Signups data={s.signups} />
            <BoardsList />
          </div>
        </>
      )}
      <Users />
    </div>
  );
}
