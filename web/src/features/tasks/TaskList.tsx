/**
 * Liste von Aufgabenzeilen. Optional umsortierbar (Ziehen am Griff, Pfeiltasten am Griff,
 * Menü „Nach oben/unten“) und mit eingerückten, auf-/zuklappbaren Unteraufgaben.
 *
 * Umsortierbare Listen (eigene Reihenfolge: Eingang, Projekt) können seit AP27 (W14) auch die Ebene
 * ändern: nach rechts ziehen bzw. „Unteraufgabe von …“, nach links bzw. „Zur Hauptaufgabe machen“.
 * `Tab`/`Umschalt+Tab` dafür gibt es bewusst nicht: `Tab` führt durch die Bedienelemente der Zeile.
 */
import { useState } from 'react';
import type { Id, Task } from '../../core';
import { useT } from '../../app/i18n';
import type { MenuItem } from '../../app/ui/Menu';
import { Modal } from '../../app/ui/Modal';
import { btnSecondary } from '../../app/ui/styles';
import { canIndent, dragLevel, parentCandidates, parentFor } from './indent';
import { useEditorNav } from './editorNav';
import { TaskRow } from './TaskRow';
import { useTaskIndex, type TaskIndex } from './taskIndex';
import { useDuplicateAndOpen, useTaskActions } from './useTaskActions';
import { useDragReorder } from './useDragReorder';

export interface TaskListProps {
  tasks: readonly Task[];
  label: string;
  reorderable?: boolean;
  showProject?: boolean;
  /** Unteraufgaben-ids je Aufgabe (z. B. aus `projectView`); fehlt → keine Unteraufgaben zeigen. */
  subtaskIds?: ReadonlyMap<Id, readonly Id[]>;
  emptyText?: string | null;
  /** Nur lesbar (archiviertes Projekt): kein Abhaken, Ziehen oder ändernde Menüeinträge; Öffnen bleibt. */
  readOnly?: boolean;
}

export function TaskList({ tasks, label, reorderable = false, showProject = true, subtaskIds, emptyText, readOnly = false }: TaskListProps) {
  const index = useTaskIndex();
  if (tasks.length === 0) {
    return emptyText ? <p className="py-6 text-center text-sm text-muted">{emptyText}</p> : null;
  }
  return (
    <TaskListInner
      tasks={tasks}
      index={index}
      label={label}
      reorderable={reorderable && !readOnly}
      readOnly={readOnly}
      showProject={showProject}
      subtaskIds={subtaskIds}
      depth={0}
    />
  );
}

interface InnerProps {
  tasks: readonly Task[];
  index: TaskIndex;
  label: string;
  reorderable: boolean;
  readOnly: boolean;
  showProject: boolean;
  subtaskIds: ReadonlyMap<Id, readonly Id[]> | undefined;
  depth: 0 | 1;
}

