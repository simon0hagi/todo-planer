/**
 * Reine Regeln für Browser-Benachrichtigungen (AP11), ohne Browser-Schnittstellen, damit alles in
 * Vitest prüfbar ist. Quelle der Erinnerungszeiten ist allein `computeNotifications`
 * (LOGIC.md 3); die Grenzen folgen UI-LEITFADEN „Festlegungen nach AP10“.
 */
import { computeNotifications, localDate, type DataSnapshot, type Id } from '../../core';
import { instantToMs, msToInstant } from '../../core/time';
import { formatDeadline, formatInstant, formatTimeOfInstant } from '../shared/format';
import { currentLanguage, type Language } from '../../app/i18n/language';
import { texts } from '../../app/i18n';

export const NOTIFY_LIMITS = {
  /** So viel zu früh darf eine Erinnerung erscheinen (Zeitgeber kommt etwas zu früh). */
  EARLY_TOLERANCE_MS: 60_000,
  /** Länger überfällige Erinnerungen (Tab gedrosselt, Rechner im Ruhezustand) gelten als verpasst. */
  MAX_LATENESS_MS: 12 * 60 * 60_000,
  /** Regelmäßige Prüfung zusätzlich zum Zeitgeber, weil Hintergrund-Tabs gedrosselt werden. */
  CHECK_INTERVAL_MS: 30_000,
  /** Vorausschau für `computeNotifications`; rollt mit jeder Prüfung weiter. */
  HORIZON_DAYS: 1,
  /** Längster einzelner Zeitgeber; danach wird ohnehin neu geplant. */
  MAX_TIMER_MS: 60 * 60_000,
  /**
   * Eine geplante Erinnerung gilt als fällig, wenn ihr Zeitpunkt höchstens so weit in der Zukunft
   * liegt (Zeitgeber und `Date.now()` laufen nicht exakt gleich).
   */
  DUE_SLACK_MS: 1_000,
  /** So lange merkt sich das Gerät, dass eine Erinnerung schon angezeigt wurde (> MAX_LATENESS). */
  LEDGER_KEEP_MS: 24 * 60 * 60_000,
} as const;

/** Eindeutige Kennung einer Auslösung: dieselbe Erinnerung zu einem anderen Zeitpunkt ist eine neue. */
export function occurrenceId(key: string, fireAtMs: number): string {
  return JSON.stringify([key, fireAtMs]);
}

/**
 * Gilt die Erinnerung `key` mit Zeitpunkt `fireAtMs` um `nowMs` noch? Neu gerechnet aus dem
 * aktuellen Bestand: Aufgabe offen, Erinnerung (und ggf. Zeitblock) nicht gelöscht, Zeitpunkt
 * unverändert, höchstens 1 min in der Zukunft und höchstens 12 h zurück (beide Grenzen gelten).
 */
export function isReminderDue(data: DataSnapshot, key: string, fireAtMs: number, nowMs: number, zone: string): boolean {
  const from = nowMs - NOTIFY_LIMITS.MAX_LATENESS_MS;
  const until = nowMs + NOTIFY_LIMITS.EARLY_TOLERANCE_MS;
  if (!Number.isFinite(fireAtMs) || fireAtMs < from || fireAtMs > until) return false;
  // `computeNotifications` behält nur `jetzt < fireAt`; 1 ms davor beginnen, damit genau 12 h noch zählt.
  // Ein Tag Vorausschau ab `from` reicht über `until` hinaus (12 h + 1 min < 24 h).
  return computeNotifications(data, msToInstant(from - 1), 1, zone).some(
    (e) => e.key === key && instantToMs(e.fireAt) === fireAtMs,
  );
}

/**
 * Ist die Aufgabe seit `sinceMs` erledigt im Sinne der Benachrichtigungen? Wahr, wenn es sie nicht
 * (mehr) gibt, sie gelöscht oder erledigt ist oder – bei Wiederholungen, die offen bleiben – seit
 * `sinceMs` ein `completion`-Eintrag dazugekommen ist.
 */
export function isTaskSettledSince(data: DataSnapshot, taskId: Id, sinceMs: number): boolean {
  const task = data.tasks.find((t) => t.id === taskId);
  if (task === undefined || task.deleted || task.completedAt !== null) return true;
  return data.completions.some((c) => !c.deleted && c.taskId === taskId && instantToMs(c.completedAt) >= sinceMs);
}

export interface NotificationContent {
  title: string;
  body: string;
}

/**
 * Inhalt wie auf Android: Titel = Aufgabentitel; erste Zeile Zeitblock („Zeitblock: Heute
 * 14:00–15:00“), sonst Deadline („Deadline: Morgen 14:30“); zweite Zeile Projekt bzw. „Eingang“.
 * `null`, wenn es die Aufgabe nicht (mehr) gibt.
 */
export function describeNotification(
  data: DataSnapshot,
  key: string,
  taskId: Id,
  nowMs: number,
  zone: string,
  lang: Language = currentLanguage(),
): NotificationContent | null {
  const task = data.tasks.find((t) => t.id === taskId && !t.deleted);
  if (task === undefined) return null;
  const tx = texts(lang);
  const today = localDate(msToInstant(nowMs), zone);
  const project = task.projectId === null ? undefined : data.projects.find((p) => p.id === task.projectId && !p.deleted);
  const projectName = project?.name ?? tx.nav.inbox;

  const colon = key.indexOf(':');
  const blockId = colon === -1 ? '' : key.slice(colon + 1);
  const block = blockId === '' ? undefined : data.timeBlocks.find((b) => b.id === blockId && !b.deleted && b.taskId === taskId);

  let text: string | null = null;
  if (block) {
    text = tx.notify.timeBlock(`${formatInstant(block.startAt, today, zone, lang)}–${formatTimeOfInstant(block.endAt, zone)}`);
  } else if (task.deadlineDate !== null) {
    text = tx.notify.deadline(formatDeadline(task.deadlineDate, task.deadlineTime, today, lang));
  }
  return { title: task.title, body: text === null ? projectName : `${text}\n${projectName}` };
}
