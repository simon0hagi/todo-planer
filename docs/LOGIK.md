# Logik

Gilt gleichlautend für `web/src/core/` (TypeScript) und `android/core/` (Kotlin). Beide
Umsetzungen müssen alle Fälle in `spec/vectors/` bestehen. Die Logik ist rein: keine Uhr, kein
Netz, keine Datenbank – „jetzt“, „heute“ und die Zeitzone werden immer übergeben.

Begriffe: **offen** = `deleted` ist `false` und `completedAt` ist `null`. **Sichtbar** = offen
und, falls Unteraufgabe, die Elternaufgabe existiert und ist offen.

## 1. Wiederholung: `nextOccurrence(recurrence, deadlineDate, completionDate) → Datum`

`D` = bisherige Deadline, `C` = Tag der Erledigung (lokal), `T` = der spätere von beiden.

**`basis: "completion"`** – gerechnet wird ab `C`; `weekdays` und `monthDay` werden ignoriert:

| `freq` | Ergebnis |
|---|---|
| `daily` | `C` + `interval` Tage |
| `weekly` | `C` + 7 × `interval` Tage |
| `monthly` | `C` + `interval` Monate, Tag auf Monatslänge gekürzt |
| `yearly` | `C` + `interval` Jahre (29.02. → 28.02.) |

**`basis: "deadline"`** – Ergebnis ist der früheste Termin des Rhythmus, der **nach `T`** liegt:

| `freq` | Termine des Rhythmus |
|---|---|
| `daily` | `D` + k × `interval` Tage, k ≥ 1 |
| `weekly` | Wochen: die Woche von `D` (Montag als Wochenanfang) und jede `interval`-te danach. Tage: `weekdays`; ist die Liste leer, der Wochentag von `D` |
| `monthly` | Monate: der Monat von `D` und jeder `interval`-te danach. Tag: `monthDay`, sonst der Tag von `D`; auf Monatslänge gekürzt |
| `yearly` | Jahre: das Jahr von `D` und jedes `interval`-te danach. Monat von `D`; Tag wie bei `monthly` |

Folgen: Wer eine überfällige tägliche Aufgabe heute abhakt, bekommt sie morgen wieder (nicht
heute noch einmal). Wer vorzeitig abhakt, überspringt nichts.

## 2. Erledigen und Wiederöffnen

`completeTask(aufgabe, unteraufgaben, jetzt, zone)` liefert die geänderten Datensätze:

- **Ohne Wiederholung:** `completedAt = jetzt`; alle offenen Unteraufgaben ebenfalls.
- **Mit Wiederholung:** `deadlineDate = nextOccurrence(…, C = lokales Datum von jetzt)`;
  `completedAt` bleibt `null`; `deadlineTime` bleibt; alle Unteraufgaben werden wieder geöffnet
  (`completedAt = null`); zusätzlich ein neuer `completion`-Datensatz mit der bisherigen Deadline.
- Erledigen einer Unteraufgabe betrifft nur sie selbst.

`reopenTask` setzt `completedAt = null` nur bei der Aufgabe selbst.

„Rückgängig“ (S7) stellt die Datensätze im Zustand vor der Aktion wieder her (mit neuem
`updatedAt`) und markiert einen dabei entstandenen `completion`-Datensatz als gelöscht.

## 3. Erinnerungen: `computeNotifications(daten, jetzt, horizontTage, zone) → Liste`

`daten` = Aufgaben, Erinnerungen, Zeitblöcke, Einstellungen. Ergebnis: Einträge
`{ key, taskId, fireAt }`, sortiert nach `fireAt`, dann `key`.

Berücksichtigt werden nur nicht gelöschte Erinnerungen, deren Aufgabe existiert und offen ist.

| `kind` | `fireAt` | `key` |
|---|---|---|
| `absolute` | `at` | id der Erinnerung |
| `beforeDeadline` | Deadline-Zeitpunkt − `offsetMin`. Deadline-Zeitpunkt = `deadlineDate` um `deadlineTime` (fehlt sie: `defaultReminderTime`) in `zone`. Ohne `deadlineDate` kein Eintrag | id der Erinnerung |
| `beforeBlock` | je nicht gelöschtem Zeitblock der Aufgabe: `startAt` − `offsetMin` | id der Erinnerung + `:` + id des Blocks |

