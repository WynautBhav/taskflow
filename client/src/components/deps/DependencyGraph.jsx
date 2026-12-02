import { useMemo } from 'react';
import * as RD from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { useMatch, useSearchParams } from 'react-router-dom';
import { Check, Workflow, X } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { useBoard, useTasks } from '../../hooks/useBoards';
import { ErrorState, Skeleton } from '../ui/States';

const W = 216;
const H = 58;
const GAP_X = 84;
const GAP_Y = 18;
const PAD = 24;

// Layered drawing, no library: a task sits one layer right of its deepest blocker (the server computes
// the layer), and inside a layer the order follows the average row of its blockers so edges cross less.
function layout(graph) {
  const layers = [];
  for (const n of graph.nodes) (layers[n.layer] ||= []).push(n);
  const row = new Map();
  const into = new Map(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) into.get(e.to)?.push(e.from);
  layers.forEach((nodes) => {
    if (!nodes) return;
    const bary = (n) => {
      const rs = into
        .get(n.id)
        .map((id) => row.get(id))
        .filter((r) => r != null);
      return rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : Infinity;
    };
    nodes.sort((a, b) => bary(a) - bary(b) || a.number - b.number);
    nodes.forEach((n, i) => row.set(n.id, i));
  });
  const pos = new Map();
  layers.forEach((nodes, li) => nodes?.forEach((n, i) => pos.set(n.id, { x: PAD + li * (W + GAP_X), y: PAD + i * (H + GAP_Y) })));
  const rows = Math.max(1, ...layers.map((l) => l?.length ?? 0));
  return { pos, width: PAD * 2 + layers.length * W + (layers.length - 1) * GAP_X, height: PAD * 2 + rows * H + (rows - 1) * GAP_Y };
}

function GraphSvg({ graph, boardKey, onOpen }) {
  const { pos, width, height } = useMemo(() => layout(graph), [graph]);
  return (
    <svg role="group" aria-label="Task dependency graph" width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block max-w-none">
      <defs>
        <marker
          id="dep-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerUnits="userSpaceOnUse"
          markerWidth="10"
          markerHeight="10"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill="var(--line-strong)" />
        </marker>
        <marker
          id="dep-arrow-hot"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerUnits="userSpaceOnUse"
          markerWidth="10"
          markerHeight="10"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill="var(--flame)" />
        </marker>
      </defs>
      {graph.edges.map((e) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) return null;
        const x1 = a.x + W;
        const y1 = a.y + H / 2;
        const x2 = b.x;
        const y2 = b.y + H / 2;
        const mid = (x1 + x2) / 2;
        return (
          <path
            key={`${e.from}-${e.to}`}
            d={`M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2 - 2} ${y2}`}
            fill="none"
            stroke={e.critical ? 'var(--flame)' : 'var(--line-strong)'}
            strokeWidth={e.critical ? 2.5 : 1.5}
            markerEnd={`url(#${e.critical ? 'dep-arrow-hot' : 'dep-arrow'})`}
          />
        );
      })}
      {graph.nodes.map((n) => {
        const p = pos.get(n.id);
        return (
          <g
            key={n.id}
            transform={`translate(${p.x} ${p.y})`}
            role="button"
            tabIndex={0}
            aria-label={`${boardKey}-${n.number} ${n.title}${n.done ? ', done' : ''}${n.critical ? ', on the critical path' : ''}${n.blockedBy ? `, waiting on ${n.blockedBy}` : ''}`}
            onClick={() => onOpen(n.id)}
            onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onOpen(n.id))}
            className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-ink [&:focus-visible>rect]:stroke-[2.5]"
          >
            <rect
              width={W}
              height={H}
              rx="10"
              fill={n.critical ? 'var(--flame-soft)' : 'var(--sheet)'}
              stroke={n.critical ? 'var(--flame)' : 'var(--line-strong)'}
              strokeWidth={n.critical ? 2 : 1}
            />
            <text x="12" y="22" fontSize="11.5" fill="var(--muted)" className="tabular">
              {boardKey}-{n.number}
            </text>
            <text
              x="12"
              y="42"
              fontSize="14"
              fontWeight="500"
              fill={n.done ? 'var(--muted)' : 'var(--ink)'}
              textDecoration={n.done ? 'line-through' : undefined}
            >
              {n.title.length > 27 ? `${n.title.slice(0, 26)}…` : n.title}
            </text>
            {n.done && <path d={`M${W - 26} 17 l4 4 l8 -9`} fill="none" stroke="var(--good)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
            {!n.done && n.blockedBy > 0 && <circle cx={W - 18} cy="19" r="4.5" fill="var(--warn)" />}
          </g>
        );
      })}
    </svg>
  );
}

