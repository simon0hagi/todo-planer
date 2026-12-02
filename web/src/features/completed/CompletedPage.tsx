/**
 * Erledigt-Ansicht (O17, UI-LEITFADEN „Vorgaben für AP19“): erledigte Aufgaben und der Verlauf
 * wiederkehrender Aufgaben, die neuesten zuerst, gruppiert, mit Projektwahl und seitenweisem
 * Nachladen. Der Haken öffnet eine Aufgabe wieder (samt erledigter Elternaufgabe, mit Rückgängig).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { completedView, type CompletedEntry, type Completion, type Id, type LocalDate, type Task } from '../../core';
import { resolveSettings } from '../../core/settings';
import { useClock, useToday } from '../../app/data/context';
import { FolderIcon, Icon } from '../../app/ui/Icon';
import { btnSecondary } from '../../app/ui/styles';
import { useLanguage, useT, type Language } from '../../app/i18n';
import { formatAbsoluteDate, formatInstant, formatTimeOfInstant } from '../shared/format';
import { PageHeader } from '../shared/PageHeader';
import { useEditorNav } from '../tasks/editorNav';
import { colorVar, useTaskIndex, type TaskIndex } from '../tasks/taskIndex';
import { ExcerptLines } from '../tasks/TaskRow';
import { useTaskActions } from '../tasks/useTaskActions';
import {
  ALL_PROJECTS,
  PAGE_SIZE,
  getSessionProjectFilter,
  groupEntries,
  groupTitle,
  projectOptions,
  setSessionProjectFilter,
} from './logic';

/** Abstand zum Listenende, ab dem die nächste Seite geladen wird. */
const PRELOAD_MARGIN = '0px 0px 600px 0px';

