# AP11 Web-Benachrichtigungen – Stand

## Fertig
- `src/features/notify/logic.ts`: Grenzen (1 min zu früh, 12 h zu spät, Takt 30 s), `isReminderDue`,
  `isTaskSettledSince`, `describeNotification` (Inhalt wie Android).
- `src/features/notify/browser.ts`: `Notification`-Anbindung mit Zuständen erlaubt/offen/blockiert/
  nicht unterstützt/keine sichere Verbindung, Erlaubnis-Speicher, Merker „schon gefragt“,
  geräte-lokale Merkliste gezeigter Auslösungen (localStorage), Web-Lock-Sperre.
- `src/features/notify/scheduler.ts`: Planen über `computeNotifications`, Zeitgeber + 30-s-Takt +
  `visibilitychange`/`focus`/`pageshow`, Neuprüfung beim Auslösen, Schließen bei erledigt/gelöscht,
  Klick öffnet die Aufgabe.
- `src/features/notify/NotificationHost.tsx` (in `App.tsx` eingehängt), `PermissionUi.tsx`
  (Einstellungen-Abschnitt, Editor-Hinweis), `context.tsx` (Provider, Hooks, Einmal-Abfrage).
- Editor: „Erinnerung hinzufügen“ fragt einmal je Gerät; Hinweis mit „Erlauben“ unter den Erinnerungen.
- Tests: `logic.test.ts`, `scheduler.test.ts`, `permission.test.tsx` (51 neue, gesamt 630).

## Als Nächstes
- Prüfung im eingebauten Browser-Fenster (Port 5181, Eintrag `todo-planer-web-ap11`).
- Echter Test in Firefox macht der Nutzer.
