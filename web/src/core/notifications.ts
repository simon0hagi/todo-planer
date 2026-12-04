/** Erinnerungen – LOGIC.md Abschnitt 3. */
import type { DataSnapshot, Instant, NotificationEntry, TimeBlock } from './model';
import { compareNumber, compareText } from './order';
import { resolveSettings } from './settings';
import { instantToMs, localToMs, msToInstant } from './time';
import { indexTasks, isOpen } from './views';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/**
 * Anstehende Benachrichtigungen mit `now < fireAt ≤ now + horizonDays × 24 h`,
 * sortiert nach `fireAt`, dann `key`.
 *
 * Berücksichtigt nur nicht gelöschte Erinnerungen, deren Aufgabe existiert und offen ist.
 * Unvollständige Erinnerungen (z. B. `absolute` ohne `at`, relative Art ohne `offsetMin`)
 * ergeben keinen Eintrag.
 */
export function computeNotifications(
  data: DataSnapshot,
  now: Instant,
  horizonDays: number,
  zone: string,
): NotificationEntry[] {
  const nowMs = instantToMs(now);
  const endMs = nowMs + horizonDays * MS_PER_DAY;
  const tasks = indexTasks(data.tasks);
  const { defaultReminderTime } = resolveSettings(data.settings);
  const blocksByTask = new Map<string, TimeBlock[]>();
  for (const b of data.timeBlocks) {
    if (b.deleted) continue;
    const list = blocksByTask.get(b.taskId);
    if (list) list.push(b);
    else blocksByTask.set(b.taskId, [b]);
  }

  const found: { key: string; taskId: string; ms: number }[] = [];
  const add = (key: string, taskId: string, ms: number): void => {
    if (Number.isFinite(ms) && ms > nowMs && ms <= endMs) found.push({ key, taskId, ms });
  };

  for (const r of data.reminders) {
    if (r.deleted) continue;
    const task = tasks.get(r.taskId);
    if (task === undefined || !isOpen(task)) continue;

    switch (r.kind) {
      case 'absolute':
        if (r.at !== null) add(r.id, task.id, instantToMs(r.at));
        break;

      case 'beforeDeadline':
        if (r.offsetMin === null || task.deadlineDate === null) break;
        add(
          r.id,
          task.id,
          localToMs(task.deadlineDate, task.deadlineTime ?? defaultReminderTime, zone) - r.offsetMin * MS_PER_MINUTE,
        );
        break;

      case 'beforeBlock':
        if (r.offsetMin === null) break;
        for (const b of blocksByTask.get(task.id) ?? []) {
          // LOGIC.md 21: no reminder for a checked-off block.
          if (b.doneAt != null) continue;
          add(`${r.id}:${b.id}`, task.id, instantToMs(b.startAt) - r.offsetMin * MS_PER_MINUTE);
        }
        break;

      default:
        // Unbekannte Art (neuere App-Version) – ignorieren.
        break;
    }
  }

  found.sort((a, b) => compareNumber(a.ms, b.ms) || compareText(a.key, b.key));
  return found.map((f) => ({ key: f.key, taskId: f.taskId, fireAt: msToInstant(f.ms) }));
}
