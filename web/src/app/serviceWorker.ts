/**
 * Anmeldung des Service Workers und Erkennen neuer Versionen (docs/OPERATIONS.md).
 *
 * Ein neuer Worker wartet, bis der Nutzer in der Leiste „Neue Version verfügbar“ auf „Neu laden“
 * tippt. Erst dann `skipWaiting` und genau einmal neu laden. Ohne Klick bleibt die alte Version bis
 * zum nächsten Start aktiv; die Seite lädt nie von selbst neu.
 */

type Listener = () => void;

let waiting: ServiceWorker | null = null;
const listeners = new Set<Listener>();

function setWaiting(worker: ServiceWorker | null) {
  if (waiting === worker) return;
  waiting = worker;
  for (const listener of listeners) listener();
}

/** Für `useSyncExternalStore`. */
export function subscribeUpdate(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Wartender neuer Worker oder `null`. */
export function getWaitingWorker(): ServiceWorker | null {
  return waiting;
}

/** Beobachtet eine Anmeldung: meldet einen wartenden Worker, wenn schon einer aktiv ist. */
export function trackRegistration(reg: ServiceWorkerRegistration): void {
  // Beim allerersten Einrichten gibt es noch keinen aktiven Worker: dann keine Leiste.
  if (reg.waiting && reg.active) setWaiting(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && reg.active) setWaiting(worker);
    });
  });
}

/**
 * Meldet `/sw.js` an. Nur im Produktionsbau aufrufen (main.tsx prüft `import.meta.env.PROD`).
 * Fehler (z. B. Server aus beim Prüfen auf Updates) bleiben folgenlos: Die App läuft weiter.
 */
export async function registerServiceWorker(
  container: ServiceWorkerContainer | undefined,
  doc: Document = document,
): Promise<ServiceWorkerRegistration | null> {
  if (!container) return null;
  try {
    const reg = await container.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    trackRegistration(reg);
    // Beim Zurückkehren in den Tab nach einer neuen Version sehen (der Server läuft evtl. gerade).
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState === 'visible') reg.update().catch(() => {});
    });
    return reg;
  } catch {
    return null;
  }
}

/** „Neu laden“: wartenden Worker aktivieren und danach genau einmal neu laden. */
export function applyUpdate(container: ServiceWorkerContainer, reload: () => void): void {
  const worker = waiting;
  if (!worker) return;
  let done = false;
  container.addEventListener('controllerchange', () => {
    if (done) return;
    done = true;
    reload();
  });
  worker.postMessage('skipWaiting');
}

/** Nur für Tests. */
export function resetUpdateStateForTests(): void {
  waiting = null;
  listeners.clear();
}
