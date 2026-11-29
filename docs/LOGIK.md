# Logik

Gilt gleichlautend für `web/src/core/` (TypeScript) und `android/core/` (Kotlin). Beide
Umsetzungen müssen alle Fälle in `spec/vectors/` bestehen. Die Logik ist rein: keine Uhr, kein
Netz, keine Datenbank – „jetzt“, „heute“ und die Zeitzone werden immer übergeben.

Begriffe: **offen** = `deleted` ist `false` und `completedAt` ist `null`. **Sichtbar** = offen
und, falls Unteraufgabe, die Elternaufgabe existiert und ist offen. **Gestartet am Tag h** (Sichtbar
ab, W5): Abschnitt 16; `todayView`, `upcomingView`, `inboxView`, `filterView` und `folderCounts` lassen nicht gestartete
Aufgaben weg.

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
| `beforeBlock` | je nicht gelöschtem, nicht abgehaktem Zeitblock der Aufgabe (`doneAt` = `null`, Abschnitt 21): `startAt` − `offsetMin` | id der Erinnerung + `:` + id des Blocks |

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

**`inboxView(daten, heute)`** – sichtbare, am Tag `heute` gestartete Aufgaben (Abschnitt 16) mit `projectId: null` oder unbekanntem/gelöschtem
Projekt, ohne Unteraufgaben, sortiert nach `sortOrder`, `id`.

**`projectView(daten, projectId)`** – Abschnitte nach `sortOrder`; je Abschnitt (und für „ohne
Abschnitt“) die Aufgaben ohne Elternaufgabe nach `sortOrder`, `id`; Unteraufgaben unter ihrer
Elternaufgabe, ebenfalls nach `sortOrder`, `id`.

## 5. Löschen mit Folgen: `deleteCascade(daten, id) → geänderte Datensätze`

Liefert alle Datensätze, die sich durch das Löschen des Datensatzes `id` ändern, in ihrer neuen
Fassung (Regeln: Tabelle „Löschen mit Folgen“ in `DATENMODELL.md`). Enthält den Datensatz selbst
mit `deleted: true`. Jeder gelieferte Datensatz mit `deleted: true` (auch der gelöschte selbst) trägt
`deletedWith` = `id` (seit AP20, Abschnitt 14). Schon gelöschte Datensätze werden nicht erneut geliefert. Unbekannte `id` →
leere Liste. Die Oberfläche merkt sich für „Rückgängig“ die vorherigen Fassungen und schreibt
sie zurück.

## 6. Reihenfolge: `sortOrderBetween(davor, danach) → Zahl`

`davor`/`danach` sind die `sortOrder`-Werte der Nachbarn oder „keiner“. Kein Nachbar → 1024;
nur `davor` → `davor` + 1024; nur `danach` → `danach` − 1024; beide → Mittelwert.
`needsRenumber(davor, danach)` ist wahr, wenn beide vorhanden sind und ihr Abstand kleiner als
0,000001 ist; dann nummeriert der Aufrufer die Liste mit `renumber(n) → 1024, 2048, …` neu.

## 7. Schnittstelle im Code

Namen und Bedeutung sind in beiden Sprachen gleich. Typen: `web/src/core/model.ts` bzw.
`android/core/…/model/Records.kt` (nur der Orchestrator ändert sie).

| Funktion | Eingabe → Ergebnis |
|---|---|
| `nextOccurrence` | Wiederholung, Deadline, Erledigungstag → Datum |
| `completeTask` | Aufgabe, ihre Unteraufgaben, jetzt, Zone, Erzeuger für neue ids → geänderte Datensätze |
| `reopenTask` | Aufgabe → geänderte Datensätze |
| `computeNotifications` | Daten, jetzt, Horizont in Tagen, Zone → Liste `NotificationEntry` |
| `dayView` | Daten, Datum, Zone → ids |
| `todayView` | Daten, heute, Zone → `TodayView` |
| `upcomingView` | Daten, von, Anzahl Tage, Zone → Liste `UpcomingDay` |
| `inboxView` | Daten, heute → ids (seit W5, Abschnitt 16) |
| `projectView` | Daten, Projekt-id → `ProjectView` |
| `deleteCascade` | Daten, id → geänderte Datensätze |
| `duplicateTask` | Daten, id, jetzt, Erzeuger für neue ids → neue Datensätze (Abschnitt 17) |
| `folderCounts` | Daten, heute → Zähler je Ordner (Abschnitt 20) |
| `parseDuration`, `formatDuration` | Text → Minuten / leer / ungültig; Minuten → Text (Abschnitt 18) |
| `effectiveDuration`, `remainingDuration` | Daten, id → Minuten oder keine (Abschnitt 18) |
| `defaultReminderOffset` | `SettingsValues`, Deadline-Datum, Deadline-Uhrzeit → Minuten oder keine (Abschnitt 19) |
| `dayLoad` | Daten, Datum, Zone → `DayLoad` (Abschnitt 10) |
| `filterView` | Daten, Kriterien, heute, jetzt → ids (Abschnitt 11) |
| `completedView` | Daten, heute, Zone, Wochenanfang, Projektfilter → Liste `CompletedEntry` (Abschnitt 13) |
| `trashView`, `deletionGroup`, `restoreCascade` | siehe Abschnitt 14 |
| `purgeSet` | Rohfassungen, Grenze → Liste `{ type, id }` (Abschnitt 15; auch im Server) |
| `templateFromProject`, `instantiateTemplate` | siehe Abschnitt 12 |
| `sortOrderBetween`, `needsRenumber`, `renumber` | siehe Abschnitt 6 |
| `resolveSettings` | Einstellungs-Datensatz oder keiner → `SettingsValues` |
| `localDate` | Zeitpunkt, Zone → Datum |
| `parseRecord` | rohes JSON-Objekt → Datensatz oder „ungültig/unbekannt“ (prüft nach `spec/schema`, außer dem Format der `id`) |
| `mergeRecord` | gespeicherte Rohfassung (oder keine), Datensatz → rohes JSON-Objekt; bekannte Felder überschreiben, unbekannte bleiben |

