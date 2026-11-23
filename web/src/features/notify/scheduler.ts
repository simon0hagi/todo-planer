/**
 * Löst Erinnerungen aus, solange die Seite in einem Tab offen ist (kein Service Worker, kein Push).
 *
 * Zeitgeber-Strategie: Browser drosseln Zeitgeber in Hintergrund-Tabs (Chrome nach einigen Minuten
 * auf etwa einmal je Minute) und halten sie im Ruhezustand des Rechners ganz an. Deshalb gibt es
 * drei Anlässe für dieselbe Prüfung `refresh()`:
 * 1. ein Zeitgeber auf die nächste geplante Erinnerung (höchstens 1 h, dann neu),
 * 2. ein regelmäßiger Takt alle 30 s,
 * 3. jede Datenänderung (auch durch Abgleich oder andere Tabs), `visibilitychange`, `focus`, `pageshow`.
 *
 * `refresh()` plant aus den aktuellen Daten (`computeNotifications` ab jetzt, 1 Tag) und merkt sich
 * jede künftige Auslösung. Ist eine gemerkte Auslösung fällig, wird sie aus den aktuellen Daten neu
 * geprüft (`isReminderDue`: noch gültig, ≤ 1 min zu früh, ≤ 12 h zu spät) und dann gezeigt. Was beim
 * Öffnen der Seite schon vorbei war, wurde nie geplant und erscheint nicht (wie Android nach einem
 * Neustart).
 *
 * Doppelte bei mehreren Tabs: Zeigen läuft unter einer Web-Lock-Sperre über alle Tabs; vorher wird
 * in einer geräte-lokalen Merkliste (localStorage) nachgesehen, ob ein Tab diese Auslösung
 * (`key` + Zeitpunkt) schon gezeigt hat. Zusätzlich trägt jede Benachrichtigung `tag = key`, so dass
 * der Browser im schlimmsten Fall die alte ersetzt statt eine zweite zu zeigen.
 */
import type { DataSnapshot, Id, Repository } from '../../core';
import { computeNotifications } from '../../core';
import { instantToMs, msToInstant } from '../../core/time';
import type { Exclusive, NotificationApi, NotificationHandle, ShownLedger } from './browser';
import { describeNotification, isReminderDue, isTaskSettledSince, NOTIFY_LIMITS, occurrenceId } from './logic';

export interface SchedulerTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

/** Zur Laufzeit nachschlagen, damit gefälschte Zeitgeber in Tests greifen. */
export const globalTimers: SchedulerTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>),
};

type Listenable = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export interface SchedulerDeps {
  repository: Pick<Repository, 'getSnapshot' | 'subscribe'>;
  clock: { now(): number; zone: string };
  api: NotificationApi;
  ledger: ShownLedger;
  exclusive: Exclusive;
  /** Klick auf eine Benachrichtigung: Aufgabe öffnen (nur wenn es sie gibt und sie nicht gelöscht ist). */
  openTask(taskId: Id): void;
  /** Fenster nach vorn holen. */
  focusWindow(): void;
  timers?: SchedulerTimers;
  /** Quelle für `visibilitychange` (Vorgabe: `document`). */
  doc?: Listenable | null;
  /** Quelle für `focus`/`pageshow` (Vorgabe: `window`). */
  win?: Listenable | null;
}

interface Planned {
  key: string;
  taskId: Id;
  fireAtMs: number;
}

interface Shown {
  handle: NotificationHandle;
  taskId: Id;
  shownAtMs: number;
}

export class NotificationScheduler {
  private readonly deps: SchedulerDeps;
  private readonly timers: SchedulerTimers;
  /** Künftige Auslösungen, je `occurrenceId`. */
  private readonly planned = new Map<string, Planned>();
  /** Von diesem Tab gezeigte, noch offene Benachrichtigungen, je `key`. */
  private readonly open = new Map<string, Shown>();
  private timer: unknown = null;
  private interval: unknown = null;
  private cleanup: (() => void)[] = [];
  private running = false;

  constructor(deps: SchedulerDeps) {
    this.deps = deps;
    this.timers = deps.timers ?? globalTimers;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.cleanup.push(this.deps.repository.subscribe(() => this.onDataChange()));
    const wake = () => this.refresh();
    const doc = this.deps.doc === undefined ? (typeof document === 'undefined' ? null : document) : this.deps.doc;
    const win = this.deps.win === undefined ? (typeof window === 'undefined' ? null : window) : this.deps.win;
    if (doc) {
      doc.addEventListener('visibilitychange', wake);
      this.cleanup.push(() => doc.removeEventListener('visibilitychange', wake));
    }
    if (win) {
      for (const type of ['focus', 'pageshow', 'online'] as const) {
        win.addEventListener(type, wake);
        this.cleanup.push(() => win.removeEventListener(type, wake));
      }
    }
    this.interval = this.timers.setInterval(wake, NOTIFY_LIMITS.CHECK_INTERVAL_MS);
    this.refresh();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    for (const c of this.cleanup.splice(0)) c();
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    if (this.interval !== null) this.timers.clearInterval(this.interval);
    this.timer = null;
    this.interval = null;
    this.planned.clear();
  }

