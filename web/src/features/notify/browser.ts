/**
 * Anbindung an den Browser: `Notification`-Schnittstelle, Zustand der Erlaubnis, geräte-lokale
 * Merkliste schon gezeigter Erinnerungen und Sperre über alle Tabs. Alles hinter kleinen
 * Schnittstellen, damit Tests eine nachgebildete Fassung einsetzen können.
 */
import { NOTIFY_LIMITS } from './logic';

/** Zustand der Erlaubnis, um die Fälle erweitert, in denen es gar nicht geht. */
export type NotifyPermission = 'granted' | 'denied' | 'default' | 'unsupported' | 'insecure';

export interface NotificationHandle {
  close(): void;
  onclick: ((event: Event) => void) | null;
  onclose: ((event: Event) => void) | null;
}

export interface ShowOptions {
  body: string;
  /** Je Erinnerung (`key`) höchstens eine Benachrichtigung: gleiche Kennung ersetzt die alte. */
  tag: string;
}

export interface NotificationApi {
  permission(): NotifyPermission;
  /** Muss direkt aus einer Nutzeraktion heraus aufgerufen werden (Firefox verlangt das). */
  request(): Promise<NotifyPermission>;
  /** Zeigt eine Benachrichtigung; wirft, wenn der Browser es ablehnt. */
  show(title: string, options: ShowOptions): NotificationHandle;
}

interface NotificationCtor {
  readonly permission: NotificationPermission;
  requestPermission(callback?: (p: NotificationPermission) => void): Promise<NotificationPermission> | undefined;
  new (title: string, options?: NotificationOptions): Notification;
}

type WindowLike = { isSecureContext?: boolean; Notification?: NotificationCtor };

export function browserNotificationApi(win: WindowLike = window as unknown as WindowLike): NotificationApi {
  const ctor = (): NotificationCtor | undefined => (typeof win.Notification === 'function' ? win.Notification : undefined);
  const permission = (): NotifyPermission => {
    if (win.isSecureContext === false) return 'insecure';
    const N = ctor();
    if (!N) return 'unsupported';
    const p = N.permission;
    return p === 'granted' || p === 'denied' ? p : 'default';
  };
  return {
    permission,
    request() {
      const N = ctor();
      if (!N || permission() !== 'default') return Promise.resolve(permission());
      return new Promise<NotifyPermission>((resolve) => {
        const done = () => resolve(permission());
        try {
          // Ältere Browser kennen nur die Rückruf-Form; neuere liefern eine Zusage.
          const result = N.requestPermission(done);
          if (result && typeof result.then === 'function') result.then(done, done);
        } catch {
          done();
        }
      });
    },
    show(title, options) {
      const N = ctor();
      if (!N) throw new Error('Notification fehlt');
      return new N(title, { body: options.body, tag: options.tag, lang: 'de' });
    },
  };
}

// ---------------------------------------------------------------------------

/** Beobachtbarer Zustand der Erlaubnis (für `useSyncExternalStore`). */
export interface PermissionStore {
  get(): NotifyPermission;
  subscribe(listener: () => void): () => void;
  /** Neu lesen, z. B. nach `request` oder wenn der Tab wieder sichtbar wird. */
  refresh(): void;
}

export function createPermissionStore(api: NotificationApi): PermissionStore {
  let value = api.permission();
  const listeners = new Set<() => void>();
  const refresh = () => {
    const next = api.permission();
    if (next === value) return;
    value = next;
    for (const l of [...listeners]) l();
  };
  return {
    get: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
  };
}

/**
 * Hält den Zustand aktuell, wenn die Erlaubnis außerhalb der Seite geändert wird (Website-
 * Einstellungen des Browsers): beim Sichtbarwerden, bei Fokus und – wo es das gibt – über
 * `navigator.permissions`. Rückgabe: abmelden.
 */