„Daten“ ist `DataSnapshot`. Funktionen, die Datensätze ändern, setzen `updatedAt` **nicht** – das
macht die Datenhaltung beim Speichern. Zeitzone: IANA-Name (`Europe/Berlin`); TypeScript als Text,
Kotlin als `ZoneId`. Zeitpunkte/Daten: TypeScript als Text im Format des Datenmodells, Kotlin als
`Instant`/`LocalDate`/`LocalTime`.

## 8. Format der Testfälle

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
| `projectId`, `sectionId`, `parentId`, `deadlineDate`, `deadlineTime`, `startDate`, `durationMin`, `recurrence`, `completedAt`, `at`, `offsetMin`, `doneAt` | `null` |
| `labelIds` | `[]` |
| `sortOrder` | 0 |
| `settings` | Vorgaben aus `DATENMODELL.md` |

Eine Umsetzung, die einen Testfall für falsch hält, ändert ihn nicht, sondern meldet es.

## 9. Festlegungen nach Welle 1 (2026-11-15)

Gelten für beide Umsetzungen; die gemeinsamen Testfälle bilden sie ab.

**Prüfen beim Lesen (`parseRecord`)**
- ids werden nirgends auf UUID-Format geprüft, weder `id` noch Verweisfelder (`projectId`,
  `sectionId`, `parentId`, `labelIds`, `taskId`). Ausnahme: `settings` hat die id `settings`.
  UUIDs erzeugen die Apps beim Anlegen.
- Datum und Zeitpunkt müssen echte Kalenderwerte sein: `2026-02-30` oder Stunde `25` → ungültig.
- Textlängen zählen Unicode-Codepunkte (wie JSON Schema), nicht UTF-16-Einheiten.
- `null` in einem optionalen Feld (Einstellungen, Filterkriterien) → ungültig.
- Regeln zwischen Feldern (`deadlineTime` nur mit `deadlineDate`, `endAt` nach `startAt`) prüft
  `parseRecord` nicht; sie gelten beim Anlegen in der Oberfläche.
- Ergebnis: `{ status: "valid", record }`, `{ status: "unknown", type }` oder `{ status: "invalid" }`.
- `record` enthält nur bekannte Felder, auch innerhalb von `recurrence` und `criteria`; unbekannte
  bleiben allein über `mergeRecord` erhalten.
- Die Schaltsekunde `23:59:60` ist ungültig. Rumpf, der kein Objekt ist → ungültig.
- Die gemeinsamen Testfälle für alle Funktionen aus Abschnitt 7 liegen in `spec/vectors/` (296 Fälle);
  `sync-*.json` laufen in `server/tests` bzw. in AP3/AP6.

**Erhalten beim Schreiben (`mergeRecord`)**
- Unbekannte Felder bleiben erhalten, auch innerhalb von `recurrence`, `criteria` und `content`.
- Ein bekanntes, optionales Feld, das der Datensatz nicht hat, fehlt auch im Ergebnis.
- Zahlen ohne Nachkommaanteil werden ohne `.0` geschrieben (`1024`), `-0` als `0`; Zeitpunkte
  immer mit Millisekunden.

**Ansichten und Regeln**
- `dayView`: Uhrzeit eines Blocks = lokale Uhrzeit seines Beginns; bei mehreren Blöcken am Tag
  zählt der früheste **nach Zeitpunkt**. Gleiche lokale Uhrzeit (doppelte Herbststunde) gilt als
  gleich; dann entscheiden die weiteren Sortierschlüssel.
- Aufgaben in archivierten Projekten erscheinen nicht im Eingang (sie haben ein Projekt), sonst
  normal. Die Navigation blendet archivierte Projekte aus.
- `computeNotifications` verlangt „offen“, nicht „sichtbar“. Unter normalen Abläufen fällt das
  zusammen, weil Erledigen und Löschen der Elternaufgabe die Unteraufgaben mitnehmen.
- `completeTask`: schon erledigte oder gelöschte Aufgabe → leere Liste; Wiederholung ohne
  `deadlineDate` zählt als einmalig; bei einer Unteraufgabe wird `subtasks` nicht beachtet;
  unveränderte Unteraufgaben werden nicht geliefert. Neue Datensätze: `createdAt = updatedAt = jetzt`.
- `reopenTask`: schon offene Aufgabe → leere Liste.
- `deleteCascade`: `completion`-Einträge bleiben unberührt; schon gelöschte Datensätze werden
  weder geliefert noch weiter aufgeräumt. Reihenfolge des Ergebnisses ist nicht festgelegt.
- `resolveSettings`: gelöschter Datensatz wie keiner; Wert außerhalb des erlaubten Bereichs →
  Vorgabe.
- `nextOccurrence`: Bei `monthly`/`yearly` ohne `monthDay` wandert der Tag nach einem kurzen Monat
  (31.01. → 28.02. → 28.03.). Die Oberflächen setzen `monthDay` deshalb beim Anlegen immer.
- Vergleich von ids: nach UTF-16-Codeeinheiten (wie `<` in JavaScript), nicht sprachabhängig.

