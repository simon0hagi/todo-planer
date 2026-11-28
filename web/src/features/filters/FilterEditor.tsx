/**
 * Filter-Editor (O6) als Dialog: Name, Farbe und Kriterien. Nicht gesetzte Kriterien werden
 * weggelassen. Die Vorschau zählt während der Eingabe, wie viele Aufgaben passen.
 */
import { useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { filterView, INBOX_CRITERION, type Filter } from '../../core';
import { nowInstant, useClock, useToday } from '../../app/data/context';
import { FolderIcon, Icon } from '../../app/ui/Icon';
import { Modal } from '../../app/ui/Modal';
import { btnPrimary, btnSecondary, errorText, input, label as labelClass } from '../../app/ui/styles';
import { ColorPicker } from '../projects/dialogs';
import { colorVar, type TaskIndex } from '../tasks/taskIndex';
import {
  criteriaFromDraft,
  DEADLINE_LABELS,
  DEADLINE_OPTIONS,
  draftFromFilter,
  nameError,
  PRIORITIES,
  toggle,
  type DeadlineCriterion,
  type FilterDraft,
  type ScheduledCriterion,
} from './criteria';

interface Choice {
  id: string;
  name: string;
  color?: string;
  /** Zusatz wie „archiviert“ oder „gelöscht“. */
  note?: string;
}

/** Wahlmöglichkeiten: vorhandene Einträge, dazu ids aus den Kriterien, die es nicht mehr gibt. */
function withMissing(live: Choice[], selected: readonly string[], deletedNames: ReadonlyMap<string, string>): Choice[] {
  const known = new Set(live.map((c) => c.id));
  const missing = selected
    .filter((id) => !known.has(id))
    .map((id) => ({ id, name: deletedNames.get(id) ?? 'Unbekannt', note: 'gelöscht' }));
  return [...live, ...missing];
}

const SCHEDULED_CHOICES: [ScheduledCriterion | '', string][] = [
  ['', 'Egal'],
  ['yes', 'Ja (künftiger Zeitblock)'],
  ['no', 'Nein'],
];

export function FilterEditor({
  filter,
  index,
  onSubmit,
  onClose,
}: {
  filter: Filter | null;
  index: TaskIndex;
  onSubmit: (draft: FilterDraft) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<FilterDraft>(() => draftFromFilter(filter));
  const [error, setError] = useState<string | null>(null);
  const clock = useClock();
  const today = useToday();
  const nameRef = useRef<HTMLInputElement>(null);
  const formId = useId();
  const nameId = useId();
  const errorId = useId();
  const deadlineId = useId();
  const set = (patch: Partial<FilterDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const count = useMemo(
    () => filterView(index.snapshot, criteriaFromDraft(draft), today, nowInstant(clock)).length,
    [index, draft, today, clock],
  );

  const deletedProjectNames = useMemo(() => new Map(index.snapshot.projects.filter((p) => p.deleted).map((p) => [p.id, p.name])), [index]);
  const deletedLabelNames = useMemo(() => new Map(index.snapshot.labels.filter((l) => l.deleted).map((l) => [l.id, l.name])), [index]);

  const projectChoices = useMemo(() => {
    const all = [...index.projects.values()].sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : 1));
    const live: Choice[] = [
      { id: INBOX_CRITERION, name: 'Eingang' },
      ...all.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, color: p.color })),
      ...all.filter((p) => p.archived).map((p) => ({ id: p.id, name: p.name, color: p.color, note: 'archiviert' })),
    ];
    return withMissing(live, draft.projectIds, deletedProjectNames);
  }, [index, draft.projectIds, deletedProjectNames]);

  const labelChoices = useMemo(
    () => withMissing(index.activeLabels.map((l) => ({ id: l.id, name: l.name, color: l.color })), draft.labelIds, deletedLabelNames),
    [index, draft.labelIds, deletedLabelNames],
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = nameError(draft.name);
    if (problem) {
      setError(problem);
      nameRef.current?.focus();
      return;
    }
    onSubmit(draft);
    onClose();
  };

  return (
    <Modal
      title={filter ? 'Filter bearbeiten' : 'Neuer Filter'}
      onClose={onClose}
      initialFocus={nameRef}
      footer={
        <>
          <p className="mr-auto self-center text-sm text-muted" role="status" aria-live="polite">
            {count === 1 ? '1 Aufgabe' : `${count} Aufgaben`}
          </p>
          <button type="button" className={btnSecondary} onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" form={formId} className={btnPrimary}>
            {filter ? 'Speichern' : 'Anlegen'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <div>
          <label htmlFor={nameId} className={labelClass}>
            Name
          </label>
          <input
            ref={nameRef}
            id={nameId}
            className={`${input} mt-1`}
            value={draft.name}
            placeholder="z. B. P1 diese Woche"
            onChange={(e) => {
              set({ name: e.target.value });
              setError(null);
            }}
            aria-invalid={error !== null}
            aria-describedby={error ? errorId : undefined}
          />
          {error ? (
            <p id={errorId} className={`${errorText} mt-1`}>
              {error}
            </p>
          ) : null}
        </div>
        <ColorPicker value={draft.color} onChange={(color) => set({ color })} />

        <Group legend="Priorität" hint="Keine Auswahl = alle">
          <div className="flex flex-wrap gap-2">
            {PRIORITIES.map((p) => (
              <CheckChip key={p} checked={draft.priorities.includes(p)} onChange={() => set({ priorities: toggle(draft.priorities, p) })}>
                <span className="inline-flex" style={{ color: `var(--prio-${p})` }} aria-hidden="true">
                  <Icon name="flag" size={16} />
                </span>
                <span aria-hidden="true">P{p}</span>
                <span className="sr-only">Priorität {p}</span>
              </CheckChip>
            ))}
          </div>
        </Group>

        <Group legend="Projekte" hint="Keine Auswahl = alle">
          <ChoiceList
            choices={projectChoices}
            selected={draft.projectIds}
            onToggle={(id) => set({ projectIds: toggle(draft.projectIds, id) })}
            icon={(c) => (c.id === INBOX_CRITERION ? 'inbox' : null)}
          />
        </Group>

        <Group legend="Labels" hint="Keine Auswahl = alle">
          {labelChoices.length === 0 ? (
            <p className="text-sm text-muted">Noch keine Labels.</p>
          ) : (
            <>
              <ChoiceList
                choices={labelChoices}
                selected={draft.labelIds}
                onToggle={(id) => set({ labelIds: toggle(draft.labelIds, id) })}
                icon={() => 'tag'}
              />
              <div role="radiogroup" aria-label="Label-Verknüpfung" className="mt-2 flex flex-wrap gap-4 text-sm">
                {(['any', 'all'] as const).map((mode) => (
                  <label key={mode} className="inline-flex min-h-10 items-center gap-2">
                    <input
                      type="radio"
                      name="labelMode"
                      className="size-4"
                      checked={draft.labelMode === mode}
                      disabled={draft.labelIds.length < 2}
                      onChange={() => set({ labelMode: mode })}
                    />
                    {mode === 'any' ? 'Irgendeins davon' : 'Alle davon'}
                  </label>
                ))}
              </div>
            </>
          )}
        </Group>

        <div>
          <label htmlFor={deadlineId} className={labelClass}>
            Deadline
          </label>
          <select
            id={deadlineId}
            className={`${input} mt-1`}
            value={draft.deadline}
            onChange={(e) => set({ deadline: e.target.value as DeadlineCriterion | '' })}
          >
            <option value="">Egal</option>
            {DEADLINE_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {DEADLINE_LABELS[d]}
              </option>
            ))}
          </select>
        </div>

        <Group legend="Eingeplant">
          <div role="radiogroup" aria-label="Eingeplant" className="flex flex-wrap gap-4 text-sm">
            {SCHEDULED_CHOICES.map(([value, text]) => (
              <label key={value || 'egal'} className="inline-flex min-h-10 items-center gap-2">
                <input type="radio" name="scheduled" className="size-4" checked={draft.scheduled === value} onChange={() => set({ scheduled: value })} />
                {text}
              </label>
            ))}
          </div>
        </Group>
      </form>
    </Modal>
  );
}

