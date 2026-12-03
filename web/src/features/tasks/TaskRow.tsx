/**
 * Aufgabenzeile (UI-LEITFADEN „Maße und Schrift“): Erledigt-Kreis in Prioritätsfarbe, Titel,
 * darunter Nebenangaben (Deadline, Zeitblock, Projekt, Labels, Wiederholung, Unteraufgaben).
 */
import { useState, type HTMLAttributes } from 'react';
import { isStarted, localDate, type Task } from '../../core';
import { useClock, useToday } from '../../app/data/context';
import { useLanguage, useT } from '../../app/i18n';
import { FolderIcon, Icon } from '../../app/ui/Icon';
import { Menu, type MenuItem } from '../../app/ui/Menu';
import { formatDeadline, formatDuration, formatInstant, formatLongDate, formatRelativeDate } from '../shared/format';
import { ScheduleDialog } from '../planner/ScheduleDialog';
import { descriptionExcerpt, type ExcerptPlace } from './excerpt';
import { colorVar, effectiveDurationOf, type TaskIndex } from './taskIndex';

export interface TaskRowProps {
  task: Task;
  index: TaskIndex;
  showProject?: boolean;
  /** Nur lesbar: Erledigt-Kreis wird zur reinen Statusanzeige, kein „Einplanen …“. */
  readOnly?: boolean;
  onToggleDone: (task: Task) => void;
  onOpen: (task: Task) => void;
  menuItems: MenuItem[];
  handle?: (HTMLAttributes<HTMLElement> & Record<string, unknown>) | null;
  collapse?: { collapsed: boolean; toggle: () => void } | null;
}

export function TaskRow({ task, index, showProject = true, readOnly = false, onToggleDone, onOpen, menuItems, handle, collapse }: TaskRowProps) {
  const today = useToday();
  const clock = useClock();
  const t = useT();
  const lang = useLanguage();
  const done = task.completedAt !== null;
  const overdue = !done && task.deadlineDate !== null && task.deadlineDate < today;
  const prioColor = `var(--prio-${task.priority})`;
  // „Sichtbar ab“ (W5): vor dem Start blass wie Erledigtes, ohne Durchstreichen, mit „ab …“.
  const notStarted = !done && !isStarted(task, index.tasks, today);
  const shownStart = notStarted ? startShown(task, index, today) : null;

  const subtasks = task.parentId === null ? (index.subtasks.get(task.id) ?? []) : [];
  const subDone = subtasks.filter((s) => s.completedAt !== null).length;
  // Nächster Zeitblock ab heute (auch ein heute schon vergangener).
  const nextBlock = (index.blocks.get(task.id) ?? []).find((b) => localDate(b.startAt, clock.zone) >= today);
  const project = task.projectId !== null ? index.projects.get(task.projectId) : undefined;
  const section = task.sectionId !== null ? index.sections.get(task.sectionId) : undefined;
  const labels = task.labelIds.map((id) => index.labels.get(id)).filter((l) => l !== undefined);
  // W16: wirksame Dauer (eigene oder Summe der offenen Unteraufgaben), ohne besonderes Zeichen.
  const duration = effectiveDurationOf(index, task);
  // „Einplanen …“ (Planer, ohne Ziehen) für offene Aufgaben, vor den Lösch-Einträgen.
  const [scheduling, setScheduling] = useState(false);
  const items: MenuItem[] = [...menuItems];
  if (!done && !readOnly) {
    const at = items.findIndex((i) => i.danger);
    items.splice(at < 0 ? items.length : at, 0, { label: t.task.schedule, icon: 'clock', onSelect: () => setScheduling(true) });
  }

  return (
    <div
      data-task-id={task.id}
      data-task-readonly={readOnly ? '' : undefined}
      data-task-not-started={notStarted ? '' : undefined}
      className={`group flex items-start gap-1 py-1 ${done || notStarted ? 'opacity-60' : ''}`}
    >
      {handle ? (
        <button
          type="button"
          {...handle}
          className="mt-0.5 inline-flex h-10 w-8 shrink-0 cursor-grab items-center justify-center rounded-lg text-muted hover:bg-bg active:cursor-grabbing sm:w-10"
          aria-label={t.task.moveHandle(task.title)}
        >
          <Icon name="grip" size={18} />
        </button>
      ) : null}
      {collapse ? (
        <button
          type="button"
          className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-bg"
          aria-expanded={!collapse.collapsed}
          aria-label={collapse.collapsed ? t.task.showSubtasks(task.title) : t.task.hideSubtasks(task.title)}
          onClick={collapse.toggle}
        >
          <Icon name={collapse.collapsed ? 'chevronRight' : 'chevronDown'} size={18} />
        </button>
      ) : null}
      {readOnly ? (
        <span
          role="img"
          aria-label={done ? t.task.doneReadOnly : t.task.openReadOnly}
          className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center"
        >
          <span
            className="inline-flex size-5 items-center justify-center rounded-full border-2"
            style={{ borderColor: prioColor, backgroundColor: done ? prioColor : 'transparent', color: 'var(--surface)' }}
          >
            {done ? <Icon name="check" size={12} /> : null}
          </span>
        </span>
      ) : (
        <button
          type="button"
          className="group/check mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full"
          aria-label={done ? t.task.reopen(task.title) : t.task.complete(task.title)}
          onClick={() => onToggleDone(task)}
        >
          <span
            className="inline-flex size-5 items-center justify-center rounded-full border-2"
            style={{
              borderColor: prioColor,
              backgroundColor: done ? prioColor : `color-mix(in srgb, ${prioColor} 14%, transparent)`,
              color: done ? 'var(--surface)' : prioColor,
            }}
          >
            <Icon name="check" size={12} className={done ? '' : 'opacity-0 group-hover/check:opacity-100'} />
          </span>
        </button>
      )}
      <div className="min-w-0 flex-1 py-2">
        <button type="button" data-task-open className="block w-full text-left" onClick={() => onOpen(task)}>
          <span className={`block break-words text-base ${done ? 'line-through' : ''}`}>{task.title}</span>
          <ExcerptLines description={task.description} place="list" />
          <span className="sr-only">
            {t.task.srPriority(task.priority)}
            {done ? t.task.srCompleted : ''}
          </span>
        </button>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted">
          {shownStart !== null ? <StartHint date={shownStart} today={today} /> : null}
          {task.deadlineDate !== null ? (
            <span className={`inline-flex items-center gap-1 ${overdue ? 'text-danger' : ''}`}>
              <Icon name={overdue ? 'alert' : 'calendar'} size={14} />
              <span className="sr-only">{overdue ? t.task.overdueDeadline : t.task.deadline}</span>
              {formatDeadline(task.deadlineDate, task.deadlineTime, today, lang)}
            </span>
          ) : null}
          {nextBlock ? (
            <span className="inline-flex items-center gap-1">
              <Icon name="clock" size={14} />
              <span className="sr-only">{t.task.timeBlock}</span>
              {formatInstant(nextBlock.startAt, today, clock.zone, lang)}
            </span>
          ) : null}
          {duration !== null ? (
            <span>
              <span className="sr-only">{t.task.durationSr}</span>
              {formatDuration(duration)}
            </span>
          ) : null}
          {task.recurrence !== null ? (
            <span className="inline-flex items-center">
              <Icon name="repeat" size={14} />
              <span className="sr-only">{t.task.repeats}</span>
            </span>
          ) : null}
          {subtasks.length > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Icon name="subtasks" size={14} />
              <span className="sr-only">{t.task.subtasksDone}</span>
              {subDone}/{subtasks.length}
            </span>
          ) : null}
          {labels.map((l) => (
            <span key={l.id} className="inline-flex items-center gap-1">
              <span className="inline-flex" style={{ color: colorVar(l.color) }}>
                <Icon name="tag" size={14} />
              </span>
              <span className="sr-only">{t.task.label}</span>
              {l.name}
            </span>
          ))}
          {showProject && project ? (
            <span className="inline-flex items-center gap-1">
              <FolderIcon color={colorVar(project.color)} size={14} />
              <span className="sr-only">{t.task.project}</span>
              {project.name}
              {section ? ` / ${section.name}` : ''}
            </span>
          ) : null}
        </div>
      </div>
      <div className="mt-0.5">
        <Menu label={t.task.actionsFor(task.title)} items={items} />
      </div>
      {scheduling ? <ScheduleDialog taskId={task.id} onClose={() => setScheduling(false)} /> : null}
    </div>
  );
}

