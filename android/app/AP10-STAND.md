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

## Offen
- Schritt 4: Emulator + Abgleich.

## Probleme
- keine

## Entscheidungen
- Alarm-Identität über Daten-Adresse `todoplaner-alarm://fire/<id>`; id = `r/<key>` bzw. `s/<key>` („Später“).
- Exakte Alarme: `USE_EXACT_ALARM` (ab 33) + `SCHEDULE_EXACT_ALARM` mit `maxSdkVersion=32` (geplant, Schritt 2).
