/**
 * Übersetzt Testfälle (sprachneutrales JSON) in Aufrufe der Logik. Je `function`-Name einer
 * Testfall-Datei: wie die Eingabe aufgerufen und wie das erwartete Ergebnis aufbereitet wird.
 */
import type { AppRecord, FilterCriteria, Label, Recurrence, Settings, Task } from '../model';
import { mergeRecord, parseRecord } from '../codec';
import { completeTask, deleteCascade, reopenTask } from '../mutations';
import { duplicateTask } from '../duplicate';
import { computeNotifications } from '../notifications';
import { needsRenumber, renumber, sortOrderBetween } from '../order';
import { nextOccurrence } from '../recurrence';
import { defaultReminderOffset, resolveSettings } from '../settings';
import { effectiveDuration, formatDuration, parseDuration, remainingDuration } from '../duration';
import { dayLoad } from '../dayload';
import { filterView } from '../filter';
import { completedView } from '../completed';
import { deletionGroup, restoreCascade, trashView } from '../trash';
import { purgeSet } from '../purge';
import { instantiateTemplate, templateFromProject } from '../template';
import { localDate } from '../time';
import { dayView, folderCounts, inboxView, projectView, todayView, upcomingView } from '../views';
import { applySyncResponse, type ApplyState, type RecordStamp } from '../../sync/apply';
import { parseSyncResponse, type ServerRecord } from '../../sync/protocol';
import { fillRecord, fillTyped, snapshotFrom } from './fill';

type Raw = Record<string, unknown>;

export interface Adapter {
  run(input: Raw): unknown;
  /** Bereitet `expected` auf (z. B. verkürzte Datensätze auffüllen). Vorgabe: unverändert. */
  expected?(expected: unknown): unknown;
}

const s = (v: unknown): string => v as string;
const n = (v: unknown): number => v as number;
const fillList = (expected: unknown): AppRecord[] => (expected as Raw[]).map(fillTyped);

/** Erzeuger für neue ids im Test: liefert `ids` nacheinander (LOGIC.md 9: `newIds`). */
export function idsFrom(ids: readonly string[]): () => string {
  let i = 0;
  return () => {
    const id = ids[i++];
    if (id === undefined) throw new Error('newIds erschöpft');
    return id;
  };
}

