/**
 * Aufgaben-Editor: breit als Seitenfenster rechts, schmal als Blatt von unten (UI-LEITFADEN).
 * Hängt an der Adresse (`?edit=…`), damit „Zurück“ ihn schließt.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { EMPTY_SNAPSHOT, effectiveDuration, resolveSettings, type Id, type Task } from '../../../core';
import { addDays } from '../../../core/time';
import { nowInstant, useClock, useToday } from '../../../app/data/context';
import { currentTexts, useLanguage, useT } from '../../../app/i18n';
import { useLocation } from '../../../app/router';
import { useWriter } from '../../../app/undo';
import { FolderIcon, Icon } from '../../../app/ui/Icon';
import { Modal } from '../../../app/ui/Modal';
import { btnDanger, btnPrimary, btnSecondary, chip, errorText, hint, iconBtn, input, label as labelClass } from '../../../app/ui/styles';
import { saveKeyHint } from '../../../app/shortcuts/commands';
import { useNotifyActions } from '../../notify/context';
import { ReminderPermissionHint } from '../../notify/PermissionUi';
import { formatMinuteRange } from '../../planner/format';
import { dialogRange, isValidBlockRange } from '../../planner/usePlannerActions';
import { formatRangeDate, formatCount, formatDuration } from '../../shared/format';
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
  const t = useT();
  const existing = target.mode === 'edit' ? index.tasks.get(target.id) : undefined;
  if (target.mode === 'edit' && !existing) {
    return (
      <Modal title={t.editor.task} onClose={editor.close} variant="panel">
        <p className="text-muted">{t.editor.taskGone}</p>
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
  const t = useT();
  const lang = useLanguage();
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
    if (tried) setErrors(validateDraft(next, existing, lang));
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
    const found = validateDraft(pending, existing, lang);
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
        records.push({ type: 'timeBlock', id: newId(), createdAt: now, updatedAt: now, deleted: false, taskId: created.id, ...range, doneAt: null });
        undoMessage = currentTexts().planner.scheduled;
      }
    }
    // Vorbelegte Standard-Erinnerung (W17): Erlaubnis spätestens beim Anlegen, noch im Klick.
    if (auto.id !== null && pending.reminders.some((r) => r.id === auto.id)) notifyActions.askOnce();
    saving.current = true;
    const ok = await writer.write(records, undoMessage);
    saving.current = false;
    if (!ok) return;
    if (!existing && undoMessage === undefined) writer.notify(isSubtask ? currentTexts().editor.subtaskCreated : currentTexts().editor.created);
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
  const startError = errors.start ?? (startBlocked ? t.editor.startAfterDeadline : undefined);
  const title = existing
    ? isSubtask
      ? t.editor.editSubtask
      : t.editor.editTask
    : isSubtask
      ? t.editor.newSubtask
      : t.editor.newTask;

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
              {t.common.delete}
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
              {t.task.duplicate}
            </button>
          ) : null}
          <button type="button" className={btnSecondary} onClick={editor.close}>
            {t.common.cancel}
          </button>
          <button type="submit" form={formId} className={btnPrimary} disabled={startBlocked} title={saveKeyHint()}>
            {existing ? t.common.save : t.common.create}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-5">
        {errorCount > 0 ? (
          <p role="alert" className={errorText}>
            {t.editor.checkFields}
          </p>
        ) : null}

        {isSubtask ? (
          <p className="text-sm text-muted">
            {t.editor.subtaskOf(parent?.title ?? t.editor.unknown)}
          </p>
        ) : null}

        {block ? (
          <div data-field="block" className="-mb-2 flex items-center gap-2 rounded-lg border border-line bg-bg py-0.5 pl-3 text-sm">
            <Icon name="clock" size={16} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              {t.editor.timeBlock(formatRangeDate(block.date, today, lang), formatMinuteRange(block.startMin, block.endMin))}
            </span>
            <button type="button" className={iconBtn} aria-label={t.editor.removeTimeBlock} onClick={() => setBlock(null)}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ) : null}

        <div data-field="title">
          <label htmlFor={ids.title} className={labelClass}>
            {t.editor.title}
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
            {t.editor.description}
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
            {t.editor.characters(formatCount(descriptionLength, lang), formatCount(LIMITS.description, lang))}
            {descriptionOver ? t.editor.tooLong : ''}
          </p>
          {sizeWarning && !errors.description ? (
            <p role="status" className={`mt-1 text-sm ${sizeOver ? 'text-danger' : 'text-text'}`}>
              <Icon name="alert" size={16} className="mr-1 inline" />
              {sizeOver
                ? t.editor.sizeOver(formatKib(recordBytes, lang))
                : t.editor.sizeWarning(formatKib(recordBytes, lang))}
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
                {t.editor.project}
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
                  <option value="">{t.nav.inbox}</option>
                  {projectOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.archived ? t.editor.archivedSuffix : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {sections.length > 0 ? (
              <div className="min-w-40 flex-1">
                <label htmlFor={ids.section} className={labelClass}>
                  {t.editor.section}
                </label>
                <select
                  id={ids.section}
                  className={`${input} mt-1`}
                  value={draft.sectionId ?? ''}
                  onChange={(e) => set({ sectionId: e.target.value === '' ? null : e.target.value })}
                >
                  <option value="">{t.editor.noSection}</option>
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
          <legend className={labelClass}>{t.editor.labels}</legend>
          {index.activeLabels.length === 0 ? (
            <p className={`${hint} mt-1`}>{t.editor.noLabelsYet}</p>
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
            {t.editor.durationOptional}
          </label>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input
              id={ids.duration}
              type="text"
              autoComplete="off"
              className={`${input} w-44`}
              value={draft.durationMin}
              placeholder={showSum && subtaskSum !== null ? t.editor.durationSum(formatDuration(subtaskSum)) : t.editor.durationPlaceholder}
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
                {t.common.none}
              </button>
            ) : null}
          </div>
          {showSum ? (
            <p id={`${ids.duration}-sum`} className={`${hint} mt-1`}>
              {t.editor.durationFromSubtasks}
            </p>
          ) : null}
          <FieldError id={`${ids.err}-duration`} text={errors.duration} />
        </div>

        <details className="rounded-lg border border-line p-3" open={draft.recurrence !== null || errors.recurrence !== undefined}>
          <summary className="cursor-pointer text-sm font-medium">
            <Icon name="repeat" size={16} className="mr-1 inline" />
            {t.editor.repeatSummary(describeRecurrence(draft.recurrence, lang))}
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
            {t.editor.remindersSummary(draft.reminders.length)}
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
              {t.editor.subtasks}
            </h3>
            <SubtaskList subtasks={existingSubtasks} />
            {draft.newSubtasks.length > 0 ? (
              <ul className="mt-1 flex flex-col" aria-label={t.editor.newSubtasks}>
                {draft.newSubtasks.map((sub, i) => (
                  <li key={`${i}-${sub}`} className="flex items-center gap-2 border-b border-line py-1 text-sm">
                    <span className="flex-1 break-words">{sub}</span>
                    <span className={hint}>{t.editor.newBadge}</span>
                    <button
                      type="button"
                      className={iconBtn}
                      aria-label={t.editor.removeNewSubtask(sub)}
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
                {t.editor.newSubtask}
              </label>
              <input
                id={ids.subtask}
                className={input}
                placeholder={t.editor.newSubtask}
                value={subtaskText}
                onChange={(e) => setSubtaskText(e.target.value)}
                onKeyDown={onSubtaskKey}
              />
              <button type="button" className={btnSecondary} onClick={addSubtask} disabled={subtaskText.trim() === ''}>
                {t.editor.add}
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
  const t = useT();
  if (subtasks.length === 0) return null;
  return (
    <ul className="mt-1 flex flex-col" aria-label={t.editor.existingSubtasks}>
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
  const t = useT();
  return (
    <li className="flex items-center gap-2 border-b border-line py-1 text-sm">
      <input
        type="checkbox"
        className="size-4"
        checked={done}
        onChange={onToggle}
        aria-label={done ? t.task.reopen(task.title) : t.task.complete(task.title)}
      />
      <button type="button" className={`flex-1 break-words text-left ${done ? 'text-muted line-through' : ''}`} onClick={() => onOpen(task.id)}>
        {task.title}
      </button>
    </li>
  );
}
