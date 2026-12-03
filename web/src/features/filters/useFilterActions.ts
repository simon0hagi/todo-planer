/** Filter anlegen, ändern, verschieben, löschen (mit Rückgängig). */
import { useMemo } from 'react';
import { deleteCascade, type Filter, type Id } from '../../core';
import { nowInstant, useClock, useRepository } from '../../app/data/context';
import { useWriter } from '../../app/undo';
import { currentTexts } from '../../app/i18n';
import { newId } from '../shared/ids';
import { sortOrderAtEnd } from '../tasks/ordering';
import { criteriaFromDraft, sortedFilters, type FilterDraft } from './criteria';

export function useFilterActions() {
  const repo = useRepository();
  const clock = useClock();
  const writer = useWriter();

  return useMemo(
    () => ({
      async create(draft: FilterDraft): Promise<Id | null> {
        const now = nowInstant(clock);
        const filter: Filter = {
          type: 'filter',
          id: newId(),
          createdAt: now,
          updatedAt: now,
          deleted: false,
          name: draft.name.trim(),
          color: draft.color,
          sortOrder: sortOrderAtEnd(sortedFilters(repo.getSnapshot().filters)),
          criteria: criteriaFromDraft(draft),
        };
        return (await writer.write([filter])) ? filter.id : null;
      },
      update: (filter: Filter, draft: FilterDraft) =>
        writer.write([{ ...filter, name: draft.name.trim(), color: draft.color, criteria: criteriaFromDraft(draft) }]),
      remove: (id: Id) => writer.write(deleteCascade(repo.getSnapshot(), id), currentTexts().filters.deleted),
      /** Mit dem Nachbarn in der angezeigten Reihenfolge tauschen. */
      move(id: Id, direction: -1 | 1) {
        const list = sortedFilters(repo.getSnapshot().filters);
        const i = list.findIndex((f) => f.id === id);
        const a = list[i];
        const b = list[i + direction];
        if (!a || !b) return Promise.resolve(true);
        if (a.sortOrder === b.sortOrder) {
          const ordered = [...list];
          ordered[i] = b;
          ordered[i + direction] = a;
          // Gleichstand: ganze Liste neu nummerieren (nur geänderte schreiben).
          return writer.write(
            ordered.map((f, k) => ({ ...f, sortOrder: (k + 1) * 1024 })).filter((f) => f.sortOrder !== list.find((x) => x.id === f.id)?.sortOrder),
          );
        }
        return writer.write([
          { ...a, sortOrder: b.sortOrder },
          { ...b, sortOrder: a.sortOrder },
        ]);
      },
    }),
    [repo, clock, writer],
  );
}