export function CompletedPage() {
  const index = useTaskIndex();
  const clock = useClock();
  const today = useToday();
  const selectId = useId();
  const t = useT();
  const [choice, setChoice] = useState<Id>(getSessionProjectFilter);
  const [pages, setPages] = useState(1);

  const options = useMemo(() => projectOptions(index.projects.values(), t), [index, t]);
  // Gibt es das gewählte Projekt nicht mehr (gelöscht), gilt „Alle Projekte“.
  const effective = options.some((o) => o.value === choice) ? choice : ALL_PROJECTS;
  const weekStart = resolveSettings(index.snapshot.settings).weekStart;
  const entries = useMemo(
    () => completedView(index.snapshot, today, clock.zone, weekStart, effective === ALL_PROJECTS ? null : effective),
    [index, today, clock.zone, weekStart, effective],
  );
  const completions = useMemo(() => {
    const map = new Map<Id, Completion>();
    for (const c of index.snapshot.completions) if (!c.deleted && !map.has(c.id)) map.set(c.id, c);
    return map;
  }, [index]);

  const shown = entries.slice(0, pages * PAGE_SIZE);
  const hasMore = entries.length > shown.length;
  const loadMore = () => setPages((p) => p + 1);

  // Nachladen kurz vor dem Ende: Ein unsichtbarer Wächter am Listenende meldet, wenn er in die
  // Nähe des sichtbaren Bereichs kommt. Ohne IntersectionObserver bleibt „Mehr laden“.
  const sentinel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!hasMore || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((r) => r.isIntersecting)) setPages((p) => p + 1);
      },
      { rootMargin: PRELOAD_MARGIN },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, shown.length]);

  const choose = (value: Id) => {
    setChoice(value);
    setSessionProjectFilter(value);
    setPages(1);
  };

  return (
    <>
      <PageHeader title={t.nav.completed}>
        <div className="flex items-center gap-2">
          <label htmlFor={selectId} className="text-sm text-muted">
            {t.task.project}
          </label>
          <select
            id={selectId}
            className="min-h-10 max-w-56 rounded-lg border border-field bg-surface px-2 text-sm"
            value={effective}
            onChange={(e) => choose(e.target.value)}
          >
            {options.map((o) => (
              <option key={o.value === ALL_PROJECTS ? '-all' : o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </PageHeader>
      <p className="sr-only" role="status">
        {t.completed.entries(entries.length)}
      </p>
      {entries.length === 0 ? (
        <p className="py-10 text-center text-muted">{effective === ALL_PROJECTS ? t.completed.nothingYet : t.completed.nothingInProject}</p>
      ) : null}
      {groupEntries(shown).map(({ group, entries: list }) => {
        const headingId = `${selectId}-${group}`;
        return (
          <section key={group} aria-labelledby={headingId}>
            <h2 id={headingId} className="mb-1 mt-6 border-b border-line pb-1 text-sm font-semibold text-muted first:mt-0">
              {groupTitle(group, t)}
            </h2>
            <ul aria-label={t.completed.listLabel(groupTitle(group, t))}>
              {list.map((entry) => (
                <li key={`${entry.kind}:${entry.id}`} className="border-b border-line last:border-b-0">
                  <CompletedRow entry={entry} index={index} today={today} zone={clock.zone} completion={completions.get(entry.id)} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {hasMore ? (
        <div className="mt-4 flex justify-center">
          <div ref={sentinel} aria-hidden="true" />
          <button type="button" className={btnSecondary} onClick={loadMore}>
            {t.completed.loadMore}
            <span className="sr-only">{t.completed.shownOf(shown.length, entries.length)}</span>
          </button>
        </div>
      ) : null}
    </>
  );
}

function timeText(entry: CompletedEntry, today: LocalDate, zone: string, lang: Language): string {
  return entry.group === 'today' || entry.group === 'yesterday' ? formatTimeOfInstant(entry.at, zone) : formatInstant(entry.at, today, zone, lang);
}

function CompletedRow({
  entry,
  index,
  today,
  zone,
  completion,
}: {
  entry: CompletedEntry;
  index: TaskIndex;
  today: LocalDate;
  zone: string;
  completion: Completion | undefined;
}) {
  const actions = useTaskActions();
  const editor = useEditorNav();
  const t = useT();
  const lang = useLanguage();
  const task: Task | undefined = index.tasks.get(entry.taskId);
  if (!task) return null;

  const isHistory = entry.kind === 'completion';
  const prioColor = `var(--prio-${task.priority})`;
  const project = task.projectId !== null ? index.projects.get(task.projectId) : undefined;
  const parent = task.parentId !== null ? index.tasks.get(task.parentId) : undefined;
  const time = timeText(entry, today, zone, lang);
  // Für den Bildschirmleser immer mit Tag („Heute 14:30“), sichtbar steht der Tag in der Überschrift.
  const spokenTime = formatInstant(entry.at, today, zone, lang);
  const dueWas = isHistory && completion?.deadlineDate ? completion.deadlineDate : null;

  return (
    <div data-task-id={task.id} data-task-readonly={isHistory ? '' : undefined} className="flex items-start gap-1 py-1">
      {isHistory ? (
        <span className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center text-muted" aria-hidden="true">
          <Icon name="repeat" size={18} />
        </span>
      ) : (
        <button
          type="button"
          className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full"
          aria-label={t.task.reopen(task.title)}
          onClick={() => void actions.reopen(task)}
        >
          <span
            className="inline-flex size-5 items-center justify-center rounded-full border-2"
            style={{ borderColor: prioColor, backgroundColor: prioColor, color: 'var(--surface)' }}
          >
            <Icon name="check" size={12} />
          </span>
        </button>
      )}
      <div className={`min-w-0 flex-1 py-2 ${isHistory ? '' : 'opacity-60'}`}>
        <button type="button" data-task-open className="block w-full text-left" onClick={() => editor.openTask(task.id)}>
          <span className={`block break-words text-base ${isHistory ? '' : 'line-through'}`}>{task.title}</span>
          <ExcerptLines description={task.description} place="list" />
          <span className="sr-only">{isHistory ? t.completed.srRecurring(spokenTime) : t.completed.srCompleted(spokenTime)}</span>
        </button>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted">
          {dueWas ? <span>{t.completed.dueWas(formatAbsoluteDate(dueWas, today, lang))}</span> : null}
          <span className="inline-flex items-center gap-1">
            {project ? (
              <>
                <FolderIcon color={colorVar(project.color)} size={14} />
                <span className="sr-only">{t.task.project}</span>
                {project.name}
              </>
            ) : (
              <>
                <Icon name="inbox" size={14} />
                {t.nav.inbox}
              </>
            )}
          </span>
          {parent ? <span className="break-words">{t.completed.inParent(parent.title)}</span> : null}
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            <Icon name="check" size={14} />
            {time}
          </span>
        </div>
      </div>
    </div>
  );
}
