/** Projekte, Abschnitte und Labels anlegen, ändern, archivieren, löschen (mit Rückgängig). */
import { useMemo } from 'react';
import { deleteCascade, type Id, type Label, type Project, type Section } from '../../core';
import { nowInstant, useClock, useRepository } from '../../app/data/context';
import { useWriter } from '../../app/undo';
import { currentTexts } from '../../app/i18n';
import { newId } from '../shared/ids';
import { sortOrderAtEnd } from '../tasks/ordering';

export function useCatalogActions() {
  const repo = useRepository();
  const clock = useClock();
  const writer = useWriter();

  return useMemo(() => {
    const base = () => {
      const now = nowInstant(clock);
      return { id: newId(), createdAt: now, updatedAt: now, deleted: false };
    };
    const remove = (id: Id, message: string) => writer.write(deleteCascade(repo.getSnapshot(), id), message);

    return {
      async createProject(name: string, color: string): Promise<Id | null> {
        const projects = repo.getSnapshot().projects.filter((p) => !p.deleted);
        const project: Project = {
          ...base(),
          type: 'project',
          name,
          color,
          sortOrder: sortOrderAtEnd(projects),
          archived: false,
          viewMode: 'list',
        };
        return (await writer.write([project])) ? project.id : null;
      },
      updateProject: (project: Project, patch: Partial<Pick<Project, 'name' | 'color' | 'archived' | 'viewMode'>>) =>
        writer.write([{ ...project, ...patch }], patch.archived === true ? currentTexts().projects.projectArchived : undefined),
      deleteProject: (id: Id) => remove(id, currentTexts().projects.projectDeleted),

      createSection(projectId: Id, name: string) {
        const siblings = repo.getSnapshot().sections.filter((s) => !s.deleted && s.projectId === projectId);
        const section: Section = { ...base(), type: 'section', projectId, name, sortOrder: sortOrderAtEnd(siblings) };
        return writer.write([section]);
      },
      renameSection: (section: Section, name: string) => writer.write([{ ...section, name }]),
      deleteSection: (id: Id) => remove(id, currentTexts().projects.sectionDeleted),
      /** Abschnitt mit dem Nachbarn tauschen (Liste in Anzeige-Reihenfolge). */
      moveSection(sections: readonly Section[], id: Id, direction: -1 | 1) {
        const i = sections.findIndex((s) => s.id === id);
        const j = i + direction;
        const a = sections[i];
        const b = sections[j];
        if (!a || !b) return Promise.resolve(true);
        if (a.sortOrder === b.sortOrder) {
          // Gleichstand: ganze Liste neu nummerieren, dann tauschen.
          const ordered = [...sections];
          ordered[i] = b;
          ordered[j] = a;
          return writer.write(ordered.map((s, k) => ({ ...s, sortOrder: (k + 1) * 1024 })));
        }
        return writer.write([
          { ...a, sortOrder: b.sortOrder },
          { ...b, sortOrder: a.sortOrder },
        ]);
      },

      async createLabel(name: string, color: string): Promise<Id | null> {
        const label: Label = { ...base(), type: 'label', name, color };
        return (await writer.write([label])) ? label.id : null;
      },
      updateLabel: (label: Label, patch: Partial<Pick<Label, 'name' | 'color'>>) => writer.write([{ ...label, ...patch }]),
      deleteLabel: (id: Id) => remove(id, currentTexts().projects.labelDeleted),
    };
  }, [repo, clock, writer]);
}