**Testfälle**
- Weitere Vorgaben beim Auffüllen (ergänzt Abschnitt 8): `createdAt`/`updatedAt`
  `2026-01-01T00:00:00.000Z`; `name` = `id`; `color` `gray`; `archived` `false`; `viewMode`
  `list`; `criteria` und `content` `{}`.
- Eingabeformate: `dayView` `{ date, zone, tasks, timeBlocks, … }`; `completeTask`
  `{ task, subtasks, now, zone, newIds }` (ids, die der Erzeuger nacheinander liefert);
  `mergeRecord` `{ stored, record }`; `parseRecord` `{ raw }`; `sortOrderBetween`
  `{ before, after }`; `renumber` `{ n }`; `localDate` `{ instant, zone }`;
  `resolveSettings` `{ settings }`. Ergebnisse mit Datensätzen: Liste, sortiert nach `type`, dann
  `id`, verkürzt und beim Vergleich wie die Eingabe aufgefüllt.

## 10. Tagesauslastung: `dayLoad(daten, d, zone) → { plannedMin, capacityMin, over }` (O2, AP12)

- `plannedMin`: Summe der Überlappung jedes Zeitblocks mit dem lokalen Tag d in `zone`
  (`[d 00:00, d+1 00:00)`, an Sommerzeit-Tagen also 23 bzw. 25 h). Erst die Millisekunden aller
  Blöcke addieren, dann einmal auf ganze Minuten abrunden.
- Es zählen nur nicht gelöschte Blöcke mit `endAt > startAt`, deren Aufgabe existiert und nicht
  gelöscht ist. Blöcke erledigter Aufgaben zählen mit (die Zeit war verplant). Überlappende Blöcke
  werden einfach addiert. Ein Block über Mitternacht zählt an jedem Tag mit seinem Anteil
  (anders als „eingeplant“ in der Einplan-Liste, das nur der Starttag entscheidet).
- `capacityMin` = `dailyCapacityMin` aus `resolveSettings`.
- `over` = `capacityMin > 0` und `plannedMin > capacityMin`. Kapazität 0 heißt: keine Warnung.
- Testfälle: `spec/vectors/dayLoad.json`, Eingabe `{ date, zone, tasks, timeBlocks, settings }`
  (`settings` wie bei `resolveSettings`: `null` oder verkürzter Datensatz).

## 11. Filter: `filterView(daten, criteria, heute, jetzt) → ids` (O6, AP15)

Kandidaten sind alle **sichtbaren** Aufgaben, auch Unteraufgaben und Aufgaben in archivierten
Projekten. Jedes vorhandene Feld von `criteria` schränkt ein, alle mit UND (DATENMODELL `filter`).
Ein fehlendes Feld und eine leere Liste schränken nicht ein. Die Oberflächen speichern nicht gesetzte
Kriterien und leere Listen nicht, und `labelMode` nur zusammen mit `labelIds`.

| Feld | Aufgabe passt, wenn … |
|---|---|
| `priorities` | `priority` in der Liste |
| `projectIds` | `projectId` in der Liste; `inbox` passt auf Eingangs-Aufgaben wie bei `inboxView` (`projectId: null`, unbekanntes oder gelöschtes Projekt) |
| `labelIds` + `labelMode` | `any` (Vorgabe): mindestens eine der ids in `labelIds` der Aufgabe; `all`: alle. ids werden wörtlich verglichen |
| `deadline` | `none`: kein `deadlineDate`; `overdue`: `deadlineDate` < heute; `today`: = heute; `next7`: heute ≤ `deadlineDate` ≤ heute + 6 Tage; `next30`: heute … heute + 29 Tage; `any`: `deadlineDate` gesetzt. Überfälliges gehört nicht zu `next7`/`next30` |
| `scheduled` | `yes`: Die Aufgabe hat einen nicht gelöschten, nicht abgehakten Zeitblock (`doneAt` = `null`, Abschnitt 21) mit `endAt` > jetzt (auch einen laufenden); `no`: keinen solchen |

Ergebnis sortiert nach `sortOrder`, dann `id` (wie Label-Ansicht und Suche ohne gewählte
Sortierung; die Oberfläche bietet dieselbe Sortierwahl an). `heute` ist das lokale Datum, `jetzt`
der Zeitpunkt; eine Zone braucht die Funktion nicht.

Testfälle: `spec/vectors/filterView.json`, Eingabe `{ criteria, today, now, projects, tasks,
timeBlocks }`.

## 12. Vorlagen (O15, AP16)

**Aufbau von `template.content`, Version 1**

```json
{ "version": 1,
  "project": { "color": "teal", "viewMode": "list" },
  "sections": [ { "key": "s1", "name": "Planen" } ],
  "tasks": [ { "key": "t1", "sectionKey": "s1", "parentKey": null, "title": "…", "description": "",
               "priority": 4, "labelIds": [], "durationMin": null } ] }
```

Eine Vorlage hält nur die Struktur fest: Abschnitte, offene Aufgaben und ihre offenen
Unteraufgaben mit Titel, Beschreibung, Priorität, Labels und Dauer. **Nicht** übernommen werden
Deadlines, Wiederholungen, Erinnerungen, Zeitblöcke, Erledigtes und Gelöschtes.

**`templateFromProject(daten, projectId) → content` oder `null`** (unbekanntes oder gelöschtes
Projekt → `null`)
- `sections`: nicht gelöschte Abschnitte des Projekts nach `sortOrder`, `id`; Schlüssel `s1`, `s2`, …
  in dieser Reihenfolge.