function Group({ legend, hint, children }: { legend: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className={labelClass}>
        {legend}
        {hint ? <span className="ml-2 font-normal text-muted">{hint}</span> : null}
      </legend>
      <div className="mt-1">{children}</div>
    </fieldset>
  );
}

function CheckChip({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label
      className={`inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border px-3 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${checked ? 'border-accent bg-bg font-semibold' : 'border-line'}`}
    >
      <input type="checkbox" className="sr-only" checked={checked} onChange={onChange} />
      {checked ? <Icon name="check" size={14} /> : null}
      {children}
    </label>
  );
}

function ChoiceList({
  choices,
  selected,
  onToggle,
  icon,
}: {
  choices: Choice[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  icon: (c: Choice) => 'inbox' | 'tag' | null;
}) {
  return (
    <ul className="flex flex-col">
      {choices.map((c) => {
        const name = icon(c);
        return (
          <li key={c.id}>
            <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-1 hover:bg-bg">
              <input type="checkbox" className="size-4" checked={selected.includes(c.id)} onChange={() => onToggle(c.id)} />
              {name ? (
                <span className="inline-flex" style={c.color ? { color: colorVar(c.color) } : undefined} aria-hidden="true">
                  <Icon name={name} size={16} />
                </span>
              ) : (
                // Projekte (W21): Ordner-Symbol in der Projektfarbe statt Farbpunkt.
                <FolderIcon color={colorVar(c.color ?? 'gray')} />
              )}
              <span className="flex-1 break-words">
                {c.name}
                {c.note ? (
                  <>
                    {' '}
                    <span className="text-xs text-muted">({c.note})</span>
                  </>
                ) : null}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