  /** Für Tests und Anzeige: wie viele Auslösungen gerade gemerkt sind. */
  get plannedCount(): number {
    return this.planned.size;
  }

  private onDataChange(): void {
    this.closeObsolete(this.deps.repository.getSnapshot());
    this.refresh();
  }

  /** Planen, Fälliges zeigen, Zeitgeber auf die nächste Auslösung stellen. */
  refresh(): void {
    if (!this.running) return;
    const { clock } = this.deps;
    const now = clock.now();
    const data = this.deps.repository.getSnapshot();

    for (const e of computeNotifications(data, msToInstant(now), NOTIFY_LIMITS.HORIZON_DAYS, clock.zone)) {
      const fireAtMs = instantToMs(e.fireAt);
      const id = occurrenceId(e.key, fireAtMs);
      if (!this.planned.has(id)) this.planned.set(id, { key: e.key, taskId: e.taskId, fireAtMs });
    }

    const due: Planned[] = [];
    for (const [id, p] of this.planned) {
      if (p.fireAtMs > now + NOTIFY_LIMITS.DUE_SLACK_MS) continue;
      // Fällig: in jedem Fall aus der Planung nehmen; gezeigt wird nur, was noch gilt.
      this.planned.delete(id);
      if (isReminderDue(data, p.key, p.fireAtMs, now, clock.zone)) due.push(p);
    }
    if (due.length > 0) {
      due.sort((a, b) => a.fireAtMs - b.fireAtMs);
      void this.showAll(due);
    }
    this.armTimer(now);
  }

  private armTimer(now: number): void {
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    this.timer = null;
    let next = Infinity;
    for (const p of this.planned.values()) next = Math.min(next, p.fireAtMs);
    if (!Number.isFinite(next)) return;
    const delay = Math.min(Math.max(0, next - now), NOTIFY_LIMITS.MAX_TIMER_MS);
    this.timer = this.timers.setTimeout(() => {
      this.timer = null;
      this.refresh();
    }, delay);
  }

  private async showAll(items: Planned[]): Promise<void> {
    try {
      await this.deps.exclusive(() => {
        if (!this.running) return;
        const { api, ledger, clock } = this.deps;
        if (api.permission() !== 'granted') return;
        const now = clock.now();
        // Unter der Sperre noch einmal mit den neuesten Daten prüfen (Warten auf andere Tabs).
        const data = this.deps.repository.getSnapshot();
        for (const p of items) {
          const id = occurrenceId(p.key, p.fireAtMs);
          if (ledger.has(id)) continue;
          if (!isReminderDue(data, p.key, p.fireAtMs, now, clock.zone)) continue;
          ledger.add(id, p.fireAtMs, now);
          this.show(data, p, now);
        }
      });
    } catch {
      // Sperre oder Speicher streiken: diese Auslösung entfällt, die nächsten laufen normal.
    }
  }

  private show(data: DataSnapshot, p: Planned, now: number): void {
    const content = describeNotification(data, p.key, p.taskId, now, this.deps.clock.zone);
    if (content === null) return;
    let handle: NotificationHandle;
    try {
      handle = this.deps.api.show(content.title, { body: content.body, tag: p.key });
    } catch {
      // Z. B. Chrome auf Android: dort gehen Benachrichtigungen nur über einen Service Worker.
      return;
    }
    const entry: Shown = { handle, taskId: p.taskId, shownAtMs: now };
    this.open.set(p.key, entry);
    handle.onclick = () => {
      this.deps.focusWindow();
      handle.close();
      this.deps.openTask(p.taskId);
    };
    handle.onclose = () => {
      if (this.open.get(p.key) === entry) this.open.delete(p.key);
    };
  }

  /** Benachrichtigungen erledigter oder gelöschter Aufgaben schließen (nur die dieses Tabs). */
  private closeObsolete(data: DataSnapshot): void {
    for (const [key, entry] of this.open) {
      if (!isTaskSettledSince(data, entry.taskId, entry.shownAtMs)) continue;
      this.open.delete(key);
      try {
        entry.handle.close();
      } catch {
        // Schon geschlossen.
      }
    }
  }
}
