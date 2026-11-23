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
- Geprüft im eingebauten Browser-Fenster (Vite aus dem Worktree, Port 5181). Das Fenster meldet
  `Notification.permission = "denied"` und lässt sich nicht erlauben; deshalb wurde `window.Notification`
  per Skript durch eine mitschreibende Fassung ersetzt. Belegt: Einmal-Abfrage aus dem Klick,
  pünktliches Auslösen (≤ 20 ms), nur ein Tab von zwei zeigt, verschobene Erinnerung erscheint neu,
  Klick öffnet die Aufgabe, Erledigen im anderen Tab und Löschen schließen sie, Einstellungen zeigen
  „Blockiert“ bzw. „Noch nicht erlaubt“.

## Offen
- Echter Test in Firefox (Hintergrund-Tab, echte Systembenachrichtigung) macht der Nutzer.
- Das eingebaute Fenster meldet Hintergrund-Tabs als `visible`; Drosselung und Ruhezustand sind nur in
  den Unit-Tests belegt.