// The whole board's dependency graph in a dialog. Opens when the address has ?deps=graph (the drawer's
// "Graph" button and the palette both set it), so it can be linked to.
export function DependencyGraphDialog() {
  const boardId = useMatch('/app/b/:boardId/*')?.params.boardId;
  const [params, setParams] = useSearchParams();
  const open = params.get('deps') === 'graph' && !!boardId;
  const board = useBoard(boardId).data?.board;
  const tasksUpdated = useTasks(boardId).dataUpdatedAt;
  const q = useQuery({
    queryKey: ['deps', boardId, 'graph', tasksUpdated],
    queryFn: () => api.get(`/deps/${boardId}/graph`).then((r) => r.data),
    enabled: open,
  });
  const set = (fn) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      fn(n);
      return n;
    });
  const g = q.data;
  const key = board?.key ?? '';
  const byId = new Map((g?.nodes || []).map((n) => [n.id, n]));

  return (
    <RD.Root open={open} onOpenChange={(o) => !o && set((n) => n.delete('deps'))}>
      <RD.Portal>
        <RD.Overlay className="rr-overlay fixed inset-0 z-40 bg-ink/35" />
        <RD.Content className="rr-dialog fixed top-1/2 left-1/2 z-50 flex max-h-[90svh] w-[min(1040px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-sheet text-ink shadow-[0_24px_60px_-20px_rgba(30,28,20,0.45)]">
          <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3 sm:px-6">
            <div>
              <RD.Title className="font-display flex items-center gap-2 text-[22px] font-semibold">
                <Workflow className="size-5" aria-hidden /> Dependencies
              </RD.Title>
              <RD.Description className="mt-1 text-sm text-muted">
                Arrows run from the task that must finish to the task it holds up. The orange chain is the longest one left.
              </RD.Description>
            </div>
            <RD.Close
              className="-mr-2 inline-flex size-9 items-center justify-center rounded-[var(--radius)] text-muted hover:bg-panel-2 hover:text-ink"
              aria-label="Close"
            >
              <X className="size-4" />
            </RD.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-5 pb-5 sm:px-6">
            {q.isLoading && <Skeleton className="h-64" />}
            {q.error && <ErrorState message={errorMessage(q.error)} onRetry={q.refetch} />}
            {g && g.nodes.length === 0 && (
              <div className="rounded-xl border border-dashed border-line-strong px-5 py-8">
                <p className="font-medium">No dependencies on this board yet.</p>
                <p className="mt-1 max-w-prose text-sm text-muted">
                  Open a card and press “Add blocker” to say another task must finish first. The chain and its critical path are drawn here.
                </p>
              </div>
            )}
            {g && g.nodes.length > 0 && (
              <>
                <p className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
                  {g.criticalPath.length > 0 ? (
                    <span>
                      <span className="font-semibold text-flame">Critical path</span>{' '}
                      <span className="tabular">{g.criticalPath.map((id) => `${key}-${byId.get(id)?.number}`).join(' → ')}</span>
                      {' · about '}
                      <span className="tabular font-medium">
                        {g.criticalDays} {g.criticalDays === 1 ? 'day' : 'days'}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-good">
                      <Check className="size-4" aria-hidden /> Everything on the graph is done.
                    </span>
                  )}
                  <span className="text-muted">
                    {g.samples > 0 ? `${g.medianCycleDays} d per task, the median of ${g.samples} finished` : '1 day per task until some tasks finish'}
                  </span>
                </p>
                <div className="overflow-auto rounded-xl border border-line bg-bg">
                  <GraphSvg
                    graph={g}
                    boardKey={key}
                    onOpen={(id) =>
                      set((n) => {
                        n.delete('deps');
                        n.set('task', id);
                      })
                    }
                  />
                </div>
              </>
            )}
          </div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