function TaskListInner({ tasks, index, label, reorderable, readOnly, showProject, subtaskIds, depth }: InnerProps) {
  const actions = useTaskActions();
  const duplicate = useDuplicateAndOpen();
  const editor = useEditorNav();
  const t = useT();
  const [collapsed, setCollapsed] = useState<ReadonlySet<Id>>(new Set());
  const [pickParentFor, setPickParentFor] = useState<Task | null>(null);
  const ids = tasks.map((t) => t.id);
  const { containerRef, handleProps, itemStyle } = useDragReorder(ids, (id, to) => void actions.move(tasks, id, to), reorderable, {
    levelOf: (id, dx) => dragLevel(dx, depth === 1, depth === 0 && canIndent(index.snapshot, id)),
    onDrop: (id, level, aboveId) => {
      if (level === 'main') void actions.makeMainTask(id);
      else if (aboveId !== null) {
        const parent = parentFor(index.snapshot, aboveId);
        if (parent) void actions.makeSubtask(id, parent.id);
      }
    },
  });

  const toggle = (id: Id) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <ul ref={containerRef} aria-label={label} className={depth === 1 ? 'ml-10 border-l border-line pl-2' : ''}>
      {tasks.map((task, i) => {
        const subs = (subtaskIds?.get(task.id) ?? [])
          .map((id) => index.tasks.get(id))
          .filter((t): t is Task => t !== undefined);
        const isCollapsed = collapsed.has(task.id);
        const menu: MenuItem[] = [{ label: t.common.edit, onSelect: () => editor.openTask(task.id) }];
        if (reorderable) {
          menu.push(
            { label: t.task.moveUp, icon: 'arrowUp', disabled: i === 0, onSelect: () => void actions.move(tasks, task.id, i - 1) },
            {
              label: t.task.moveDown,
              icon: 'arrowDown',
              disabled: i === tasks.length - 1,
              onSelect: () => void actions.move(tasks, task.id, i + 1),
            },
          );
        }
        if (reorderable && task.parentId === null && parentCandidates(index.snapshot, task.id).length > 0) {
          menu.push({ label: t.task.subtaskOf, icon: 'subtasks', onSelect: () => setPickParentFor(task) });
        }
        if (reorderable && task.parentId !== null) {
          menu.push({ label: t.task.makeMainTask, onSelect: () => void actions.makeMainTask(task.id) });
        }
        if (!readOnly && task.parentId === null && task.completedAt === null) {
          menu.push({
            label: t.task.addSubtask,
            icon: 'plus',
            onSelect: () =>
              editor.openNew({ parentId: task.id, projectId: task.projectId, sectionId: task.sectionId }),
          });
        }
        if (!readOnly) {
          menu.push(
            { label: t.task.duplicate, icon: 'copy', onSelect: () => void duplicate(task.id) },
            { label: t.common.delete, icon: 'trash', danger: true, onSelect: () => void actions.remove(task.id) },
          );
        }

        return (
          <li key={task.id} data-reorder-id={task.id} style={itemStyle(task.id)} className="border-b border-line bg-bg last:border-b-0">
            <TaskRow
              task={task}
              index={index}
              showProject={showProject}
              readOnly={readOnly}
              onToggleDone={(task) => void (task.completedAt === null ? actions.complete(task) : actions.reopen(task))}
              onOpen={(task) => editor.openTask(task.id)}
              menuItems={menu}
              handle={reorderable ? handleProps(task.id) : null}
              collapse={subs.length > 0 ? { collapsed: isCollapsed, toggle: () => toggle(task.id) } : null}
            />
            {subs.length > 0 && !isCollapsed ? (
              <TaskListInner
                tasks={subs}
                index={index}
                label={t.task.subtasksOf(task.title)}
                reorderable={reorderable}
                readOnly={readOnly}
                showProject={false}
                subtaskIds={undefined}
                depth={1}
              />
            ) : null}
          </li>
        );
      })}
      {pickParentFor ? (
        <ParentPicker
          task={pickParentFor}
          candidates={parentCandidates(index.snapshot, pickParentFor.id)}
          index={index}
          onPick={(parentId) => {
            setPickParentFor(null);
            void actions.makeSubtask(pickParentFor.id, parentId);
          }}
          onClose={() => setPickParentFor(null)}
        />
      ) : null}
    </ul>
  );
}

/** „Unteraufgabe von …“ (W14): Hauptaufgaben desselben Ordners zur Auswahl. */
function ParentPicker({
  task,
  candidates,
  index,
  onPick,
  onClose,
}: {
  task: Task;
  candidates: readonly Task[];
  index: TaskIndex;
  onPick: (parentId: Id) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Modal
      title={t.task.subtaskOf}
      onClose={onClose}
      footer={
        <button type="button" className={btnSecondary} onClick={onClose}>
          {t.common.cancel}
        </button>
      }
    >
      <p className="mb-3 text-sm text-muted">{t.task.willBecomeSubtask(task.title)}</p>
      {candidates.length === 0 ? (
        <p className="text-sm text-muted">{t.task.noParentCandidate}</p>
      ) : (
        <ul aria-label={t.task.possibleParents} className="flex flex-col divide-y divide-line">
          {candidates.map((c) => {
            const section = c.sectionId !== null ? index.sections.get(c.sectionId) : undefined;
            return (
              <li key={c.id}>
                <button type="button" className="flex min-h-11 w-full flex-col justify-center px-1 text-left hover:bg-bg" onClick={() => onPick(c.id)}>
                  <span className="break-words">{c.title}</span>
                  {section ? <span className="text-xs text-muted">{section.name}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
