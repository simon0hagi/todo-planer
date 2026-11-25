/**
 * Liste von Aufgabenzeilen. Optional umsortierbar (Ziehen am Griff, Pfeiltasten am Griff,
 * Menü „Nach oben/unten“) und mit eingerückten, auf-/zuklappbaren Unteraufgaben.
 */
import { useState } from 'react';
import type { Id, Task } from '../../core';
import type { MenuItem } from '../../app/ui/Menu';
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
  const [collapsed, setCollapsed] = useState<ReadonlySet<Id>>(new Set());
  const ids = tasks.map((t) => t.id);
  const { containerRef, handleProps, itemStyle } = useDragReorder(ids, (id, to) => void actions.move(tasks, id, to), reorderable);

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
        const menu: MenuItem[] = [{ label: 'Bearbeiten', onSelect: () => editor.openTask(task.id) }];
        if (reorderable) {
          menu.push(
            { label: 'Nach oben', icon: 'arrowUp', disabled: i === 0, onSelect: () => void actions.move(tasks, task.id, i - 1) },
            {
              label: 'Nach unten',
              icon: 'arrowDown',
              disabled: i === tasks.length - 1,
              onSelect: () => void actions.move(tasks, task.id, i + 1),
            },
          );
        }
        if (!readOnly && task.parentId === null && task.completedAt === null) {
          menu.push({
            label: 'Unteraufgabe hinzufügen',
            icon: 'plus',
            onSelect: () =>
              editor.openNew({ parentId: task.id, projectId: task.projectId, sectionId: task.sectionId }),
          });
        }
        if (!readOnly) {
          menu.push(
            { label: 'Duplizieren', icon: 'copy', onSelect: () => void duplicate(task.id) },
            { label: 'Löschen', icon: 'trash', danger: true, onSelect: () => void actions.remove(task.id) },
          );
        }

        return (
          <li key={task.id} data-reorder-id={task.id} style={itemStyle(task.id)} className="border-b border-line bg-bg last:border-b-0">
            <TaskRow
              task={task}
              index={index}
              showProject={showProject}
              readOnly={readOnly}
              onToggleDone={(t) => void (t.completedAt === null ? actions.complete(t) : actions.reopen(t))}
              onOpen={(t) => editor.openTask(t.id)}
              menuItems={menu}
              handle={reorderable ? handleProps(task.id) : null}
              collapse={subs.length > 0 ? { collapsed: isCollapsed, toggle: () => toggle(task.id) } : null}
            />
            {subs.length > 0 && !isCollapsed ? (
              <TaskListInner
                tasks={subs}
                index={index}
                label={`Unteraufgaben von ${task.title}`}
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
    </ul>
  );
}