/**
 * Beschreibungsauszug (W13) klein und gedämpft unter dem Titel. Mit Aufzählung jede Zeile einzeln
 * abgeschnitten; ohne Aufzählung eine Textzeile (Liste) bzw. bis zu zwei (Board).
 */
export function ExcerptLines({ description, place }: { description: string; place: ExcerptPlace }) {
  const excerpt = descriptionExcerpt(description, place);
  if (excerpt === null) return null;
  const plain = place === 'board' ? 'line-clamp-2 break-words' : 'truncate';
  return (
    <span className="mt-0.5 block text-sm text-muted" data-task-excerpt="">
      {excerpt.lines.map((line, i) => (
        <span key={i} className={`block ${excerpt.list ? 'truncate' : plain}`}>
          {i === 0 ? <span className="sr-only">, </span> : null}
          {line}
        </span>
      ))}
    </span>
  );
}

/**
 * Tag, ab dem die Aufgabe sichtbar wird: der eigene Start oder, bei einer Unteraufgabe, der spätere
 * von eigenem Start und Start der Elternaufgabe (LOGIC.md 16).
 */
function startShown(task: Task, index: TaskIndex, today: string): string | null {
  const own = task.startDate ?? null;
  const parent = task.parentId !== null ? index.tasks.get(task.parentId) : undefined;
  const fromParent = parent?.startDate ?? null;
  const candidates = [own, fromParent].filter((d): d is string => d !== null && d > today);
  return candidates.length === 0 ? null : candidates.sort().at(-1) ?? null;
}

/** „ab Montag“; Bildschirmleser: „Sichtbar ab Montag, 30. November“. */
export function StartHint({ date, today, prefix = '' }: { date: string; today: string; prefix?: string }) {
  const t = useT();
  const lang = useLanguage();
  return (
    <span className="inline-flex items-center gap-1" data-start-hint>
      <span aria-hidden="true">{t.task.startShort(formatRelativeDate(date, today, lang))}</span>
      <span className="sr-only">
        {prefix}
        {t.task.visibleFrom(formatLongDate(date, today, lang))}
      </span>
    </span>
  );
}
