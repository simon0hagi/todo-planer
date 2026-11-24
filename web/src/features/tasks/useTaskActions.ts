/** Erledigen, Wiederöffnen, Löschen und Umsortieren mit Rückgängig – über die Logik aus `core`. */
import { useMemo } from 'react';
import { completeTask, deleteCascade, reopenTask, type Id, type Task } from '../../core';
import { nowInstant, useClock, useRepository } from '../../app/data/context';
import { useWriter } from '../../app/undo';
import { newId } from '../shared/ids';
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
        return writer.write(changes, task.recurrence !== null && task.deadlineDate !== null ? 'Erledigt, kommt wieder' : 'Erledigt');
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
        return writer.write(changes, 'Wieder geöffnet');
      },
      remove: (id: Id, message = 'Aufgabe gelöscht') => writer.write(deleteCascade(repo.getSnapshot(), id), message),
      /** Verschiebt innerhalb einer Liste (Anzeige-Reihenfolge) an die Stelle `toIndex`. */
      move: (list: readonly Task[], id: Id, toIndex: number) => writer.write(reorderChanges(list, id, toIndex)),
    }),
    [repo, clock, writer],
  );
}
