/**
 * Board-Ansicht eines Projekts (O5, AP14): Spalten = „Ohne Abschnitt“ + Abschnitte, Karten =
 * offene Aufgaben ohne Elternaufgabe. Ziehen (Maus direkt, Touch nach langem Drücken) ändert
 * Abschnitt und Reihenfolge; ohne Ziehen über das Kartenmenü („Nach oben/unten“,
 * „Verschieben nach …“). Jede Verschiebung mit Rückgängig; die Leiste wird als Statusmeldung
 * vorgelesen. Archivierte Projekte: nur lesend (Antippen öffnet den Editor).
 * Seit W23 (AP30) sind die Spalten Kacheln wie bei Google Keep: breit in mehreren Spalten verteilt,
 * schmal untereinander; kein waagerechtes Scrollen mehr.
 */
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { isStarted, type Id, type Project, type Section, type Task } from '../../core';
import { useToday } from '../../app/data/context';
import { useWriter } from '../../app/undo';
import { Icon } from '../../app/ui/Icon';
import { Menu, type MenuItem } from '../../app/ui/Menu';
import { Modal } from '../../app/ui/Modal';
import { useLanguage, useT } from '../../app/i18n';
import { btnGhost, btnSecondary } from '../../app/ui/styles';
import { formatDeadline } from '../shared/format';
import { useEditorNav } from '../tasks/editorNav';
import { ExcerptLines, StartHint } from '../tasks/TaskRow';
import { colorVar, type TaskIndex } from '../tasks/taskIndex';
import { useDuplicateAndOpen, useTaskActions } from '../tasks/useTaskActions';
import { buildBoard, isNoOp, moveCardChanges, moveMessage, stepTarget, type BoardColumn, type CardTarget } from './logic';
import { useBoardDrag, type BoardDragView } from './useBoardDrag';
import { useTileLayout } from './useTileLayout';

interface ProjectBoardProps {
  project: Project;
  index: TaskIndex;
  /** Abschnitt anlegen / umbenennen / verschieben / löschen – aus der Projektansicht. */
  onNewSection: () => void;
  onRenameSection: (section: Section) => void;
  onMoveSection: (sections: readonly Section[], id: Id, direction: -1 | 1) => void;
  onDeleteSection: (id: Id) => void;
}

