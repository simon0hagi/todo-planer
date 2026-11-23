/**
 * Startet das Auslösen von Erinnerungen, solange die Oberfläche läuft. Zeichnet nichts.
 * Ohne Benachrichtigungs-Schnittstelle (nicht unterstützt, keine sichere Verbindung) bleibt es still.
 */
import { useEffect } from 'react';
import type { Id } from '../../core';
import { useDataEnvironment } from '../../app/data/context';
import { navigate, parseHash, withParams } from '../../app/router';
import { useNotifyEnvironment } from './context';
import { NotificationScheduler } from './scheduler';

/** Aufgabe im Editor öffnen, wenn es sie gibt und sie nicht gelöscht ist; die aktuelle Ansicht bleibt. */
export function openTaskFromNotification(exists: (id: Id) => boolean, taskId: Id): boolean {
  if (!exists(taskId)) return false;
  navigate(withParams(parseHash(window.location.hash).path, { edit: taskId }));
  return true;
}

export function NotificationHost() {
  const env = useDataEnvironment();
  const notify = useNotifyEnvironment();

  useEffect(() => notify.watch?.(notify.permission), [notify]);

  useEffect(() => {
    const state = notify.permission.get();
    if (state === 'unsupported' || state === 'insecure') return;
    const { repository, clock } = env;
    const scheduler = new NotificationScheduler({
      repository,
      clock,
      api: notify.api,
      ledger: notify.ledger,
      exclusive: notify.exclusive,
      openTask: (taskId) =>
        openTaskFromNotification(
          (id) => repository.getSnapshot().tasks.some((t) => t.id === id && !t.deleted),
          taskId,
        ),
      focusWindow: () => {
        try {
          window.focus();
        } catch {
          // Manche Browser erlauben das nicht; der Klick holt den Tab dann selbst nach vorn.
        }
      },
    });
    scheduler.start();
    return () => scheduler.stop();
  }, [env, notify]);

  return null;
}