export const ADAPTERS: Record<string, Adapter> = {
  nextOccurrence: {
    run: (i) => nextOccurrence(i.recurrence as Recurrence, s(i.deadlineDate), s(i.completionDate)),
  },
  computeNotifications: {
    run: (i) => computeNotifications(snapshotFrom(i), s(i.now), n(i.horizonDays), s(i.zone)),
  },
  dayLoad: { run: (i) => dayLoad(snapshotFrom(i), s(i.date), s(i.zone)) },
  dayView: { run: (i) => dayView(snapshotFrom(i), s(i.date), s(i.zone)) },
  todayView: { run: (i) => todayView(snapshotFrom(i), s(i.today), s(i.zone)) },
  upcomingView: { run: (i) => upcomingView(snapshotFrom(i), s(i.from), n(i.days), s(i.zone)) },
  inboxView: { run: (i) => inboxView(snapshotFrom(i), s(i.today)) },
  projectView: { run: (i) => projectView(snapshotFrom(i), s(i.projectId)) },
  filterView: { run: (i) => filterView(snapshotFrom(i), i.criteria as FilterCriteria, s(i.today), s(i.now)) },
  completedView: {
    run: (i) => completedView(snapshotFrom(i), s(i.today), s(i.zone), n(i.weekStart), (i.projectFilter as string | null) ?? null),
  },
  templateFromProject: { run: (i) => templateFromProject(snapshotFrom(i), s(i.projectId)) },
  instantiateTemplate: {
    run: (i) =>
      instantiateTemplate(
        i.content,
        s(i.name),
        n(i.projectSortOrder),
        ((i.labels as Raw[] | undefined) ?? []).map((l) => fillRecord<Label>('label', l)),
        s(i.now),
        idsFrom((i.newIds as string[] | undefined) ?? []),
      ),
    expected: fillList,
  },
  completeTask: {
    run: (i) =>
      completeTask(
        fillRecord<Task>('task', i.task as Raw),
        ((i.subtasks as Raw[] | undefined) ?? []).map((t) => fillRecord<Task>('task', t)),
        s(i.now),
        s(i.zone),
        idsFrom((i.newIds as string[] | undefined) ?? []),
      ),
    expected: fillList,
  },
  reopenTask: { run: (i) => reopenTask(fillRecord<Task>('task', i.task as Raw)), expected: fillList },
  deleteCascade: { run: (i) => deleteCascade(snapshotFrom(i), s(i.id)), expected: fillList },
  duplicateTask: {
    run: (i) => duplicateTask(snapshotFrom(i), s(i.id), s(i.now), idsFrom((i.newIds as string[] | undefined) ?? [])),
    expected: fillList,
  },
  deletionGroup: { run: (i) => deletionGroup(snapshotFrom(i), s(i.id)) },
  restoreCascade: { run: (i) => restoreCascade(snapshotFrom(i), s(i.id)), expected: fillList },
  trashView: { run: (i) => trashView(snapshotFrom(i), s(i.now)) },
  // purgeSet.json: Rohfassungen ohne Auffüllen (LOGIC.md 15).
  purgeSet: { run: (i) => purgeSet(i.records as unknown[], s(i.before)) },
  sortOrderBetween: { run: (i) => sortOrderBetween(i.before as number | null, i.after as number | null) },
  needsRenumber: { run: (i) => needsRenumber(i.before as number | null, i.after as number | null) },
  renumber: { run: (i) => renumber(n(i.n)) },
  resolveSettings: {
    run: (i) => {
      const raw = i.settings as Raw | null;
      return resolveSettings(raw === null ? null : fillRecord<Settings>('settings', raw));
    },
  },
  defaultReminderOffset: {
    run: (i) => {
      const raw = i.settings as Raw | null;
      const settings = resolveSettings(raw === null ? null : fillRecord<Settings>('settings', raw));
      return defaultReminderOffset(settings, (i.deadlineDate as string | null) ?? null, (i.deadlineTime as string | null) ?? null);
    },
  },
  parseDuration: { run: (i) => parseDuration(s(i.text)) },
  formatDuration: { run: (i) => formatDuration(n(i.min)) },
  effectiveDuration: { run: (i) => effectiveDuration(snapshotFrom(i), s(i.id)) },
  remainingDuration: { run: (i) => remainingDuration(snapshotFrom(i), s(i.id)) },
  folderCounts: { run: (i) => folderCounts(snapshotFrom(i), s(i.today)) },
  localDate: { run: (i) => localDate(s(i.instant), s(i.zone)) },
  parseRecord: {
    // Sprachneutral verglichen werden nur `status`, bei „unknown“ der `type`, bei „valid“ der Datensatz.
    run: (i) => {
      const r = parseRecord(i.raw);
      if (r.status === 'valid') return { status: 'valid', record: r.record };
      if (r.status === 'unknown') return { status: 'unknown', type: r.type };
      return { status: 'invalid' };
    },
    // LOGIC.md 16: In älteren Fällen fehlt `startDate` im erwarteten Datensatz; es gilt dort `null`.
    // LOGIC.md 21: likewise `doneAt` of a time block (filled in per LOGIC.md 8).
    expected: (e) => {
      const exp = e as { status: string; record?: Raw };
      const rec = exp.record;
      if (exp.status !== 'valid' || rec === undefined) return e;
      if (rec.type === 'task' && !('startDate' in rec)) return { ...exp, record: { ...rec, startDate: null } };
      if (rec.type === 'timeBlock' && !('doneAt' in rec)) return { ...exp, record: { ...rec, doneAt: null } };
      return e;
    },
  },
  mergeRecord: { run: (i) => mergeRecord(i.stored ?? null, i.record as AppRecord) },
  // sync-client.json: Umsetzung in web/src/sync (AP3, AP21). Die Antwort läuft durch dieselbe
  // Prüfung wie im Betrieb; verglichen werden `cursor`, `epoch`, `restart`, `purgedBefore` und
  // `records`. Bei `purge` stehen im Zustand die vollständigen Rohfassungen.
  applySyncResponse: {
    run: (i) => {
      const response = parseSyncResponse(i.response);
      if (!response.ok && response.error !== 'purge') {
        throw new Error('Antwort im Testfall ist keine gültige sync-Antwort');
      }
      const { cursor, epoch, restart, purgedBefore, records } = applySyncResponse(
        i.state as ApplyState<ServerRecord>,
        i.sent as RecordStamp[],
        response,
      );
      return { cursor, epoch, restart, purgedBefore, records };
    },
  },
};