- `tasks` in der Reihenfolge von `projectView`: erst „ohne Abschnitt“, dann je Abschnitt; darin
  sichtbare Aufgaben ohne Elternaufgabe nach `sortOrder`, `id`, jede direkt gefolgt von ihren
  sichtbaren Unteraufgaben nach `sortOrder`, `id`. Schlüssel `t1`, `t2`, … in dieser Reihenfolge.
- Aufgabe ohne Elternaufgabe: `sectionKey` = Schlüssel ihres Abschnitts oder `null`,
  `parentKey: null`. Unteraufgabe: `sectionKey: null`, `parentKey` = Schlüssel der Elternaufgabe.
- Alle Felder einer Aufgabe stehen immer da (auch leere Beschreibung, `[]`, `null`).

**`instantiateTemplate(content, name, projectSortOrder, labels, jetzt, newIds) → neue Datensätze`**
- `version` ≠ 1 → leere Liste (Oberfläche: „Diese Vorlage kann diese Version nicht lesen.“).
- ids aus `newIds` nacheinander: Projekt, dann Abschnitte, dann Aufgaben in Listenreihenfolge.
- Projekt: `name`, `color` und `viewMode` aus `content.project`, `archived: false`,
  `sortOrder` = `projectSortOrder`.
- Abschnitte: `sortOrder` 1024, 2048, … in Listenreihenfolge.
- Aufgaben: `projectId` = neues Projekt. Ohne Elternaufgabe: `sectionId` aus `sectionKey`
  (unbekannter Schlüssel → `null`). Unteraufgabe: `parentId` aus `parentKey`, `sectionId` wie die
  Elternaufgabe. `parentKey` gilt nur, wenn er auf eine **frühere** Aufgabe ohne Elternaufgabe
  zeigt; ein unbekannter, ein Vorwärts- oder Selbstverweis oder einer auf eine Unteraufgabe macht
  die Aufgabe zu einer ohne Elternaufgabe (`sectionKey` gilt dann). `sortOrder` 1024, 2048, …
  je Geschwistergruppe (gleicher Abschnitt bzw. gleiche Elternaufgabe) in Listenreihenfolge.
  `labelIds`: nur ids, die in `labels` vorhanden und nicht gelöscht sind, ohne Doppelte,
  Reihenfolge bleibt, höchstens 20.
- Neue Datensätze: `createdAt = updatedAt = jetzt`.
- **Tolerantes Lesen** (`content` kann von einem anderen Gerät stammen): übersprungen werden
  Einträge, die kein Objekt sind, Abschnitte ohne Schlüssel oder ohne gültigen Namen (1–120) und
  Aufgaben ohne Schlüssel oder ohne gültigen Titel (1–500); übersprungene Einträge verbrauchen
  keine id. Doppelter Schlüssel: der erste gilt, spätere werden übersprungen. Unpassende
  Einzelwerte → Vorgabe: Farbe `gray`, `viewMode` `list`, Beschreibung `""`, Priorität 4, Dauer
  außerhalb 5–1440 → `null`. `version` muss genau die Zahl 1 sein.
- Die Oberflächen erzeugen `content` nur mit `templateFromProject`. Ist der Vorlagen-Datensatz
  größer als 32 KiB − 512 Byte, wird nicht gespeichert (Meldung wie im Editor, UI-LEITFADEN).

Testfälle: `spec/vectors/templateFromProject.json` (Eingabe `{ projectId, projects, sections,
tasks }`) und `spec/vectors/instantiateTemplate.json` (Eingabe `{ content, name,
projectSortOrder, labels, now, newIds }`; Ergebnis wie bei `completeTask`).

## 13. Erledigt-Ansicht: `completedView(daten, heute, zone, weekStart, projectFilter) → Liste CompletedEntry` (O17, AP19)

Zwei Arten von Einträgen:

- **Aufgabe** (`kind: "task"`, `id` = `taskId` = id der Aufgabe, `at` = ihr `completedAt`): jede
  Aufgabe mit `deleted: false` und gesetztem `completedAt`, auch Unteraufgaben und Aufgaben in
  archivierten Projekten. Eine Unteraufgabe zählt nicht, wenn ihre Elternaufgabe unbekannt oder
  gelöscht ist.
- **Verlauf** (`kind: "completion"`, `id` = id des `completion`-Datensatzes, `taskId`, `at` = sein
  `completedAt`): jeder `completion`-Datensatz mit `deleted: false`, dessen Aufgabe vorhanden und
  nicht gelöscht ist (offen oder erledigt; dieselbe Regel für Unteraufgaben wie oben).

**`projectFilter`:** `null` = alle. Eine Projekt-id = Einträge, deren Aufgabe diese `projectId`
hat. `inbox` = Einträge, deren Aufgabe eine Eingangs-Aufgabe ist wie bei `inboxView`
(`projectId: null`, unbekanntes oder gelöschtes Projekt). Maßgeblich ist die `projectId` der Aufgabe
selbst, auch bei Unteraufgaben.

**Sortierung:** `at` absteigend (als Zeitpunkt), bei Gleichstand `id` aufsteigend
(UTF-16-Codeeinheiten).

**Gruppe** (`group`), d = `localDate(at, zone)`:

| `group` | wenn |
|---|---|
| `today` | d ≥ heute (auch Zeitpunkte in der Zukunft, etwa bei falsch gehender Uhr) |
| `yesterday` | d = heute − 1 Tag |
| `week` | Wochenanfang ≤ d < heute − 1 Tag; Wochenanfang = der letzte Tag ≤ heute mit dem Wochentag `weekStart` (1 = Montag, 7 = Sonntag, Einstellung `weekStart`) |
| `older` | alles davor |

Ist heute der Wochenanfang oder der Tag danach, bleibt `week` leer.

