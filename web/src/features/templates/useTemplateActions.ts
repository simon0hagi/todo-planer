/** Vorlagen speichern, daraus Projekte anlegen, umbenennen, löschen (jeweils mit Rückgängig). */
import { useMemo } from 'react';
import { deleteCascade, instantiateTemplate, type Id, type Template, type TemplateContent } from '../../core';
import { nowInstant, useClock, useRepository } from '../../app/data/context';
import { useWriter } from '../../app/undo';
import { currentTexts } from '../../app/i18n';
import { newId } from '../shared/ids';
import { sortOrderAtEnd } from '../tasks/ordering';

export function useTemplateActions() {
  const repo = useRepository();
  const clock = useClock();
  const writer = useWriter();

  return useMemo(
    () => ({
      async saveFromContent(name: string, content: TemplateContent): Promise<Id | null> {
        const now = nowInstant(clock);
        const template: Template = {
          type: 'template',
          id: newId(),
          createdAt: now,
          updatedAt: now,
          deleted: false,
          name: name.trim(),
          content: content as unknown as Template['content'],
        };
        return (await writer.write([template], currentTexts().templates.saved)) ? template.id : null;
      },

      /** Legt das Projekt mit allen Abschnitten und Aufgaben in einem Schritt an; `null` bei Fehler oder unlesbarer Version. */
      async createProject(template: Template, name: string): Promise<Id | null> {
        const snapshot = repo.getSnapshot();
        const projects = snapshot.projects.filter((p) => !p.deleted);
        const records = instantiateTemplate(
          template.content,
          name.trim(),
          sortOrderAtEnd(projects),
          snapshot.labels,
          nowInstant(clock),
          newId,
        );
        const project = records.find((r) => r.type === 'project');
        if (!project) return null;
        return (await writer.write(records, currentTexts().templates.projectCreated)) ? project.id : null;
      },

      rename: (template: Template, name: string) => writer.write([{ ...template, name: name.trim() }]),
      remove: (id: Id) => writer.write(deleteCascade(repo.getSnapshot(), id), currentTexts().templates.deleted),
    }),
    [repo, clock, writer],
  );
}
