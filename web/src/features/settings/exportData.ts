/** Export/Backup als JSON-Datei (S8): alle Datensätze, auch gelöschte. Ohne Adresse und Schlüssel. */
import type { AppRecord, DataSnapshot, Instant } from '../../core';

export const EXPORT_FORMAT = 'todo-planer-export';

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: 1;
  exportedAt: Instant;
  records: AppRecord[];
}

export function snapshotRecords(s: DataSnapshot): AppRecord[] {
  return [
    ...s.projects,
    ...s.sections,
    ...s.tasks,
    ...s.labels,
    ...s.reminders,
    ...s.timeBlocks,
    ...s.completions,
    ...s.filters,
    ...s.templates,
    ...(s.settings ? [s.settings] : []),
  ];
}

export function buildExport(snapshot: DataSnapshot, now: Instant): ExportFile {
  return { format: EXPORT_FORMAT, version: 1, exportedAt: now, records: snapshotRecords(snapshot) };
}

export function exportFileName(today: string): string {
  return `todo-planer-export-${today}.json`;
}

/** Startet den Download im Browser. */
export function downloadJson(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
