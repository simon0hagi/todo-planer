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

## Offen
- Schritt 2: Empfänger (Alarm, Aktionen, System-Ereignisse), Benachrichtigung, Kanal, Koordinator in
  `TodoApp`, Manifest, `TaskActions.completeFromNotification`, Öffnen der Aufgabe in `MainActivity`.
- Schritt 3: Berechtigungen (POST_NOTIFICATIONS beim ersten Anlegen einer Erinnerung, Hinweise in
  Einstellungen/Editor), `reminder_not_yet_active` entfernen.
- Schritt 4: Emulator + Abgleich.

## Probleme
- keine

## Entscheidungen
- Alarm-Identität über Daten-Adresse `todoplaner-alarm://fire/<id>`; id = `r/<key>` bzw. `s/<key>` („Später“).
- Exakte Alarme: `USE_EXACT_ALARM` (ab 33) + `SCHEDULE_EXACT_ALARM` mit `maxSdkVersion=32` (geplant, Schritt 2).
