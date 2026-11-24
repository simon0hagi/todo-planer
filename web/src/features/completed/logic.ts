/** Hilfen der Erledigt-Ansicht (O17, UI-LEITFADEN „Vorgaben für AP19“): Projektauswahl und Gruppen. */
import { INBOX_CRITERION, type CompletedEntry, type CompletedGroup, type Id, type Project } from '../../core';

/** Einträge je Seite; kurz vor dem Ende kommt die nächste Seite dazu. */
export const PAGE_SIZE = 50;

export const GROUP_TITLES: Record<CompletedGroup, string> = {
  today: 'Heute',
  yesterday: 'Gestern',
  week: 'Diese Woche',
  older: 'Älter',
};

/** Wert der Projektauswahl für „Alle Projekte“. */
export const ALL_PROJECTS = '';

export interface ProjectOption {
  value: string;
  label: string;
}

function byOrder(a: Project, b: Project): number {
  return a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** „Alle Projekte“, „Eingang“, Projekte nach Reihenfolge, archivierte am Ende mit „(archiviert)“; gelöschte fehlen. */
export function projectOptions(projects: Iterable<Project>): ProjectOption[] {
  const live = [...projects].filter((p) => !p.deleted).sort(byOrder);
  return [
    { value: ALL_PROJECTS, label: 'Alle Projekte' },
    { value: INBOX_CRITERION, label: 'Eingang' },
    ...live.filter((p) => !p.archived).map((p) => ({ value: p.id, label: p.name })),
    ...live.filter((p) => p.archived).map((p) => ({ value: p.id, label: `${p.name} (archiviert)` })),
  ];
}

export interface EntryGroup {
  group: CompletedGroup;
  entries: CompletedEntry[];
}

/** Aufeinanderfolgende Einträge derselben Gruppe zusammenfassen; leere Gruppen entstehen nicht. */
export function groupEntries(entries: readonly CompletedEntry[]): EntryGroup[] {
  const result: EntryGroup[] = [];
  for (const e of entries) {
    const last = result[result.length - 1];
    if (last && last.group === e.group) last.entries.push(e);
    else result.push({ group: e.group, entries: [e] });
  }
  return result;
}

/**
 * Die Projektwahl gilt für die laufende Sitzung (solange die Seite offen ist): Sie bleibt beim
 * Wechsel der Ansicht erhalten, wird aber weder gespeichert noch abgeglichen.
 */
let sessionProjectFilter: Id = ALL_PROJECTS;

export function getSessionProjectFilter(): Id {
  return sessionProjectFilter;
}

export function setSessionProjectFilter(value: Id): void {
  sessionProjectFilter = value;
}