export function ProjectBoard({ project, index, onNewSection, onRenameSection, onMoveSection, onDeleteSection }: ProjectBoardProps) {
  const writer = useWriter();
  const editor = useEditorNav();
  const t = useT();
  const readOnly = project.archived;
  const boardRef = useRef<HTMLDivElement>(null);
  const [moveDialog, setMoveDialog] = useState<Task | null>(null);
  // W11: aufgeklappte Karten bleiben offen, bis man sie zuklappt oder die Seite verlässt.
  const [expanded, setExpanded] = useState<ReadonlySet<Id>>(new Set());
  const toggleExpanded = (id: Id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Für Ziehen und „Verschieben nach …“: alle Spalten, auch ein leeres „Ohne Abschnitt“.
  const allColumns = useMemo(
    () => buildBoard(index.snapshot, index, project.id, { showEmptyUnsectioned: true, unsectionedName: t.editor.noSection }),
    [index, project.id, t],
  );

  const move = (taskId: Id, target: CardTarget) => {
    if (readOnly || isNoOp(allColumns, taskId, target)) return;
    const changes = moveCardChanges(index.snapshot, allColumns, taskId, target);
    if (changes.length > 0) void writer.write(changes, moveMessage(allColumns, taskId, target, t));
  };

  const { view: drag, onCardPointerDown } = useBoardDrag({ boardRef, enabled: !readOnly, onDrop: move });
  const columns = useMemo(
    () => buildBoard(index.snapshot, index, project.id, { showEmptyUnsectioned: drag !== null, unsectionedName: t.editor.noSection }),
    [index, project.id, drag, t],
  );
  const sections = allColumns.map((c) => c.section).filter((s): s is Section => s !== null);

  // W23: Abschnitte als Kacheln, senkrecht scrollend; „Abschnitt hinzufügen“ ist die letzte Kachel.
  const tileKeys = [...columns.map((c) => tileKey(c.sectionId)), ...(readOnly ? [] : [ADD_TILE])];
  const tiles = useTileLayout(boardRef, tileKeys, drag !== null);

  return (
    <>
      <div
        ref={boardRef}
        role="region"
        aria-label={t.board.region(project.name)}
        data-board-columns={tiles.columns}
        className={tiles.columns > 1 ? 'pb-6' : 'flex flex-col gap-3 pb-6'}
        style={tiles.containerStyle}
      >
        {columns.map((column) => (
          <Column
            key={column.sectionId ?? '-'}
            tileStyle={tiles.tileStyle(tileKey(column.sectionId))}
            column={column}
            index={index}
            projectId={project.id}
            readOnly={readOnly}
            drag={drag}
            canMoveLeft={column.section !== null && sections.indexOf(column.section) > 0}
            canMoveRight={column.section !== null && sections.indexOf(column.section) < sections.length - 1}
            onCardPointerDown={onCardPointerDown}
            onAddTask={() => editor.openNew({ projectId: project.id, sectionId: column.sectionId })}
            onOpen={(task) => editor.openTask(task.id)}
            onStep={(task, delta) => {
              const target = stepTarget(allColumns, task.id, delta);
              if (target) move(task.id, target);
            }}
            onMoveTo={(task) => setMoveDialog(task)}
            expanded={expanded}
            onToggleExpanded={toggleExpanded}
            onRenameSection={onRenameSection}
            onMoveSection={(s, d) => onMoveSection(sections, s.id, d)}
            onDeleteSection={(s) => onDeleteSection(s.id)}
          />
        ))}
        {readOnly ? null : (
          <div data-board-tile={ADD_TILE} style={tiles.tileStyle(ADD_TILE)}>
            <button type="button" className={`${btnGhost} w-full justify-start text-muted`} onClick={onNewSection}>
              <Icon name="plus" size={18} />
              {t.projects.addSection}
            </button>
          </div>
        )}
      </div>
      {drag ? <FloatingCard drag={drag} /> : null}
      {moveDialog ? (
        <MoveToDialog
          task={moveDialog}
          columns={allColumns}
          onMove={(sectionId) => move(moveDialog.id, { sectionId, index: 'end' })}
          onClose={() => setMoveDialog(null)}
        />
      ) : null}
    </>
  );
}

/** Schlüssel der Kacheln für das Layout: Abschnitts-id, „Ohne Abschnitt“ bzw. „Abschnitt hinzufügen“. */
const ADD_TILE = '+';
function tileKey(sectionId: Id | null): string {
  return sectionId ?? '-';
}

interface ColumnProps {
  tileStyle: CSSProperties | undefined;
  column: BoardColumn;
  index: TaskIndex;
  projectId: Id;
  readOnly: boolean;
  drag: BoardDragView | null;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onCardPointerDown: (e: ReactPointerEvent<HTMLElement>, taskId: Id, title: string) => void;
  onAddTask: () => void;
  onOpen: (t: Task) => void;
  onStep: (t: Task, delta: -1 | 1) => void;
  onMoveTo: (t: Task) => void;
  expanded: ReadonlySet<Id>;
  onToggleExpanded: (id: Id) => void;
  onRenameSection: (s: Section) => void;
  onMoveSection: (s: Section, direction: -1 | 1) => void;
  onDeleteSection: (s: Section) => void;
}

function Column(props: ColumnProps) {
  const { column, index, readOnly, drag } = props;
  const t = useT();
  const headingId = `board-col-${column.sectionId ?? 'none'}`;
  const section = column.section;
  const isTarget = drag?.target?.sectionId === column.sectionId;
  const targetIndex = isTarget ? drag?.target?.index : undefined;

  const sectionMenu: MenuItem[] | null =
    section === null || readOnly
      ? null
      : [
          { label: t.page.addTask, icon: 'plus', onSelect: props.onAddTask },
          { label: t.common.rename, onSelect: () => props.onRenameSection(section) },
          { label: t.board.moveForward, disabled: !props.canMoveLeft, onSelect: () => props.onMoveSection(section, -1) },
          { label: t.board.moveBack, disabled: !props.canMoveRight, onSelect: () => props.onMoveSection(section, 1) },
          { label: t.projects.deleteSection, icon: 'trash', danger: true, onSelect: () => props.onDeleteSection(section) },
        ];

  // Einfügemarke vor der n-ten Karte (gezählt ohne die gezogene) bzw. am Ende.
  const items: ReactNode[] = [];
  let n = 0;
  const marker = <li key="drop-marker" aria-hidden="true" data-testid="drop-marker" className="h-1 rounded-full bg-accent" />;
  for (const task of column.tasks) {
    const isDragged = drag?.taskId === task.id;
    if (!isDragged && targetIndex === n) items.push(marker);
    items.push(
      <Card
        key={task.id}
        task={task}
        index={index}
        column={column}
        readOnly={readOnly}
        dragged={isDragged}
        onPointerDown={props.onCardPointerDown}
        onOpen={props.onOpen}
        onStep={props.onStep}
        onMoveTo={props.onMoveTo}
        expanded={props.expanded.has(task.id)}
        onToggleExpanded={props.onToggleExpanded}
      />,
    );
    if (!isDragged) n++;
  }
  if (targetIndex !== undefined && targetIndex !== 'end' && targetIndex >= n) items.push(marker);

  return (
    <section
      aria-labelledby={headingId}
      data-board-column={column.sectionId ?? ''}
      data-board-tile={tileKey(column.sectionId)}
      className={`flex flex-col rounded-lg border bg-surface ${isTarget ? 'border-accent' : 'border-line'}`}
      style={props.tileStyle}
    >
      <div className="flex items-center gap-1 border-b border-line py-1 pl-3 pr-1">
        <h2 id={headingId} className="min-w-0 flex-1 truncate font-semibold">
          {column.name}
        </h2>
        <span className="px-1 text-sm text-muted">
          {column.tasks.length}
          <span className="sr-only">{t.common.tasksSuffix(column.tasks.length)}</span>
        </span>
        {sectionMenu ? <Menu label={t.projects.sectionActions(column.name)} items={sectionMenu} /> : <span className="size-10" aria-hidden="true" />}
      </div>
      <ul aria-label={t.projects.tasksIn(column.name)} className="flex min-h-16 flex-col gap-2 p-2">
        {items}
        {column.tasks.length === 0 && targetIndex === undefined ? (
          <li className="py-4 text-center text-sm text-muted">{t.board.noTasks}</li>
        ) : null}
      </ul>
      {readOnly ? null : (
        <button type="button" className={`${btnGhost} mx-2 mb-2 justify-start text-muted`} onClick={props.onAddTask}>
          <Icon name="plus" size={18} />
          {t.page.addTask}
          <span className="sr-only">{t.board.inSection(column.name)}</span>
        </button>
      )}
    </section>
  );
}

interface CardProps {
  task: Task;
  index: TaskIndex;
  column: BoardColumn;
  readOnly: boolean;
  dragged: boolean;
  onPointerDown: (e: ReactPointerEvent<HTMLElement>, taskId: Id, title: string) => void;
  onOpen: (t: Task) => void;
  onStep: (t: Task, delta: -1 | 1) => void;
  onMoveTo: (t: Task) => void;
  expanded: boolean;
  onToggleExpanded: (id: Id) => void;
}

function Card({ task, index, column, readOnly, dragged, onPointerDown, onOpen, onStep, onMoveTo, expanded, onToggleExpanded }: CardProps) {
  const actions = useTaskActions();
  const duplicate = useDuplicateAndOpen();
  const today = useToday();
  const t = useT();
  const lang = useLanguage();
  const prioColor = `var(--prio-${task.priority})`;
  const overdue = task.deadlineDate !== null && task.deadlineDate < today;
  const subtasks = [...(index.subtasks.get(task.id) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : 1));
  const subDone = subtasks.filter((s) => s.completedAt !== null).length;
  const labels = task.labelIds.map((id) => index.labels.get(id)).filter((l) => l !== undefined);
  const position = column.tasks.findIndex((x) => x.id === task.id);
  // „Sichtbar ab“ (W5): vor dem Start blass, mit „ab …“ (UI-LEITFADEN „Vorgaben für AP25“).
  const notStarted = !isStarted(task, index.tasks, today);

  const menu: MenuItem[] = [{ label: t.common.edit, onSelect: () => onOpen(task) }];
  if (!readOnly) {
    menu.push(
      { label: t.task.moveUp, icon: 'arrowUp', disabled: position <= 0, onSelect: () => onStep(task, -1) },
      { label: t.task.moveDown, icon: 'arrowDown', disabled: position >= column.tasks.length - 1, onSelect: () => onStep(task, 1) },
      { label: t.board.moveTo, icon: 'folder', onSelect: () => onMoveTo(task) },
      { label: t.task.duplicate, icon: 'copy', onSelect: () => void duplicate(task.id) },
      { label: t.common.delete, icon: 'trash', danger: true, onSelect: () => void actions.remove(task.id) },
    );
  }

  return (
    <li
      data-board-card={task.id}
      data-task-id={task.id}
      data-task-readonly={readOnly ? '' : undefined}
      onPointerDown={(e) => onPointerDown(e, task.id, task.title)}
      data-task-not-started={notStarted ? '' : undefined}
      className={`flex select-none items-start gap-1 rounded-lg border border-line bg-bg py-1 pr-1 ${readOnly ? '' : 'cursor-grab'} ${dragged ? 'opacity-40' : notStarted ? 'opacity-60' : ''}`}
      style={{ WebkitTouchCallout: 'none', borderLeft: `3px solid ${prioColor}` }}
    >
      {readOnly ? (
        <span className="size-2 shrink-0" aria-hidden="true" />
      ) : (
        <button
          type="button"
          data-no-drag
          className="group/check inline-flex size-10 shrink-0 items-center justify-center rounded-full"
          aria-label={t.task.complete(task.title)}
          onClick={() => void actions.complete(task)}
        >
          <span
            className="inline-flex size-5 items-center justify-center rounded-full border-2"
            style={{ borderColor: prioColor, backgroundColor: `color-mix(in srgb, ${prioColor} 14%, transparent)`, color: prioColor }}
          >
            <Icon name="check" size={12} className="opacity-0 group-hover/check:opacity-100" />
          </span>
        </button>
      )}
      <div className="min-w-0 flex-1">
      <button type="button" data-task-open className="block w-full py-2 text-left" onClick={() => onOpen(task)}>
        <span className="block break-words text-base">{task.title}</span>
        <ExcerptLines description={task.description} place="board" />
        <span className="sr-only">
          {t.board.cardSr(task.priority, position + 1, column.tasks.length, column.name)}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted">
          {notStarted && task.startDate !== null ? <StartHint date={task.startDate} today={today} prefix=", " /> : null}
          {task.priority < 4 ? (
            <span className="inline-flex items-center gap-1" aria-hidden="true" data-priority-chip>
              {/* Farbe nur am Fähnchen, der Text bleibt gedämpft (AP22b). */}
              <span className="inline-flex" style={{ color: prioColor }}>
                <Icon name="flag" size={14} />
              </span>
              P{task.priority}
            </span>
          ) : null}
          {task.deadlineDate !== null ? (
            <span className={`inline-flex items-center gap-1 ${overdue ? 'text-danger' : ''}`}>
              <Icon name={overdue ? 'alert' : 'calendar'} size={14} />
              <span className="sr-only">{`, ${overdue ? t.task.overdueDeadline : t.task.deadline}`}</span>
              {formatDeadline(task.deadlineDate, task.deadlineTime, today, lang)}
            </span>
          ) : null}
          {labels.map((l) => (
            <span key={l.id} className="inline-flex items-center gap-1">
              <span className="inline-flex" style={{ color: colorVar(l.color) }}>
                <Icon name="tag" size={14} />
              </span>
              <span className="sr-only">{`, ${t.task.label}`}</span>
              {l.name}
            </span>
          ))}
        </span>
      </button>
      {subtasks.length > 0 ? (
        <>
          {/* W11: Zähler als Schaltfläche, klappt die Unteraufgaben unter der Karte auf. */}
          <button
            type="button"
            data-no-drag
            aria-expanded={expanded}
            aria-label={t.board.subtasksToggle(expanded, subDone, subtasks.length)}
            className={`-mt-1 mb-1 inline-flex min-h-8 items-center gap-1 rounded px-1 text-sm hover:bg-surface ${expanded ? 'text-accent' : 'text-muted'}`}
            onClick={() => onToggleExpanded(task.id)}
          >
            <Icon name={expanded ? 'chevronDown' : 'subtasks'} size={14} />
            {subDone}/{subtasks.length}
          </button>
          {expanded ? (
            <ul aria-label={t.task.subtasksOf(task.title)} data-no-drag className="mb-1 ml-1 border-l border-line pl-1">
              {subtasks.map((sub) => (
                <BoardSubtask key={sub.id} task={sub} readOnly={readOnly} onOpen={onOpen} />
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      </div>
      <div data-no-drag>
        <Menu label={t.task.actionsFor(task.title)} items={menu} />
      </div>
    </li>
  );
}

/** Aufgeklappte Unteraufgabe (W11): Erledigt-Kreis wie in der Liste (mit Rückgängig), Titel öffnet den Editor. */
function BoardSubtask({ task, readOnly, onOpen }: { task: Task; readOnly: boolean; onOpen: (t: Task) => void }) {
  const actions = useTaskActions();
  const t = useT();
  const done = task.completedAt !== null;
  const prioColor = `var(--prio-${task.priority})`;
  return (
    <li className="flex items-center gap-1" data-subtask-id={task.id}>
      {readOnly ? (
        <span className="size-2 shrink-0" aria-hidden="true" />
      ) : (
        <button
          type="button"
          className="group/check inline-flex size-9 shrink-0 items-center justify-center rounded-full"
          aria-label={done ? t.task.reopen(task.title) : t.task.complete(task.title)}
          onClick={() => void (done ? actions.reopen(task) : actions.complete(task))}
        >
          <span
            className="inline-flex size-4 items-center justify-center rounded-full border-2"
            style={{ borderColor: prioColor, backgroundColor: done ? prioColor : `color-mix(in srgb, ${prioColor} 14%, transparent)`, color: done ? 'var(--surface)' : prioColor }}
          >
            <Icon name="check" size={10} className={done ? '' : 'opacity-0 group-hover/check:opacity-100'} />
          </span>
        </button>
      )}
      <button
        type="button"
        className={`min-w-0 flex-1 break-words py-1.5 text-left text-sm ${done ? 'text-muted line-through' : ''}`}
        onClick={() => onOpen(task)}
      >
        {task.title}
      </button>
    </li>
  );
}

function FloatingCard({ drag }: { drag: BoardDragView }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-50 rounded-lg border border-accent bg-surface-raised px-3 py-3 text-base shadow-xl"
      style={{ left: drag.x, top: drag.y, width: drag.width, transform: 'rotate(2deg)' }}
    >
      {drag.title}
    </div>
  );
}

function MoveToDialog({
  task,
  columns,
  onMove,
  onClose,
}: {
  task: Task;
  columns: readonly BoardColumn[];
  onMove: (sectionId: Id | null) => void;
  onClose: () => void;
}) {
  const t = useT();
  const current = columns.find((c) => c.tasks.some((x) => x.id === task.id))?.sectionId;
  return (
    <Modal title={t.board.moveTo} onClose={onClose} footer={<button type="button" className={btnSecondary} onClick={onClose}>{t.common.cancel}</button>}>
      <p className="mb-3 text-sm text-muted">{t.board.moveToHint(task.title)}</p>
      <ul className="flex flex-col gap-1" aria-label={t.board.sections}>
        {columns.map((c) => {
          const isCurrent = c.sectionId === current;
          return (
            <li key={c.sectionId ?? '-'}>
              <button
                type="button"
                className={`${btnGhost} w-full justify-between`}
                disabled={isCurrent}
                onClick={() => {
                  onClose();
                  onMove(c.sectionId);
                }}
              >
                <span>{c.name}</span>
                <span className="text-sm text-muted">{isCurrent ? t.board.current : c.tasks.length}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
