/** Erledigen, Wiederöffnen, Löschen und Umsortieren mit Rückgängig – über die Logik aus `core`. */
import { useCallback, useMemo } from 'react';
import { completeTask, deleteCascade, reopenTask, type Id, type Task } from '../../core';
import { nowInstant, useClock, useRepository } from '../../app/data/context';
import { useWriter } from '../../app/undo';
import { currentTexts } from '../../app/i18n';
import { newId } from '../shared/ids';
import { duplicateChanges } from './duplicate';
import { useEditorNav } from './editorNav';
import { makeMainTaskChanges, makeSubtaskChanges } from './indent';
import { reorderChanges } from './ordering';

export function useTaskActions() {
  const repo = useRepository();
  const clock = useClock();
  const writer = useWriter();

  return useMemo(
    () => ({
      complete: (task: Task) => {
        const snapshot = repo.getSnapshot();
        const changes = completeTask(task, snapshot.tasks, nowInstant(clock), clock.zone, newId);
        const t = currentTexts().task;
        return writer.write(changes, task.recurrence !== null && task.deadlineDate !== null ? t.completedRepeats : t.completed);
      },
      /**
       * Wieder öffnen. Ist die Elternaufgabe einer Unteraufgabe ebenfalls erledigt, wird sie mit
       * geöffnet, sonst stünde die Unteraufgabe unsichtbar unter einer erledigten (UI-LEITFADEN,
       * Vorgaben für AP19). Ein Schreibvorgang, also ein Rückgängig-Schritt.
       */
      reopen: (task: Task) => {
        const changes = reopenTask(task);
        if (changes.length > 0 && task.parentId !== null) {
          const parent = repo.getSnapshot().tasks.find((t) => t.id === task.parentId && !t.deleted);
          if (parent) changes.push(...reopenTask(parent));
        }
        return writer.write(changes, currentTexts().task.reopened);
      },
      remove: (id: Id, message?: string) =>
        writer.write(deleteCascade(repo.getSnapshot(), id), message ?? currentTexts().task.deleted),
      /**
       * Legt eine Kopie an (AP27, W9; LOGIC.md 17) und liefert ihre id, sonst `null`.
       * Rückgängig löscht die Kopie samt mitkopierten Unteraufgaben und Erinnerungen.
       */
      duplicate: async (id: Id): Promise<Id | null> => {
        const result = duplicateChanges(repo.getSnapshot(), id, nowInstant(clock), newId);
        if (result === null) return null;
        const ok = await writer.write(result.changes, currentTexts().task.duplicated);
        return ok ? result.copyId : null;
      },
      /** W14: `id` wird letzte Unteraufgabe von `parentId` (mit Rückgängig). */
      makeSubtask: (id: Id, parentId: Id) => {
        const snapshot = repo.getSnapshot();
        const parent = snapshot.tasks.find((t) => t.id === parentId);
        return writer.write(makeSubtaskChanges(snapshot, id, parentId), currentTexts().task.madeSubtaskOf(parent?.title ?? ''));
      },
      /** W14: Unteraufgabe wird Hauptaufgabe hinter ihrer bisherigen Elternaufgabe (mit Rückgängig). */
      makeMainTask: (id: Id) => writer.write(makeMainTaskChanges(repo.getSnapshot(), id), currentTexts().task.madeMainTask),
      /** Verschiebt innerhalb einer Liste (Anzeige-Reihenfolge) an die Stelle `toIndex`. */
      move: (list: readonly Task[], id: Id, toIndex: number) => writer.write(reorderChanges(list, id, toIndex)),
    }),
    [repo, clock, writer],
  );
}

/**
 * „Duplizieren“ (W9): Kopie anlegen und sofort ihren Editor öffnen, Titel markiert. `replace`, wenn
 * der Editor des Originals offen ist (dann führt „Zurück“ nicht zu ihm zurück).
 */
export function useDuplicateAndOpen() {
  const actions = useTaskActions();
  const editor = useEditorNav();
  return useCallback(
    async (id: Id, options: { replace?: boolean } = {}) => {
      const copyId = await actions.duplicate(id);
      if (copyId !== null) editor.openTask(copyId, { selectTitle: true, replace: options.replace });
      return copyId;
    },
    [actions, editor],
  );
}