Behalten werden nur Einträge mit `jetzt < fireAt ≤ jetzt + horizontTage × 24 h`.

Sommerzeit: Gibt es die lokale Uhrzeit nicht (Frühjahr), gilt die um die Lücke spätere Zeit. Gibt
es sie doppelt (Herbst), gilt die erste. Das ist das Standardverhalten von `java.time`
(`LocalDateTime.atZone`) und von `Temporal` (`disambiguation: "compatible"`).

## 4. Ansichten

Alle Ansichten liefern ids sichtbarer Aufgaben. Ein Zeitblock „liegt am Tag d“, wenn das lokale
Datum seines `startAt` in `zone` gleich d ist; gelöschte Blöcke zählen nicht.

**`dayView(daten, d, zone)`** – Aufgaben, deren `deadlineDate` = d ist **oder** die einen Zeitblock
am Tag d haben. Sortierung:

1. Uhrzeit aufsteigend, ohne Uhrzeit zuletzt. Uhrzeit = frühester Blockbeginn an d (lokal),
   sonst `deadlineTime` (nur wenn `deadlineDate` = d), sonst keine.
2. `priority` aufsteigend (1 zuerst)
3. `sortOrder` aufsteigend
4. `id` aufsteigend

**`todayView(daten, heute, zone)`** → `{ overdue, today }`

- `overdue`: `deadlineDate` < heute. Sortierung: `deadlineDate`, dann `priority`, `sortOrder`, `id`.
- `today`: `dayView(heute)` ohne die Aufgaben aus `overdue`.

**`upcomingView(daten, von, tage, zone)`** → Liste `{ date, taskIds }` für `tage` aufeinander
folgende Tage ab `von`, je `dayView`. Leere Tage sind enthalten. Eine Aufgabe kann an mehreren
Tagen erscheinen (Deadline an einem, Block an einem anderen). Eine Überfällig-Liste gibt es hier
nicht; eine überfällige Aufgabe erscheint nur an Tagen, an denen sie einen Zeitblock hat.

**`inboxView(daten)`** – sichtbare Aufgaben mit `projectId: null` oder unbekanntem/gelöschtem
Projekt, ohne Unteraufgaben, sortiert nach `sortOrder`, `id`.

**`projectView(daten, projectId)`** – Abschnitte nach `sortOrder`; je Abschnitt (und für „ohne
Abschnitt“) die Aufgaben ohne Elternaufgabe nach `sortOrder`, `id`; Unteraufgaben unter ihrer
Elternaufgabe, ebenfalls nach `sortOrder`, `id`.

## 5. Format der Testfälle

Jede Datei in `spec/vectors/` hat die Form
`{ "area": "…", "function": "…", "cases": [ { "name": "…", "input": {…}, "expected": … } ] }`.

- Datensätze in Testfällen sind **verkürzt**: Fehlende Felder haben den Wert aus der Tabelle unten;
  `createdAt`/`updatedAt` fehlen, wo sie keine Rolle spielen. Die Testhilfe jeder Sprache füllt auf.
- ids in Testfällen sind kurze Texte (`t1`, `r1`), keine UUIDs. Die Logik darf ids nicht prüfen.

| Feld | Vorgabe im Testfall |
|---|---|
| `deleted` | `false` |
| `title` | gleich der `id` |
| `description` | `""` |
| `priority` | 4 |
| `projectId`, `sectionId`, `parentId`, `deadlineDate`, `deadlineTime`, `durationMin`, `recurrence`, `completedAt`, `at`, `offsetMin` | `null` |
| `labelIds` | `[]` |
| `sortOrder` | 0 |
| `settings` | Vorgaben aus `DATENMODELL.md` |

Eine Umsetzung, die einen Testfall für falsch hält, ändert ihn nicht, sondern meldet es.