`CompletedEntry` = `{ kind, id, taskId, at, group }`. Die Logik liefert die ganze Liste; das
seitenweise Anzeigen ist Sache der Oberfläche.

Testfälle: `spec/vectors/completedView.json`, Eingabe `{ today, zone, weekStart, projectFilter,
projects, tasks, completions }`.

## 14. Papierkorb (O18, AP20)

Eine **Wurzel** ist eine gelöschte Aufgabe oder ein gelöschtes Projekt, die der Nutzer selbst
gelöscht hat. Was sie beim Löschen mitgenommen hat, ist ihre **Gruppe**. Grabsteine
(DATENMODELL „Löschen mit Folgen“) sind ungültig und kommen in `daten` nicht vor.

**`deletionGroup(daten, id) → Liste { type, id }`**: Die Gruppe des gelöschten Datensatzes `id`,
er selbst eingeschlossen. Ist `id` unbekannt, nicht gelöscht oder weder Aufgabe noch Projekt, ist
das Ergebnis eine leere Liste.
- **Mit `deletedWith`**: Zur Gruppe gehören `id` selbst und alle gelöschten Datensätze jeder Art
  mit `deletedWith` = `id`.
- **Ohne `deletedWith`** (Altbestand von vor AP20 oder Löschung von einem älteren Gerät): Zur
  Gruppe gehören `id` und die Folgen nach der Tabelle „Löschen mit Folgen“, die drei Bedingungen
  erfüllen: gelöscht, ohne `deletedWith` und mit genau demselben `updatedAt` wie `id`.
  - Bei einer Aufgabe zählen dazu ihre Unteraufgaben, die die Bedingungen erfüllen, sowie
    Erinnerungen und Zeitblöcke der Aufgabe und der so gefundenen Unteraufgaben.
  - Bei einem Projekt zählen dazu seine Abschnitte und seine Aufgaben (`projectId`), die die
    Bedingungen erfüllen, sowie Erinnerungen und Zeitblöcke der so gefundenen Aufgaben.
- Das Ergebnis ist sortiert nach `type`, dann `id`.

**`restoreCascade(daten, id) → geänderte Datensätze`**: Holt alles zurück, was mit demselben
Löschen verschwunden ist.
- Alle Datensätze aus `deletionGroup(id)` bekommen `deleted: false` und verlieren `deletedWith`.
- Ist die Wurzel eine Unteraufgabe, kommt es auf die Elternaufgabe an:
  - Ist die Elternaufgabe gelöscht, wird sie mit ihrer Gruppe ebenfalls wiederhergestellt
    (`restoreCascade` der Elternaufgabe). Ohne sie bliebe die Unteraufgabe unsichtbar.
  - Fehlt die Elternaufgabe, etwa weil sie endgültig gelöscht ist, bekommt die Unteraufgabe
    `parentId: null` und wird eine eigenständige Aufgabe.
- Ein gelöschtes Projekt oder ein gelöschter Abschnitt einer wiederhergestellten Aufgabe wird
  **nicht** mit zurückgeholt. Die Aufgabe steht dann nach „Robustheit“ im Eingang bzw. ohne
  Abschnitt. Wird das Projekt später wiederhergestellt, steht sie wieder darin.
- Ist `id` unbekannt oder nicht gelöscht, ist das Ergebnis eine leere Liste. Jeder Datensatz
  kommt höchstens einmal vor.

**Endgültig löschen**: Jeder Datensatz aus `deletionGroup(id)` wird zum Grabstein. Dafür gibt es
keine eigene Logikfunktion, das Schreiben ist Sache der Datenhaltung. Andere Wurzeln bleiben
unberührt, etwa eine vorher allein gelöschte Unteraufgabe. Wird sie später wiederhergestellt,
fehlt ihre Elternaufgabe (siehe oben).

**`trashView(daten, jetzt) → Liste TrashEntry`**: Die Einträge des Papierkorbs.
- Ein Eintrag ist eine Wurzel mit `updatedAt` ≥ jetzt − 30 × 24 h. Zeitpunkte in der Zukunft
  zählen mit.
- Wurzel heißt:
  - Hat der Datensatz `deletedWith`, muss es gleich seiner eigenen id sein.
  - Hat er keins, darf er nicht von einem anderen mitgenommen worden sein. Das wäre er, wenn
    seine Elternaufgabe oder sein Projekt gelöscht ist, kein `deletedWith` hat und genau dasselbe
    `updatedAt`.
- `TrashEntry` = `{ kind: "task" | "project", id, deletedAt }` mit `deletedAt` = `updatedAt`.
- Sortiert nach `deletedAt` absteigend, dann `id` aufsteigend (UTF-16-Codeeinheiten).

Testfälle:

| Datei | Eingabe | Ergebnis |
|---|---|---|
| `spec/vectors/deletionGroup.json` | `{ id, projects, sections, tasks, reminders, timeBlocks }` | Liste `{ type, id }` |
| `spec/vectors/restoreCascade.json` | dieselbe Eingabe | geänderte Datensätze wie bei `deleteCascade` |
| `spec/vectors/trashView.json` | `{ now, projects, tasks }` | Liste `TrashEntry` |

`deletedWith` fehlt beim Auffüllen, wenn es nicht angegeben ist.

## 15. Aufräumen: `purgeSet(records, before) → Liste { type, id }` (AP21)

Bestimmt, welche Datensätze endgültig entfernt werden. Die Funktion arbeitet auf **Rohfassungen**
(JSON-Objekten wie gespeichert), denn Grabsteine und unbekannte Arten sind keine gültigen
Datensätze. Es gibt sie dreimal mit denselben Testfällen: in Server (`server/src/`), Website und
Android. `before` ist die Grenze C (Zeitpunkt).