export function watchPermission(store: PermissionStore): () => void {
  const refresh = () => store.refresh();
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  let status: PermissionStatus | null = null;
  let alive = true;
  try {
    void navigator.permissions?.query({ name: 'notifications' }).then(
      (s) => {
        if (!alive) return;
        status = s;
        s.addEventListener('change', refresh);
      },
      () => undefined,
    );
  } catch {
    // Ohne Permissions-API reichen Sichtbarwerden und Fokus.
  }
  return () => {
    alive = false;
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('focus', refresh);
    status?.removeEventListener('change', refresh);
  };
}

// ---------------------------------------------------------------------------

/** Kleiner Schlüssel-Wert-Speicher (Ausschnitt aus `Storage`), damit Tests ihn ersetzen können. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const ASKED_KEY = 'todo-planer.notify.asked';

/** „Schon einmal von selbst gefragt“ – je Gerät, damit die Abfrage beim ersten Anlegen nur einmal kommt. */
export interface AskedFlag {
  get(): boolean;
  set(): void;
}

export function createAskedFlag(storage: KeyValueStorage | null): AskedFlag {
  let memory = false;
  return {
    get() {
      if (memory) return true;
      try {
        return storage?.getItem(ASKED_KEY) === '1';
      } catch {
        return false;
      }
    },
    set() {
      memory = true;
      try {
        storage?.setItem(ASKED_KEY, '1');
      } catch {
        // Dann gilt es bis zum Neuladen.
      }
    },
  };
}

// ---------------------------------------------------------------------------

const LEDGER_KEY = 'todo-planer.notify.shown';
const LEDGER_MAX = 500;

/**
 * Geräte-lokale Merkliste schon gezeigter Auslösungen (`occurrenceId` → Zeitpunkt in ms), geteilt
 * von allen Tabs derselben Herkunft. Verhindert, dass zwei offene Tabs dieselbe Erinnerung zeigen.
 */
export interface ShownLedger {
  has(id: string): boolean;
  add(id: string, fireAtMs: number, nowMs: number): void;
}

export function createLedger(storage: KeyValueStorage | null): ShownLedger {
  // Rückfall, wenn der Speicher fehlt oder streikt: wenigstens dieser Tab wiederholt nichts.
  const memory = new Map<string, number>();

  const read = (): Map<string, number> => {
    const result = new Map<string, number>();
    try {
      const raw = storage?.getItem(LEDGER_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === 'number' && Number.isFinite(v)) result.set(k, v);
        }
      }
    } catch {
      // Unlesbar → leer; alte Einträge verfallen ohnehin.
    }
    return result;
  };

  return {
    has(id) {
      return memory.has(id) || read().has(id);
    },
    add(id, fireAtMs, nowMs) {
      memory.set(id, fireAtMs);
      const entries = read();
      entries.set(id, fireAtMs);
      // Aufräumen: Was älter ist als die Merkdauer, kann ohnehin nicht mehr ausgelöst werden.
      const keep = [...entries].filter(([, ms]) => ms >= nowMs - NOTIFY_LIMITS.LEDGER_KEEP_MS);
      keep.sort((a, b) => b[1] - a[1]);
      for (const [k, ms] of memory) if (ms < nowMs - NOTIFY_LIMITS.LEDGER_KEEP_MS) memory.delete(k);
      try {
        storage?.setItem(LEDGER_KEY, JSON.stringify(Object.fromEntries(keep.slice(0, LEDGER_MAX))));
      } catch {
        // Speicher voll oder gesperrt: nur der Schutz über mehrere Tabs fehlt dann.
      }
    },
  };
}

// ---------------------------------------------------------------------------

/** Führt `task` exklusiv über alle Tabs aus (Web Locks); ohne Web Locks direkt. */
export type Exclusive = (task: () => void | Promise<void>) => Promise<void>;

interface LocksLike {
  request(name: string, callback: () => Promise<void>): Promise<unknown>;
}

export function browserExclusive(name = 'todo-planer.notify'): Exclusive {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LocksLike });
  const locks = nav?.locks && typeof nav.locks.request === 'function' ? nav.locks : null;
  if (!locks) return async (task) => task();
  return async (task) => {
    await locks.request(name, async () => task());
  };
}
