import { useState } from 'react';
import { Plus, Trash2, Zap } from 'lucide-react';
import clsx from 'clsx';
import { useBoardCtx } from '../../components/board/BoardLayout';
import { useRuleActions, useRules } from '../../components/rules/useRules';
import { RuleBuilder } from '../../components/rules/RuleBuilder';
import { describeAction, describeTrigger } from '../../components/rules/sentence';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/States';
import { errorMessage } from '../../lib/api';
import { ago } from '../../lib/format';

function Switch({ on, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={clsx('relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors disabled:opacity-50', on ? 'bg-good' : 'bg-line-strong')}
    >
      <span className={clsx('size-[18px] rounded-full bg-white shadow-sm transition-transform duration-150', on ? 'translate-x-[18px]' : 'translate-x-[3px]')} />
    </button>
  );
}

function RuleRow({ rule, board, byId, canEdit, actions }) {
  const [confirming, setConfirming] = useState(false);
  const label = rule.name || 'this rule';
  return (
    <li className={clsx('flex items-start gap-3 rounded-xl border border-line bg-sheet p-4 transition-opacity sm:gap-4', !rule.enabled && 'opacity-70')}>
      <span className={clsx('mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg', rule.enabled ? 'bg-flame-soft text-[#b33a0c]' : 'bg-panel text-muted')} aria-hidden>
        <Zap className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        {rule.name && <p className="truncate text-[15px] font-semibold">{rule.name}</p>}
        <p className={clsx('text-[14px] text-ink-2', !rule.name && 'text-[15px] text-ink')}>
          <span className="text-muted">When</span> {describeTrigger(rule.trigger, board)}
          <span className="text-muted">: </span>
          {rule.actions.map((a) => describeAction(a, board, byId)).join(', ')}
        </p>
        <p className="mt-1 text-[12px] text-muted">
          {rule.runCount > 0 ? `Ran ${rule.runCount} ${rule.runCount === 1 ? 'time' : 'times'} · last ${ago(rule.lastRunAt)}` : 'Has not run yet'}
          {!rule.enabled && ' · paused'}
        </p>
      </div>
      {canEdit && (
        <div className="flex shrink-0 items-center gap-2">
          <Switch
            on={rule.enabled}
            label={`${rule.enabled ? 'Pause' : 'Turn on'} ${label}`}
            onChange={(enabled) => actions.update.mutate({ id: rule._id, enabled })}
            disabled={actions.update.isPending}
          />
          {confirming ? (
            <span className="flex items-center gap-1">
              <Button size="sm" variant="danger" loading={actions.remove.isPending} onClick={() => actions.remove.mutate(rule._id)}>
                Delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-panel hover:text-bad"
              aria-label={`Delete ${rule.name || 'rule'}`}
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// "When this happens, do that" for one board. Editors and owners build rules; everyone can read them.
export default function AutomationsView() {
  const { board, members, byId, canEdit, myRole } = useBoardCtx();
  const rules = useRules(board._id);
  const actions = useRuleActions(board._id);
  const [building, setBuilding] = useState(false);
  const mayEdit = myRole === 'owner' || myRole === 'editor';
  const list = rules.data || [];

  return (
    <div className="w-full max-w-3xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[clamp(1.25rem,1.1rem+0.6vw,1.6rem)] font-semibold">Automations</h2>
          <p className="mt-1 max-w-prose text-[14px] text-muted">Rules do the repeat work. What a rule does never starts another rule, so they cannot loop.</p>
        </div>
        {mayEdit && !building && list.length > 0 && (
          <Button variant="primary" onClick={() => setBuilding(true)}>
            <Plus className="size-4" /> New rule
          </Button>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-3">
        {building && (
          <RuleBuilder
            board={board}
            members={members}
            saving={actions.create.isPending}
            serverError={actions.create.error}
            onCancel={() => {
              setBuilding(false);
              actions.create.reset();
            }}
            onSave={(body) => actions.create.mutate(body, { onSuccess: () => setBuilding(false) })}
          />
        )}
        {rules.isLoading && <SkeletonRows rows={2} />}
        {rules.error && <ErrorState message={errorMessage(rules.error)} onRetry={rules.refetch} />}
        {rules.data && list.length === 0 && !building && (
          <EmptyState
            title={mayEdit ? 'No rules on this board yet' : 'No rules on this board'}
            action={
              mayEdit && (
                <Button variant="flame" onClick={() => setBuilding(true)}>
                  <Plus className="size-4" /> Create your first rule
                </Button>
              )
            }
          >
            {mayEdit
              ? 'A rule does the same small job every time. For example, when a card moves into Review, assign a reviewer and add a label.'
              : 'Owners and editors can add rules here.'}
          </EmptyState>
        )}
        {list.length > 0 && (
          <ul className="flex flex-col gap-3" aria-label="Rules">
            {list.map((r) => (
              <RuleRow key={r._id} rule={r} board={board} byId={byId} canEdit={canEdit && mayEdit} actions={actions} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
