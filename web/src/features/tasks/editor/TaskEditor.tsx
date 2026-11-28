/**
 * Aufgaben-Editor: breit als Seitenfenster rechts, schmal als Blatt von unten (UI-LEITFADEN).
 * Hängt an der Adresse (`?edit=…`), damit „Zurück“ ihn schließt.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { EMPTY_SNAPSHOT, effectiveDuration, resolveSettings, type Id, type Task } from '../../../core';
import { addDays } from '../../../core/time';
import { nowInstant, useClock, useToday } from '../../../app/data/context';
import { useLocation } from '../../../app/router';
import { useWriter } from '../../../app/undo';
import { FolderIcon, Icon } from '../../../app/ui/Icon';
import { Modal } from '../../../app/ui/Modal';
import { btnDanger, btnPrimary, btnSecondary, chip, errorText, hint, iconBtn, input, label as labelClass } from '../../../app/ui/styles';
import { saveKeyHint } from '../../../app/shortcuts/commands';
import { useNotifyActions } from '../../notify/context';
import { ReminderPermissionHint } from '../../notify/PermissionUi';
import { formatMinuteRange } from '../../planner/format';
import { dialogRange, isValidBlockRange, UNDO_SCHEDULED } from '../../planner/usePlannerActions';
import { formatAbsoluteDate, formatCount, formatDuration } from '../../shared/format';
import { newId } from '../../shared/ids';
import { editorTarget, useEditorNav, type EditorTarget, type NewTaskBlock, type NewTaskPrefill } from '../editorNav';
import { colorVar, useTaskIndex, type TaskIndex } from '../taskIndex';
import { useDuplicateAndOpen, useTaskActions } from '../useTaskActions';
import { applyDefaultReminder, initialDefaultReminder, NO_DEFAULT_REMINDER, type DefaultReminderContext, type DefaultReminderState } from './defaultReminder';
import { DeadlineField, describeRecurrence, FieldError, PriorityField, RecurrenceField, RemindersField, StartField } from './fields';
import {
  codePointLength,
  draftToRecords,
  emptyDraft,
  estimateTaskBytes,
  formatKib,
  isRealDate,
  LIMITS,
  RECORD_SAVE_LIMIT_BYTES,
  RECORD_WARN_BYTES,
  START_AFTER_DEADLINE,
  startAfterDeadline,
  taskToDraft,
  validateDraft,
  type DraftErrors,
  type TaskDraft,
} from './validation';

/** Zeigt den Editor, wenn die Adresse es verlangt. */
export function TaskEditorHost() {
  const { params } = useLocation();
  const target = editorTarget(params);
  if (target === null) return null;
  const key = target.mode === 'edit' ? `edit:${target.id}` : `new:${params.toString()}`;
  return <TaskEditor key={key} target={target} />;
}

function prefillDraft(prefill: NewTaskPrefill, index: TaskIndex): TaskDraft {
  const project = prefill.projectId ? index.projects.get(prefill.projectId) : undefined;
  const section = prefill.sectionId ? index.sections.get(prefill.sectionId) : undefined;
  const parent = prefill.parentId ? index.tasks.get(prefill.parentId) : undefined;
  const label = prefill.labelId ? index.labels.get(prefill.labelId) : undefined;
  const validParent = parent && parent.parentId === null ? parent : undefined;
  return emptyDraft({
    projectId: validParent ? validParent.projectId : (project?.id ?? null),
    sectionId: validParent ? validParent.sectionId : section && section.projectId === project?.id ? section.id : null,
    parentId: validParent?.id ?? null,
    deadlineDate: prefill.deadlineDate && isRealDate(prefill.deadlineDate) ? prefill.deadlineDate : '',
    labelIds: label ? [label.id] : [],
    ...(prefill.priority ? { priority: prefill.priority } : {}),
  });
}

const FIELD_ORDER: (keyof DraftErrors)[] = ['title', 'description', 'deadline', 'start', 'recurrence', 'labels', 'duration', 'reminders', 'subtasks'];

