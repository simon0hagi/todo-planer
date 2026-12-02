/** Vorlagen (O15): Hilfen für die Oberfläche ohne React. */
import { templateStats, type Template, type TemplateContent } from '../../core';
import { recordBytes } from '../../app/data/MemoryRepository';
import { codePointLength } from '../tasks/editor/validation';
import { currentTexts, type Catalog } from '../../app/i18n';

export const TEMPLATE_NAME_MAX = 120;


/** Nicht gelöschte Vorlagen nach Name, dann id. */
export function sortedTemplates(templates: readonly Template[]): Template[] {
  return templates
    .filter((t) => !t.deleted)
    .sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Error text for the name or `null`. Counted in code points after trimming. `projectName`
 * asks for a project name instead of a name (dialog "Create from template").
 */
export function templateNameError(name: string, projectName = false, t: Catalog = currentTexts()): string | null {
  const len = codePointLength(name.trim());
  if (len === 0) return t.templates.nameMissing(projectName);
  if (len > TEMPLATE_NAME_MAX) return t.dialog.nameTooLong(TEMPLATE_NAME_MAX);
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

/** "2 sections · 5 tasks", or the message for an unreadable version (LOGIC.md 12). */
export function describeTemplate(content: unknown, t: Catalog = currentTexts()): string {
  const stats = templateStats(content);
  if (stats === null) return t.templates.unreadable;
  return t.templates.stats(stats.sections, stats.tasks);
}