**Gelesen werden nur:**
- der Umschlag: `type`, `id`, `updatedAt` und `deleted`
- `completedAt` und `parentId` bei `task`
- `taskId` bei `reminder`, `timeBlock` und `completion`
- `completedAt` bei `completion`

**Robustheit beim Lesen:**
- Ein Datensatz ohne gültigen Umschlag (wie SYNC.md, Server Schritt 2) wird nie entfernt.
- Ein `completedAt`, das kein gültiger Zeitpunkt ist, gilt als `null`.
- „älter“ heißt immer streng kleiner als C.

**Regeln:**

1. **Gelöschtes:** Jeder Datensatz mit `deleted: true` und `updatedAt` < C wird entfernt, jeder
   Art. Das schließt Grabsteine und unbekannte Arten ein.
2. **Erledigte einmalige Aufgaben samt Zubehör:** Eine nicht gelöschte Aufgabe T mit
   `completedAt` < C ist ein Kandidat. Gezählt werden nur nicht gelöschte Datensätze; Gelöschtes
   regelt Regel 1.
   - **Ausnahme:** Eine Unteraufgabe zählt nicht als eigener Kandidat, wenn ihre Elternaufgabe
     vorhanden, nicht gelöscht und erledigt ist (`completedAt` gesetzt). Dann gehört sie zum
     Baum der Elternaufgabe.
   - **Baum von T:**
     - T selbst
     - hat T kein `parentId`: alle nicht gelöschten Aufgaben mit `parentId` = T
     - alle nicht gelöschten Erinnerungen und Zeitblöcke, deren `taskId` eine dieser Aufgaben ist
   - **Entfernt wird der Baum** nur als Ganzes und nur, wenn **jeder** seiner Datensätze ein
     `updatedAt` < C hat. So geht eine neuere Änderung nicht verloren, auch keine an einem
     Teil des Baums.
3. **Verlauf:** Ein nicht gelöschter `completion`-Datensatz mit `completedAt` < C **und**
   `updatedAt` < C wird entfernt.

Alles andere bleibt, darunter:
- Projekte, Abschnitte, Labels, Filter, Vorlagen und Einstellungen, solange sie nicht gelöscht sind
- offene Aufgaben
- wiederkehrende Aufgaben, denn sie haben kein `completedAt`

Ergebnis: jeder Datensatz höchstens einmal, sortiert nach `type`, dann `id`.

Testfälle: `spec/vectors/purgeSet.json`. Die Eingabe ist `{ before, records }`, und `records`
sind vollständige Rohfassungen ohne Auffüllen.

## 16. Sichtbar ab: `startDate` (W5, AP25)

Eine Aufgabe soll erst ab einem Tag in den Arbeitslisten auftauchen, etwa eine wöchentliche
Aufgabe, die montags erscheint und bis Donnerstag erledigt sein muss.

**Begriff:** Eine Aufgabe ist **gestartet am Tag h**, wenn ihr `startDate` `null` ist oder ≤ h,
und, falls sie eine Unteraufgabe ist, auch ihre Elternaufgabe am Tag h gestartet ist.

**Wirkung auf die Ansichten (Abschnitt 4 und 11):**

| Funktion | Änderung |
|---|---|
| `todayView(daten, heute, zone)` | `overdue` und `today` enthalten nur Aufgaben, die am Tag `heute` gestartet sind. Das gilt auch für Aufgaben mit Zeitblock an diesem Tag |
| `upcomingView(daten, von, tage, zone)` | Jeder Tag enthält nur Aufgaben, die am Tag **`von`** gestartet sind, nicht am jeweiligen Tag. Demnächst zeigt, was jetzt schon dran ist |
| `inboxView(daten, heute)` | **neuer Parameter `heute`** (Datum); nur am Tag `heute` gestartete Aufgaben |
| `filterView(daten, criteria, heute, jetzt)` | Kandidaten sind nur am Tag `heute` gestartete sichtbare Aufgaben |
| `dayView`, `projectView`, `dayLoad`, `completedView`, `trashView` | unverändert. Die Oberfläche markiert noch nicht gestartete Aufgaben im Projekt (siehe UI-LEITFADEN) |
| `computeNotifications` | unverändert: Erinnerungen feuern auch vor dem Start |

**Erledigen (`completeTask`, Abschnitt 2):**
- Mit Wiederholung und gesetztem `startDate`: Der Start rückt um denselben Abstand in Tagen wie die
  Deadline: neues `startDate` = altes `startDate` + (neue `deadlineDate` − alte `deadlineDate`).
  Ohne `startDate` bleibt es `null`.
- Ohne Wiederholung bleibt `startDate` unverändert. `reopenTask` ändert es nicht.
- Unteraufgaben werden beim Erledigen nicht verschoben; ihr eigenes `startDate` bleibt.

**Lesen (`parseRecord`, Abschnitt 9):** `startDate` ist ein optionales Feld, das `null` sein darf
(Ausnahme zur Regel „`null` in einem optionalen Feld → ungültig“). Fehlt es, ist es im Ergebnis
`null`. Ein Text, der kein echtes Datum ist, oder ein anderer Typ → ungültig. Ein Start nach der
Deadline ist beim Lesen gültig. `mergeRecord` schreibt das Feld wie jedes bekannte Feld.