function TaskEditor({ target }: { target: NonNullable<EditorTarget> }) {
  const index = useTaskIndex();
  const editor = useEditorNav();
  const existing = target.mode === 'edit' ? index.tasks.get(target.id) : undefined;
  if (target.mode === 'edit' && !existing) {
    return (
      <Modal title="Aufgabe" onClose={editor.close} variant="panel">
        <p className="text-muted">Diese Aufgabe gibt es nicht mehr. Vielleicht wurde sie gelöscht.</p>
      </Modal>
    );
  }
  return <EditorForm existing={existing ?? null} prefill={target.mode === 'new' ? target.prefill : {}} index={index} />;
}

function EditorForm({ existing, prefill, index }: { existing: Task | null; prefill: NewTaskPrefill; index: TaskIndex }) {
  const clock = useClock();
  const today = useToday();
  const editor = useEditorNav();
  const writer = useWriter();
  const actions = useTaskActions();
  const notifyActions = useNotifyActions();
  const settings = resolveSettings(index.snapshot.settings);
  // Standard-Erinnerung (W17): Regel „wann“ mit der Deadline vor der Bearbeitung (neu: keine).
  const reminderCtx: DefaultReminderContext = { before: existing ? { deadlineDate: existing.deadlineDate } : null, settings, newId };
  const [initial] = useState<{ draft: TaskDraft; auto: DefaultReminderState }>(() => {
    if (existing) return { draft: taskToDraft(existing, index.reminders.get(existing.id) ?? [], clock.zone), auto: NO_DEFAULT_REMINDER };
    // Neue Aufgabe mit vorbelegter Deadline (z. B. aus „Heute“): Standard-Erinnerung gleich zeigen.
    const { draft: d, state } = initialDefaultReminder(prefillDraft(prefill, index), reminderCtx);
    return { draft: d, auto: state };
  });
  const [draft, setDraft] = useState<TaskDraft>(initial.draft);
  const [auto, setAuto] = useState<DefaultReminderState>(initial.auto);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [tried, setTried] = useState(false);
  const [subtaskText, setSubtaskText] = useState('');
  // W20: im Planer gezogener Zeitraum; „×“ entfernt ihn, dann entsteht nur die Aufgabe.
  const [block, setBlock] = useState<NewTaskBlock | null>(() => (existing === null && !prefill.parentId ? (prefill.block ?? null) : null));
  const titleRef = useRef<HTMLInputElement>(null);
  const duplicate = useDuplicateAndOpen();
  const { params } = useLocation();
  const selectTitle = params.get('select') === 'title';
  // Kopie (W9): Titel markiert, damit man ihn gleich überschreiben kann. Läuft nach dem Fokus des Dialogs.
  useEffect(() => {
    if (selectTitle) titleRef.current?.select();
    // Nur beim Öffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Schützt vor doppeltem Speichern (z. B. zweimal `Strg+Enter`). */
  const saving = useRef(false);
  const formId = useId();
  const ids = {
    title: useId(),
    description: useId(),
    project: useId(),
    section: useId(),
    duration: useId(),
    subtask: useId(),
    err: useId(),
  };

  const set = (patch: Partial<TaskDraft>) => {
    const applied = applyDefaultReminder(draft, { ...draft, ...patch }, auto, reminderCtx);
    const next = applied.draft;
    setDraft(next);
    setAuto(applied.state);
    // Erlaubnis für Benachrichtigungen wie beim ersten Anlegen einer Erinnerung (noch im Klick).
    if (applied.added) notifyActions.askOnce();
    if (tried) setErrors(validateDraft(next, existing));
  };

  const parent = draft.parentId !== null ? index.tasks.get(draft.parentId) : undefined;
  const isSubtask = draft.parentId !== null;
  const projectOptions = index.activeProjects.slice();
  const currentProject = draft.projectId !== null ? index.projects.get(draft.projectId) : undefined;
  if (currentProject && currentProject.archived) projectOptions.push(currentProject);
  const sections = [...index.sections.values()]
    .filter((s) => s.projectId === draft.projectId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const existingSubtasks = existing && existing.parentId === null ? (index.subtasks.get(existing.id) ?? []) : [];
  // W16: Summe der offenen Unteraufgaben, die ohne eigene Dauer gilt.
  const subtaskSum =
    existing && existing.parentId === null
      ? effectiveDuration({ ...EMPTY_SNAPSHOT, tasks: [{ ...existing, durationMin: null }, ...existingSubtasks] }, existing.id)
      : null;
  const showSum = subtaskSum !== null && draft.durationMin.trim() === '';

  /** `after`: statt zu schließen (z. B. „Duplizieren“ nach dem Speichern). */
  const submit = async (e?: FormEvent, after?: () => Promise<unknown>) => {
    e?.preventDefault();
    if (saving.current) return;
    const pending = subtaskText.trim() !== '' ? { ...draft, newSubtasks: [...draft.newSubtasks, subtaskText] } : draft;
    const found = validateDraft(pending, existing);
    setTried(true);
    setErrors(found);
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) {
      document.querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] textarea, [data-field="${first}"] select`)?.focus();
      return;
    }
    const snapshot = index.snapshot;
    const now = nowInstant(clock);
    const records = draftToRecords(pending, {
      existing,
      tasks: snapshot.tasks,
      existingReminders: existing ? (index.reminders.get(existing.id) ?? []) : [],
      now,
      zone: clock.zone,
      newId,
    });
    // W20: Aufgabe und Zeitblock in einem Schreibvorgang; Meldung „Eingeplant“ mit Rückgängig.
    let undoMessage: string | undefined;
    const created = records[0];
    if (!existing && block && created?.type === 'task') {
      const range = dialogRange(block.date, block.startMin, block.endMin - block.startMin, clock.zone);
      if (isValidBlockRange(range.startAt, range.endAt)) {
        records.push({ type: 'timeBlock', id: newId(), createdAt: now, updatedAt: now, deleted: false, taskId: created.id, ...range });
        undoMessage = UNDO_SCHEDULED;
      }
    }
    // Vorbelegte Standard-Erinnerung (W17): Erlaubnis spätestens beim Anlegen, noch im Klick.
    if (auto.id !== null && pending.reminders.some((r) => r.id === auto.id)) notifyActions.askOnce();
    saving.current = true;
    const ok = await writer.write(records, undoMessage);
    saving.current = false;
    if (!ok) return;
    if (!existing && undoMessage === undefined) writer.notify(isSubtask ? 'Unteraufgabe angelegt' : 'Aufgabe angelegt');
    if (after) await after();
    else editor.close();
  };

  const addSubtask = () => {
    if (subtaskText.trim() === '') return;
    set({ newSubtasks: [...draft.newSubtasks, subtaskText] });
    setSubtaskText('');
  };

  const onSubtaskKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSubtask();
    }
  };

  const errorCount = Object.keys(errors).length;
  const descriptionLength = codePointLength(draft.description);
  const descriptionOver = descriptionLength > LIMITS.description;
  const recordBytes = estimateTaskBytes(draft, existing);
  const sizeWarning = recordBytes >= RECORD_WARN_BYTES;
  const sizeOver = recordBytes > RECORD_SAVE_LIMIT_BYTES;
  // Start nach der Deadline: sofort anzeigen, Speichern gesperrt (UI-LEITFADEN „Vorgaben für AP25“).
  const startBlocked = !isSubtask && startAfterDeadline(draft);
  const startError = errors.start ?? (startBlocked ? START_AFTER_DEADLINE : undefined);
  const title = existing ? (isSubtask ? 'Unteraufgabe bearbeiten' : 'Aufgabe bearbeiten') : isSubtask ? 'Neue Unteraufgabe' : 'Neue Aufgabe';

  return (
    <Modal
      title={title}
      onClose={editor.close}
      variant="panel"
      initialFocus={titleRef}
      onSubmitShortcut={() => void submit()}
      footer={
        <>
          {existing ? (
            <button
              type="button"
              className={`${btnDanger} mr-auto`}
              onClick={() => {
                editor.close();
                void actions.remove(existing.id);
              }}
            >
              <Icon name="trash" size={18} />
              Löschen
            </button>
          ) : null}
          {existing ? (
            // W9: speichert zuerst (nichts geht verloren, die Kopie entspricht dem Gezeigten), dann Kopie und deren Editor.
            <button
              type="button"
              className={btnSecondary}
              onClick={() => void submit(undefined, () => duplicate(existing.id, { replace: true }))}
            >
              <Icon name="copy" size={18} />
              Duplizieren
            </button>
          ) : null}
          <button type="button" className={btnSecondary} onClick={editor.close}>
            Abbrechen
          </button>
          <button type="submit" form={formId} className={btnPrimary} disabled={startBlocked} title={saveKeyHint()}>
            {existing ? 'Speichern' : 'Anlegen'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-5">
        {errorCount > 0 ? (
          <p role="alert" className={errorText}>
            Bitte prüf die markierten Felder.
          </p>
        ) : null}

        {isSubtask ? (
          <p className="text-sm text-muted">
            Unteraufgabe von „{parent?.title ?? 'unbekannt'}“
          </p>
        ) : null}

        {block ? (
          <div data-field="block" className="-mb-2 flex items-center gap-2 rounded-lg border border-line bg-bg py-0.5 pl-3 text-sm">
            <Icon name="clock" size={16} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              Zeitblock: {formatAbsoluteDate(block.date, today)}, {formatMinuteRange(block.startMin, block.endMin)}
            </span>
            <button type="button" className={iconBtn} aria-label="Zeitblock entfernen" onClick={() => setBlock(null)}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ) : null}

        <div data-field="title">
          <label htmlFor={ids.title} className={labelClass}>
            Titel
          </label>
          <input
            ref={titleRef}
            id={ids.title}
            className={`${input} mt-1`}
            value={draft.title}
            required
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? `${ids.err}-title` : undefined}
            onChange={(e) => set({ title: e.target.value })}
          />
          <FieldError id={`${ids.err}-title`} text={errors.title} />
        </div>

        <div data-field="description">
          <label htmlFor={ids.description} className={labelClass}>
            Beschreibung
          </label>
          <textarea
            id={ids.description}
            className={`${input} mt-1 min-h-20`}
            rows={3}
            value={draft.description}
            aria-invalid={errors.description || descriptionOver || sizeOver ? true : undefined}
            aria-describedby={`${ids.description}-count${errors.description ? ` ${ids.err}-description` : ''}`}
            onChange={(e) => set({ description: e.target.value })}
          />
          <p id={`${ids.description}-count`} className={`mt-1 text-right text-xs ${descriptionOver ? 'text-danger' : 'text-muted'}`}>
            {formatCount(descriptionLength)} / {formatCount(LIMITS.description)} Zeichen
            {descriptionOver ? ' – zu lang' : ''}
          </p>
          {sizeWarning && !errors.description ? (
            <p role="status" className={`mt-1 text-sm ${sizeOver ? 'text-danger' : 'text-text'}`}>
              <Icon name="alert" size={16} className="mr-1 inline" />
              {sizeOver
                ? `Die Aufgabe ist mit ${formatKib(recordBytes)} KiB zu groß zum Speichern (höchstens 32 KiB). Kürz die Beschreibung.`
                : `Die Aufgabe belegt ${formatKib(recordBytes)} von 32 KiB. Wird sie größer, lässt sie sich nicht mehr speichern. Sonderzeichen und Emojis zählen mehrfach.`}
            </p>
          ) : null}
          <FieldError id={`${ids.err}-description`} text={errors.description} />
        </div>

        <div data-field="deadline">
          <DeadlineField
            date={draft.deadlineDate}
            time={draft.deadlineTime}
            today={today}
            weekStart={settings.weekStart}
            error={errors.deadline}
            onChange={(deadlineDate, deadlineTime) => set({ deadlineDate, deadlineTime })}
          />
        </div>

        {!isSubtask ? (
          <div data-field="start">
            <StartField
              date={draft.startDate}
              today={today}
              weekStart={settings.weekStart}
              recurring={draft.recurrence !== null}
              error={startError}
              onChange={(startDate) => set({ startDate })}
            />
          </div>
        ) : null}

        <PriorityField value={draft.priority} onChange={(priority) => set({ priority })} />

        {!isSubtask ? (
          <div className="flex flex-wrap gap-3">
            <div className="min-w-40 flex-1">
              <label htmlFor={ids.project} className={labelClass}>
                Projekt
              </label>
              {/* W21: Ordner-Symbol des gewählten Projekts im Feld (die Liste selbst bleibt die des Browsers). */}
              <div className="relative mt-1">
                <span className="pointer-events-none absolute inset-y-0 left-3 inline-flex items-center" data-project-select-icon="">
                  {currentProject ? <FolderIcon color={colorVar(currentProject.color)} /> : <Icon name="inbox" size={16} className="text-muted" />}
                </span>
                <select
                  id={ids.project}
                  className={`${input} pl-9`}
                  value={draft.projectId ?? ''}
                  onChange={(e) => set({ projectId: e.target.value === '' ? null : e.target.value, sectionId: null })}
                >
                  <option value="">Eingang</option>
                  {projectOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.archived ? ' (archiviert)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {sections.length > 0 ? (
              <div className="min-w-40 flex-1">
                <label htmlFor={ids.section} className={labelClass}>
                  Abschnitt
                </label>
                <select
                  id={ids.section}
                  className={`${input} mt-1`}
                  value={draft.sectionId ?? ''}
                  onChange={(e) => set({ sectionId: e.target.value === '' ? null : e.target.value })}
                >
                  <option value="">Ohne Abschnitt</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        ) : null}

        <fieldset data-field="labels" aria-describedby={errors.labels ? `${ids.err}-labels` : undefined}>
          <legend className={labelClass}>Labels</legend>
          {index.activeLabels.length === 0 ? (
            <p className={`${hint} mt-1`}>Noch keine Labels. Du kannst sie unter „Labels“ anlegen.</p>
          ) : (
            <div className="mt-1 flex flex-wrap gap-2">
              {index.activeLabels.map((l) => {
                const on = draft.labelIds.includes(l.id);
                return (
                  <label
                    key={l.id}
                    className={`${chip} cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${on ? 'border-accent' : ''}`}
                  >
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={on}
                      onChange={() => set({ labelIds: on ? draft.labelIds.filter((x) => x !== l.id) : [...draft.labelIds, l.id] })}
                    />
                    <span className="inline-flex" style={{ color: colorVar(l.color) }}>
                      <Icon name="tag" size={14} />
                    </span>
                    {l.name}
                  </label>
                );
              })}
            </div>
          )}
          <FieldError id={`${ids.err}-labels`} text={errors.labels} />
        </fieldset>

        <div data-field="duration">
          <label htmlFor={ids.duration} className={labelClass}>
            Dauer (optional)
          </label>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input
              id={ids.duration}
              type="text"
              autoComplete="off"
              className={`${input} w-44`}
              value={draft.durationMin}
              placeholder={showSum && subtaskSum !== null ? `Summe: ${formatDuration(subtaskSum)}` : 'z. B. 90, 1,5 h, 1:30'}
              aria-invalid={errors.duration ? true : undefined}
              aria-describedby={
                [showSum ? `${ids.duration}-sum` : null, errors.duration ? `${ids.err}-duration` : null].filter((x) => x !== null).join(' ') || undefined
              }
              onChange={(e) => set({ durationMin: e.target.value })}
            />
            {[15, 30, 60, 90].map((m) => (
              <button key={m} type="button" className={chip} onClick={() => set({ durationMin: formatDuration(m) })}>
                {formatDuration(m)}
              </button>
            ))}
            {draft.durationMin !== '' ? (
              <button type="button" className={chip} onClick={() => set({ durationMin: '' })}>
                Keine
              </button>
            ) : null}
          </div>
          {showSum ? (
            <p id={`${ids.duration}-sum`} className={`${hint} mt-1`}>
              aus den Unteraufgaben, eigener Wert ersetzt die Summe
            </p>
          ) : null}
          <FieldError id={`${ids.err}-duration`} text={errors.duration} />
        </div>

        <details className="rounded-lg border border-line p-3" open={draft.recurrence !== null || errors.recurrence !== undefined}>
          <summary className="cursor-pointer text-sm font-medium">
            <Icon name="repeat" size={16} className="mr-1 inline" />
            Wiederholung: {describeRecurrence(draft.recurrence)}
          </summary>
          <div className="mt-3" data-field="recurrence">
            <RecurrenceField
              value={draft.recurrence}
              deadlineDate={draft.deadlineDate}
              error={errors.recurrence}
              onChange={(recurrence) => {
                // Wiederholung ohne Deadline geht nicht: dann Deadline auf heute vorschlagen.
                const deadlineDate = recurrence !== null && draft.deadlineDate === '' ? today : draft.deadlineDate;
                set({ recurrence, deadlineDate });
              }}
            />
          </div>
        </details>

        <details className="rounded-lg border border-line p-3" open={draft.reminders.length > 0 || errors.reminders !== undefined}>
          <summary className="cursor-pointer text-sm font-medium">
            <Icon name="bell" size={16} className="mr-1 inline" />
            Erinnerungen: {draft.reminders.length === 0 ? 'keine' : draft.reminders.length}
          </summary>
          <div className="mt-3" data-field="reminders">
            <RemindersField
              value={draft.reminders}
              hasDeadline={draft.deadlineDate !== ''}
              defaultAt={`${addDays(today, 1)}T${settings.defaultReminderTime}`}
              error={errors.reminders}
              onChange={(reminders) => set({ reminders })}
              onAdd={notifyActions.askOnce}
            />
            {draft.reminders.length > 0 ? <ReminderPermissionHint /> : null}
          </div>
        </details>

        {!isSubtask ? (
          <section aria-labelledby={`${ids.subtask}-h`} data-field="subtasks">
            <h3 id={`${ids.subtask}-h`} className={labelClass}>
              Unteraufgaben
            </h3>
            <SubtaskList subtasks={existingSubtasks} />
            {draft.newSubtasks.length > 0 ? (
              <ul className="mt-1 flex flex-col" aria-label="Neue Unteraufgaben">
                {draft.newSubtasks.map((t, i) => (
                  <li key={`${i}-${t}`} className="flex items-center gap-2 border-b border-line py-1 text-sm">
                    <span className="flex-1 break-words">{t}</span>
                    <span className={hint}>neu</span>
                    <button
                      type="button"
                      className={iconBtn}
                      aria-label={`Neue Unteraufgabe ${t} entfernen`}
                      onClick={() => set({ newSubtasks: draft.newSubtasks.filter((_, k) => k !== i) })}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-2 flex gap-2">
              <label htmlFor={ids.subtask} className="sr-only">
                Neue Unteraufgabe
              </label>
              <input
                id={ids.subtask}
                className={input}
                placeholder="Neue Unteraufgabe"
                value={subtaskText}
                onChange={(e) => setSubtaskText(e.target.value)}
                onKeyDown={onSubtaskKey}
              />
              <button type="button" className={btnSecondary} onClick={addSubtask} disabled={subtaskText.trim() === ''}>
                Hinzufügen
              </button>
            </div>
            <FieldError id={`${ids.err}-subtasks`} text={errors.subtasks} />
          </section>
        ) : null}
      </form>
    </Modal>
  );
}

/** Vorhandene Unteraufgaben im Editor: abhaken oder öffnen wirkt sofort. */
function SubtaskList({ subtasks }: { subtasks: readonly Task[] }) {
  const actions = useTaskActions();
  const editor = useEditorNav();
  if (subtasks.length === 0) return null;
  return (
    <ul className="mt-1 flex flex-col" aria-label="Vorhandene Unteraufgaben">
      {subtasks.map((s) => (
        <SubtaskItem
          key={s.id}
          task={s}
          onToggle={() => void (s.completedAt === null ? actions.complete(s) : actions.reopen(s))}
          onOpen={(id) => editor.openTask(id)}
        />
      ))}
    </ul>
  );
}

function SubtaskItem({ task, onToggle, onOpen }: { task: Task; onToggle: () => void; onOpen: (id: Id) => void }) {
  const done = task.completedAt !== null;
  return (
    <li className="flex items-center gap-2 border-b border-line py-1 text-sm">
      <input
        type="checkbox"
        className="size-4"
        checked={done}
        onChange={onToggle}
        aria-label={done ? `Wieder öffnen: ${task.title}` : `Erledigen: ${task.title}`}
      />
      <button type="button" className={`flex-1 break-words text-left ${done ? 'text-muted line-through' : ''}`} onClick={() => onOpen(task.id)}>
        {task.title}
      </button>
    </li>
  );
}
