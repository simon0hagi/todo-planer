/** Vorlagen (O15): Hilfen für die Oberfläche ohne React. */
import { templateStats, type Template, type TemplateContent } from '../../core';
import { recordBytes } from '../../app/data/MemoryRepository';
import { codePointLength } from '../tasks/editor/validation';

export const TEMPLATE_NAME_MAX = 120;

/** Meldung aus LOGIC.md 12 für eine Vorlage mit anderer Version. */
export const UNREADABLE_TEMPLATE = 'Diese Vorlage kann diese Version nicht lesen.';

export const TEMPLATE_HINT =
  'Übernommen werden Abschnitte, offene Aufgaben und Unteraufgaben mit Titel, Beschreibung, Priorität, Labels und Dauer. ' +
  'Nicht übernommen werden Deadlines, Wiederholungen, Erinnerungen, Zeitblöcke und Erledigtes.';

/** Nicht gelöschte Vorlagen nach Name, dann id. */
export function sortedTemplates(templates: readonly Template[]): Template[] {
  return templates
    .filter((t) => !t.deleted)
    .sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Fehlertext zum Namen oder `null`. Gezählt wird nach dem Trimmen in Codepunkten. */
export function templateNameError(name: string, what = 'Namen'): string | null {
  const len = codePointLength(name.trim());
  if (len === 0) return `Gib einen ${what} ein.`;
  if (len > TEMPLATE_NAME_MAX) return `Der Name darf höchstens ${TEMPLATE_NAME_MAX} Zeichen lang sein.`;
  return null;
}

/** Größe des künftigen Vorlagen-Datensatzes als JSON in UTF-8 (wie beim Speichern gezählt). */
export function estimateTemplateBytes(name: string, content: TemplateContent | Template['content']): number {
  const placeholderInstant = '2026-01-01T00:00:00.000Z';
  return recordBytes({
    type: 'template',
    id: '00000000-0000-4000-8000-000000000000',
    createdAt: placeholderInstant,
    updatedAt: placeholderInstant,
    deleted: false,
    name: name.trim(),
    content,
  });
}

/** „2 Abschnitte · 5 Aufgaben“ bzw. die Meldung für eine unlesbare Version. */
export function describeTemplate(content: unknown): string {
  const stats = templateStats(content);
  if (stats === null) return UNREADABLE_TEMPLATE;
  const sections = stats.sections === 1 ? '1 Abschnitt' : `${stats.sections} Abschnitte`;
  const tasks = stats.tasks === 1 ? '1 Aufgabe' : `${stats.tasks} Aufgaben`;
  return `${sections} · ${tasks}`;
}