**Testfälle:** neue Fälle mit „(W5)“ bzw. „Sichtbar ab (W5)“ im Namen in `views-today.json`,
`views-upcoming.json`, `views-inbox.json` (Eingabe hat jetzt `today`), `filterView.json`,
`completeTask.json` und `parseRecord.json`. In älteren Fällen fehlt `startDate`; es gilt dort
`null` (Auffüllen nach Abschnitt 8).

## 17. Kopie: `duplicateTask(daten, id, jetzt, newIds) → neue Datensätze` (W9, AP27)

Legt eine Kopie der Aufgabe `id` an, damit man ähnliche Aufgaben schnell anlegen kann.

- Unbekannte oder gelöschte `id` → leere Liste.
- **Aufgabe:** alle Felder wie das Original (Titel, Beschreibung, Priorität, Projekt, Abschnitt,
  Elternaufgabe, Labels, Deadline mit Uhrzeit, `startDate`, Dauer, Wiederholung), aber
  `completedAt = null`. `sortOrder` = `sortOrderBetween(Original, nächster Nachbar)`; Nachbarn sind
  die nicht gelöschten Aufgaben derselben Gruppe wie in `projectView` (gleiche `parentId`; ohne
  Elternaufgabe gleiche `projectId` und `sectionId`), der nächste ist der mit der kleinsten
  `sortOrder` größer als die des Originals. Meldet `needsRenumber`, nummeriert der Aufrufer die Gruppe
  neu (Abschnitt 6).
- **Unteraufgaben:** Jede nicht gelöschte Unteraufgabe des Originals wird mitkopiert (offen, gleiche
  `sortOrder`, `parentId` = neue Aufgabe, `projectId`/`sectionId` der Kopie). Die Kopie einer
  Unteraufgabe hat selbst keine Unteraufgaben.
- **Erinnerungen:** Jede nicht gelöschte Erinnerung des Originals und der mitkopierten Unteraufgaben
  wird mit `taskId` der jeweiligen Kopie kopiert (`kind`, `at`, `offsetMin` gleich).
- **Nicht kopiert:** Zeitblöcke, `completion`-Einträge, Gelöschtes.
- ids aus `newIds` nacheinander: Aufgabe, Unteraufgaben nach `sortOrder`, `id`, dann Erinnerungen
  (erst die der Aufgabe, dann je Unteraufgabe in derselben Reihenfolge, jeweils nach `id`).
- Neue Datensätze: `createdAt = updatedAt = jetzt`, `deleted: false`. Ergebnis sortiert nach `type`,
  dann `id`.

Testfälle: `spec/vectors/duplicateTask.json`, Eingabe `{ id, now, newIds, tasks, reminders,
timeBlocks }`.

## 18. Dauer: Eingabe in Stunden, Summe der Unteraufgaben (W16, AP29)

**`parseDuration(text) → Minuten | leer | ungültig`** – liest das Dauer-Feld des Editors.

- Leerzeichen am Anfang und Ende fallen weg; Groß- und Kleinschreibung zählt nicht. Leerer Text →
  **leer** (keine Dauer).
- Erlaubte Formen (zwischen Zahl und Einheit und zwischen den Teilen beliebig viele Leerzeichen):

  | Form | Beispiel | Minuten |
  |---|---|---|
  | ganze Zahl | `90` | 90 |
  | ganze Zahl + `min` oder `m` | `45 min`, `45m` | 45 |
  | Stunden mit bis zu 2 Nachkommastellen (`,` oder `.`) + `h` oder `std` | `2h`, `1,5 h`, `0.25std` | Stunden × 60, auf ganze Minuten gerundet |
  | Stunden + `h`/`std` + Minuten 0–59, wahlweise + `min`/`m` | `1h30`, `1 h 30 min`, `2std 5` | h × 60 + m |
  | `h:mm` mit Minuten 00–59 | `1:30` | 90 |

  Stunden haben höchstens 2 Ziffern, ganze Minuten höchstens 4.
- Alles andere → **ungültig**, auch eine Kommazahl ohne Einheit (`1,5`), negative Zahlen und
  Minuten über 59 in den zusammengesetzten Formen.
- Ergebnis außerhalb von 5–1440 (Bereich von `durationMin`) → **ungültig**.

**`formatDuration(min) → Text`** für min ≥ 1: unter 60 → `45 min`; volle Stunden → `2 h`; sonst
`1 h 30 min`. Es gibt keine Tage (`26 h 15 min`). Für jedes gültige m gilt
`parseDuration(formatDuration(m)) = m`.

**`effectiveDuration(daten, id) → Minuten | keine`** – die wirksame Dauer einer Aufgabe.

- Unbekannte oder gelöschte Aufgabe → keine.
- Hat die Aufgabe ein eigenes `durationMin`, gilt es (überschreibt die Summe).
- Sonst, wenn sie keine Unteraufgabe ist: Summe der `durationMin` ihrer nicht gelöschten,
  **offenen** Unteraufgaben (`completedAt` = `null`), die eine Dauer haben. Hat keine davon eine Dauer,
  dann keine. Die Summe darf über 1440 liegen (sie wird nicht gespeichert).
- Eine Unteraufgabe ohne eigenes `durationMin` hat keine.

**`remainingDuration(daten, id) → Minuten | keine`** – die Restzeit im Planer (ersetzt die
Restzeit-Regel aus den Vorgaben für AP27).

- `effectiveDuration` keine → keine.
- Sonst wirksame Dauer minus Summe der Längen (`endAt` − `startAt` in Minuten) der nicht gelöschten
  Blöcke, vergangene eingeschlossen, nicht unter 0. Gezählt werden die Blöcke
  - der Aufgabe selbst,
  - bei einer Hauptaufgabe **mit eigenem `durationMin`** zusätzlich die Blöcke aller nicht gelöschten
    Unteraufgaben (offen oder erledigt): die eigene Dauer ist der Gesamtaufwand;
  - bei einer Hauptaufgabe **mit Summe** zusätzlich nur die Blöcke der offenen, nicht gelöschten
    Unteraufgaben. Eine erledigte Unteraufgabe fällt mit Dauer und Blöcken heraus.
