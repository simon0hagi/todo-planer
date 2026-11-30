/** Tagesauslastung – LOGIC.md Abschnitt 10 (O2). */
import type { DataSnapshot, LocalDate } from './model';
import { resolveSettings } from './settings';
import { addDays, localToMs } from './time';

const MS_PER_MIN = 60_000;

export interface DayLoad {
  /** Verplante Minuten am lokalen Tag (Überlappung aller gültigen Blöcke, abgerundet). */
  plannedMin: number;
  /** `dailyCapacityMin` aus den Einstellungen. */
  capacityMin: number;
  /** `capacityMin > 0` und `plannedMin > capacityMin`. */
  over: boolean;
}

/**
 * Summe der Überlappung aller gültigen Zeitblöcke mit dem lokalen Tag `d` (in Millisekunden
 * addiert, dann einmal auf ganze Minuten abgerundet), Tageskapazität und Überbuchung.
 */
export function dayLoad(data: DataSnapshot, d: LocalDate, zone: string): DayLoad {
  const dayStart = localToMs(d, '00:00', zone);
  const dayEnd = localToMs(addDays(d, 1), '00:00', zone);
  const liveIds = new Set<string>();
  for (const t of data.tasks) if (!t.deleted) liveIds.add(t.id);
  let sumMs = 0;
  for (const b of data.timeBlocks) {
    if (b.deleted || !liveIds.has(b.taskId)) continue;
    const start = Date.parse(b.startAt);
    const end = Date.parse(b.endAt);
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) continue;
    const overlap = Math.min(end, dayEnd) - Math.max(start, dayStart);
    if (overlap > 0) sumMs += overlap;
  }
  const plannedMin = Math.floor(sumMs / MS_PER_MIN);
  const capacityMin = resolveSettings(data.settings).dailyCapacityMin;
  return { plannedMin, capacityMin, over: capacityMin > 0 && plannedMin > capacityMin };
}
