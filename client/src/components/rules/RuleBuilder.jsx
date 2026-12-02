import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import clsx from 'clsx';
import { errorMessage } from '../../lib/api';
import { PRIORITIES, PRIORITY } from '../../lib/format';
import { Button, IconButton } from '../ui/Button';
import { Select } from '../ui/Select';
import { describeAction, describeTrigger, draftProblem, toPayload } from './sentence';

const TRIGGERS = [
  ['moved_to', 'A card moves to…'],
  ['label_added', 'A label is added'],
  ['due_within', 'A card is due soon'],
];
const ACTIONS = [
  ['assign', 'Assign someone'],
  ['add_label', 'Add a label'],
  ['set_priority', 'Set the priority'],
  ['move', 'Move the card'],
  ['notify', 'Notify someone'],
];
const DAYS = [1, 2, 3, 5, 7, 14];
const FIELD =
  'h-10 w-full min-w-0 rounded-[var(--radius)] border border-line-strong bg-control px-3 text-[15px] text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ballpoint/30';

const blankAction = (type) => ({ type, user: '', label: '', priority: '', column: '' });
const startDraft = () => ({ name: '', trigger: { type: 'moved_to', column: '' }, actions: [blankAction('assign')] });

// Builds a rule as a sentence: "When [trigger], then [action] [and action]".
export function RuleBuilder({ board, members, saving, onSave, onCancel, serverError }) {
  const [draft, setDraft] = useState(startDraft);
  const [touched, setTouched] = useState(false);
  const people = members.filter((m) => m.role !== 'viewer').map((m) => ({ value: m._id, label: m.name }));
  const columns = board.columns.map((c) => ({ value: c._id, label: c.name }));
  const problem = draftProblem(draft);
  const byId = Object.fromEntries(members.map((m) => [m._id, m]));
  const setTrigger = (patch) => setDraft((d) => ({ ...d, trigger: { ...d.trigger, ...patch } }));
  const setAction = (i, patch) => setDraft((d) => ({ ...d, actions: d.actions.map((a, j) => (j === i ? { ...a, ...patch } : a)) }));

  const submit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (problem) return;
    onSave(toPayload(draft));
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line-strong bg-sheet p-4 shadow-[var(--shadow-card)] sm:p-5" aria-label="New rule">
      <fieldset className="min-w-0">
        <legend className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">When</legend>
        <div role="radiogroup" aria-label="Trigger" className="mt-2 flex flex-wrap gap-1.5">
          {TRIGGERS.map(([type, label]) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={draft.trigger.type === type}
              onClick={() => setTrigger({ type })}
              className={clsx(
                'h-9 rounded-lg border px-3 text-[14px] transition-colors',
                draft.trigger.type === type ? 'border-ink bg-ink font-medium text-white' : 'border-line-strong bg-surface text-ink hover:bg-panel',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-2.5 max-w-sm">
          {draft.trigger.type === 'moved_to' && (
            <Select label="Column the card moves to" placeholder="Choose a column" value={draft.trigger.column} onValueChange={(column) => setTrigger({ column })} options={columns} className="w-full" />
          )}
          {draft.trigger.type === 'label_added' && (
            <input
              aria-label="Label that is added"
              className={FIELD}
              placeholder="Label, for example bug"
              maxLength={24}
              value={draft.trigger.label ?? ''}
              onChange={(e) => setTrigger({ label: e.target.value.replace(/^#/, '') })}
            />
          )}
          {draft.trigger.type === 'due_within' && (
            <Select
              label="Days before the due date"
              placeholder="How many days"
              value={String(draft.trigger.days ?? '')}
              onValueChange={(days) => setTrigger({ days: Number(days) })}
              options={DAYS.map((d) => ({ value: String(d), label: `Within ${d} ${d === 1 ? 'day' : 'days'}` }))}
              className="w-full"
            />
          )}
        </div>
      </fieldset>

      <fieldset className="mt-5 min-w-0">
        <legend className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">Then</legend>
        <ul className="mt-2 flex flex-col gap-2">
          {draft.actions.map((a, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[200px_minmax(0,1fr)_auto]">
              <Select
                label={`Action ${i + 1}`}
                value={a.type}
                onValueChange={(type) => setAction(i, blankAction(type))}
                options={ACTIONS.map(([value, label]) => ({ value, label }))}
                className="w-full"
              />
              <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:row-start-auto">
                {(a.type === 'assign' || a.type === 'notify') && (
                  <Select label="Person" placeholder="Choose a person" value={a.user} onValueChange={(user) => setAction(i, { user })} options={people} className="w-full" />
                )}
                {a.type === 'add_label' && (
                  <input
                    aria-label="Label to add"
                    className={FIELD}
                    placeholder="Label, for example qa"
                    maxLength={24}
                    value={a.label}
                    onChange={(e) => setAction(i, { label: e.target.value.replace(/^#/, '') })}
                  />
                )}
                {a.type === 'set_priority' && (
                  <Select
                    label="Priority"
                    placeholder="Choose a priority"
                    value={a.priority}
                    onValueChange={(priority) => setAction(i, { priority })}
                    options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY[p].label }))}
                    className="w-full"
                  />
                )}
                {a.type === 'move' && (
                  <Select label="Column to move to" placeholder="Choose a column" value={a.column} onValueChange={(column) => setAction(i, { column })} options={columns} className="w-full" />
                )}
              </div>
              <IconButton
                label={`Remove action ${i + 1}`}
                disabled={draft.actions.length === 1}
                onClick={() => setDraft((d) => ({ ...d, actions: d.actions.filter((_, j) => j !== i) }))}
                className="disabled:opacity-30"
              >
                <X className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
        {draft.actions.length < 5 && (
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setDraft((d) => ({ ...d, actions: [...d.actions, blankAction('add_label')] }))}>
            <Plus className="size-3.5" /> Add another action
          </Button>
        )}
      </fieldset>

      <div className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="block min-w-0">
          <span className="text-[13px] text-muted">Name (optional)</span>
          <input className={clsx(FIELD, 'mt-1')} maxLength={60} placeholder="Send to QA" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
        </label>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="flame" loading={saving}>
            Save rule
          </Button>
        </div>
      </div>
      <p className="mt-3 text-[13px] text-ink-2" aria-live="polite">
        {!problem ? (
          <>
            When {describeTrigger({ ...draft.trigger, label: draft.trigger.label?.trim() }, board)}: {draft.actions.map((a) => describeAction(a, board, byId)).join(', ')}.
          </>
        ) : touched ? (
          <span role="alert" className="text-bad">
            {problem}
          </span>
        ) : (
          <span className="text-muted">Pick a trigger and what should happen.</span>
        )}
      </p>
      {serverError && (
        <p role="alert" className="mt-2 rounded-lg bg-bad-bg px-3 py-2 text-[13px] text-bad">
          {errorMessage(serverError)}
        </p>
      )}
    </form>
  );
}
