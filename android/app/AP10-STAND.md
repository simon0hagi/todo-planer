# AP10 Android-Benachrichtigungen – Stand (wird beim Zusammenführen entfernt)

## Fertig
- Schritt 1: Planungslogik in `app/src/main/kotlin/de/todoplaner/app/notify/`
  - `ReminderPlan.kt` (rein): `planAlarms` (≤ 60, 30 Tage, Erinnerungen + „Später“), `alarmsToCancel`,
    `requestCodeFor` (FNV-1a, 31 Bit), `isReminderDue` (Prüfung beim Auslösen), `isSnoozeValid`,
    `isTaskSettledSince`, `obsoleteNotifications`.
  - `NotificationContent.kt` (rein): Titel/Text/Untertext.
  - `NotifyStore.kt`: SharedPreferences `notify_state` (gesetzte Alarm-ids, „Später“, Erlaubnis gefragt).
  - `ReminderAlarms.kt`: setzt/bricht Alarme (setExactAndAllowWhileIdle, Fallback setAndAllowWhileIdle,
    Neuplan-Alarm alle 24 h, RTC ohne Wecken).
  - Tests: `app/src/test/.../notify/` (36 Tests, Robolectric mit ShadowAlarmManager).
  - `app/build.gradle.kts`: `testImplementation(libs.robolectric)` (schon im Katalog), `isIncludeAndroidResources`.

- Schritt 2: `ReminderNotifier` (Kanal „Erinnerungen“, hohe Wichtigkeit, Aktionen Erledigt/Später,
  Antippen öffnet Editor), `ReminderCoordinator` (in `TodoApp.onCreate`, beobachtet Snapshot entprellt
  500 ms, wartet auf LoadState.READY), Empfänger in `ReminderAlarmReceiver.kt` (Alarm, Aktionen,
  System-Ereignisse), Manifest, `TaskActions.completeFromNotification`, Öffnen in `MainActivity`/`AppRoot`,
  Hinweis `reminder_not_yet_active` entfernt. Tests: 47 in `notify/` (alle Module: 597 grün).

- Schritt 3: `NotificationPermissionUi.kt`: POST_NOTIFICATIONS einmalig beim ersten Anlegen einer
  Erinnerung (Editor), Abschnitt „Benachrichtigungen“ in den Einstellungen (aus → „Erlauben“; exakte
  Wecker nicht erlaubt → Sprung in die Systemeinstellung; Akku-Hinweis), Hinweis im Editor unter den
  Erinnerungen, wenn Benachrichtigungen aus sind. Zustand wird bei ON_RESUME neu gelesen.

- Schritt 4 (Emulator API 35, Zone GMT), bisher: Erinnerung A feuert bei weggewischter App
  pünktlich (Alarm 11:45:00.021, Benachrichtigung sichtbar ≤ 11:45:02); Erlaubnis-Dialog beim ersten
  Anlegen; Editor-Hinweis nach „Nicht erlauben“; „Später“ setzt Alarm +1 h und speichert ihn;
  nach `adb reboot` werden Alarme (inkl. „Später“) neu gesetzt, Erinnerung B feuert 11:55:01;
  Antippen öffnet den Editor; Einstellungen-Hinweis aus/an nach `pm revoke`/Erlauben.
  Kopplung mit server/dev auf 8798 ok.

  Doze (force-idle): Erinnerung C 12:10:00.031 ausgelöst, sichtbar ≤ 12:10:03; „Erledigt“ aus der
  Leiste → `completedAt` 12:10:22.713 in der Speicherdatei des Testservers, Benachrichtigung weg.
  „Später“ von 11:45:23 feuerte nach Neustart 12:45:25 (Soll 12:45:23.656). Aufgabe in der App
  erledigt → sichtbare Benachrichtigung entfernt. Danach entkoppelt, Server gestoppt, Emulator beendet.

## Offen
- nichts aus dem Auftrag; nicht geprüft: echte Geräte (Samsung-Akkusparen), Android < 13,
  Fallback ohne exakte Alarme im Gerät (nur Unit-Test), Zeitzonen-/Uhrzeitwechsel im Gerät.

## Probleme
- keine

## Entscheidungen
- Alarm-Identität über Daten-Adresse `todoplaner-alarm://fire/<id>`; id = `r/<key>` bzw. `s/<key>` („Später“).
- Exakte Alarme: `USE_EXACT_ALARM` (ab 33) + `SCHEDULE_EXACT_ALARM` mit `maxSdkVersion=32` (geplant, Schritt 2).
