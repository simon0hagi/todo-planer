/**
 * „Nie zwei Abgleiche gleichzeitig“ – auch nicht über mehrere Tabs desselben Browsers.
 *
 * Mit Web Locks (`navigator.locks`) gilt die Sperre für alle Tabs und Worker derselben Herkunft.
 * Ohne Web Locks gilt sie nur innerhalb dieses Fensters; zwei Tabs könnten dann gleichzeitig
 * abgleichen. Das bleibt folgenlos: Jede Antwort wird in einer Transaktion angewendet und
 * verworfen, wenn sich `cursor`, `epoch` oder Kopplung seit dem Senden geändert haben (engine.ts).
 */

export interface LockManagerLike {
  request(name: string, callback: () => Promise<void>): Promise<unknown>;
}

export type ExclusiveRunner = (task: () => Promise<void>) => Promise<void>;

/** Warteschlangen je Name für den Rückfall ohne Web Locks. */
const localQueues = new Map<string, Promise<void>>();

export function defaultLockManager(): LockManagerLike | null {
  const nav: { locks?: LockManagerLike } | undefined = typeof navigator === 'undefined' ? undefined : navigator;
  return nav?.locks && typeof nav.locks.request === 'function' ? nav.locks : null;
}

export function createExclusiveRunner(name: string, locks: LockManagerLike | null): ExclusiveRunner {
  if (locks) {
    return async (task) => {
      await locks.request(name, task);
    };
  }
  return (task) => {
    const previous = localQueues.get(name) ?? Promise.resolve();
    const run = previous.then(task);
    const settled = run.catch(() => undefined);
    localQueues.set(name, settled);
    void settled.then(() => {
      if (localQueues.get(name) === settled) localQueues.delete(name);
    });
    return run;
  };
}