- Eine Unteraufgabe zählt nur ihre eigenen Blöcke.

Testfälle: `parseDuration.json` (Eingabe `{ text }`, Ergebnis Zahl, `null` für leer oder
`"invalid"`), `formatDuration.json` (`{ min }` → Text), `effectiveDuration.json` (`{ id, tasks }`)
und `remainingDuration.json` (`{ id, tasks, timeBlocks }`), Ergebnis Zahl oder `null`.

## 19. Standard-Erinnerung (W17, AP29)

Neue Felder in `settings` (DATENMODELL): `defaultReminderAllDayMin` (Vorgabe 1440) für Deadlines ohne
Uhrzeit und `defaultReminderTimedMin` (Vorgabe 60) für Deadlines mit Uhrzeit. Erlaubt sind −1
(**aus**) und 0–40 320. `resolveSettings` setzt bei einem Wert außerhalb davon die Vorgabe ein (wie
Abschnitt 9). `null` ist wie in allen Einstellungen ungültig.

**`defaultReminderOffset(settings, deadlineDate, deadlineTime) → Minuten | keine`**

- `deadlineDate` = `null` → keine.
- `deadlineTime` = `null` → `defaultReminderAllDayMin`, sonst `defaultReminderTimedMin`.
- Wert −1 → keine.

Das Ergebnis ist `offsetMin` einer Erinnerung der Art `beforeDeadline`. Bei einer Deadline ohne
Uhrzeit zählt der Abstand wie immer ab `defaultReminderTime` (Abschnitt 3). 1440 heißt also „am
Vortag um 09:00“.

Wann eine Aufgabe die Standard-Erinnerung bekommt, regelt die Oberfläche (UI-LEITFADEN „Vorgaben für
AP29“). `completeTask`, `duplicateTask`, `instantiateTemplate` und `computeNotifications` bleiben
unverändert.

Testfälle: `defaultReminderOffset.json`, Eingabe `{ settings, deadlineDate, deadlineTime }`;
`settings` wie bei `resolveSettings` (`null` oder verkürzt), die Testhilfe löst es mit
`resolveSettings` auf. Dazu neue Fälle in `resolveSettings.json` und `parseRecord.json` mit „(W17)“
im Namen. Die erwarteten Ergebnisse aller `resolveSettings`-Fälle enthalten jetzt beide Felder.

## 20. Zähler je Ordner: `folderCounts(daten, heute) → Zähler` (W19, AP29)

Zahl offener Aufgaben neben Eingang und jedem Projekt (Seitenleisten, Tab „Projekte“).

- Gezählt werden sichtbare Aufgaben ohne Elternaufgabe, die am Tag `heute` gestartet sind
  (Abschnitt 16). Unteraufgaben zählen nicht mit.
- Schlüssel `inbox` für Aufgaben mit `projectId: null` oder einem unbekannten bzw. gelöschten Projekt
  (wie `inboxView`, die Zahl ist gleich lang wie `inboxView`). Sonst ist der Schlüssel die
  Projekt-id; archivierte Projekte werden gezählt, die Navigation blendet sie aus.
- Ordner mit 0 fehlen im Ergebnis. Die Oberfläche zeigt dort keine Zahl.

Testfälle: `folderCounts.json`, Eingabe `{ today, tasks, projects }`, Ergebnis Objekt
`{ Schlüssel: Zahl }`. Die Reihenfolge der Schlüssel spielt keine Rolle.

## 21. Abgehakte Blöcke (W25, AP31)

Ein einzelner Zeitblock lässt sich abhaken, ohne dass die Aufgabe erledigt wird (Nutzer). Neues
optionales Feld `timeBlock.doneAt` (DATENMODELL): Zeitpunkt des Abhakens oder `null`.

- **Lesen (`parseRecord`):** `doneAt` darf fehlen oder `null` sein (Ausnahme zur Regel „`null` in
  einem optionalen Feld → ungültig“, wie `startDate`). Fehlt es, ist es im Ergebnis `null`. Ein
  Text, der kein echter Zeitpunkt ist, oder ein anderer Typ → ungültig. `mergeRecord` schreibt das
  Feld wie jedes bekannte Feld.
- **Erinnerungen (`computeNotifications`, Abschnitt 3):** `beforeBlock` erzeugt für einen abgehakten
  Block keinen Eintrag.
- **Filter (`filterView`, Abschnitt 11):** Bei `scheduled` zählt ein abgehakter Block nicht. Eine
  Aufgabe, deren einziger künftiger Block abgehakt ist, gilt also als nicht eingeplant.
- **Unverändert:**
  - `remainingDuration` (Abschnitt 18): Abgehakte Blöcke zählen weiter mit, denn die Zeit ist
    verbraucht.
  - `dayView`, `dayLoad`, Löschgruppen, Papierkorb und Aufräumen behandeln abgehakte Blöcke wie alle
    anderen.
  - `completeTask` und `reopenTask` ändern `doneAt` nicht. Alle Blöcke abzuhaken erledigt die
    Aufgabe nicht.

Testfälle: neue Fälle mit „(W25)“ im Namen in `parseRecord.json`, `notifications.json` und
`filterView.json`. In älteren Fällen fehlt `doneAt`; es gilt dort `null` (Auffüllen nach
Abschnitt 8).
