# Datenmodell

Verbindlich für Website, Android-App und Testfälle. Maschinenlesbar in
`spec/schema/records.schema.json`. Änderungen nur durch den Orchestrator.

## Grundregeln

- Ein **Datensatz** ist ein flaches JSON-Objekt. Feldnamen in camelCase.
- Jeder Datensatz hat diese Felder:

| Feld | Typ | Bedeutung |
|---|---|---|
| `type` | Text | Art des Datensatzes, siehe unten |
| `id` | Text | UUID v4 in Kleinbuchstaben, vom Client erzeugt. Ausnahme: `settings` hat die feste id `settings` |
| `createdAt` | Zeitpunkt | Anlage |
| `updatedAt` | Zeitpunkt | letzte Änderung; entscheidet Konflikte (siehe `SYNC.md`) |
| `deleted` | Wahrheitswert | Löschen = `true` setzen, nie entfernen |
| `deletedWith` | Text, optional | nur bei gelöschten Datensätzen: id des Datensatzes, dessen Löschen diesen mitgenommen hat; beim selbst gelöschten die eigene id (seit AP20, LOGIK.md 5 und 14). Fehlt bei nicht gelöschten und bei älteren Löschungen |

- **Zeitpunkt** = ISO 8601 in UTC mit Millisekunden, z. B. `2026-11-15T14:30:00.000Z`.
- **Datum** = `JJJJ-MM-TT`, **Uhrzeit** = `HH:mm` (24 h). Beide sind „lokal“: Sie gelten in der
  Zeitzone des Geräts, auf dem sie gerade angezeigt oder ausgewertet werden.
- `updatedAt` wird bei jeder lokalen Änderung auf „jetzt“ gesetzt, mindestens aber 1 ms größer
  als der bisherige Wert.
- **Unbekannte Felder erhalten:** Liest eine App einen Datensatz mit Feldern, die sie nicht kennt,
  muss sie diese beim Zurückschreiben unverändert mitgeben. (Praktisch: Rohfassung des
  Datensatzes speichern und nur bekannte Felder überschreiben.)
- **Größe:** Ein Datensatz darf als JSON (UTF-8) höchstens **32 KiB** groß sein. Grund: Der Server
  legt ihn in einer Zelle einer Google-Tabelle ab (höchstens 50 000 Zeichen). Die Apps lehnen
  größere Datensätze schon beim Speichern ab; die Oberfläche zeigt bei der Beschreibung einen
  Zähler und warnt rechtzeitig.
- **Unbekannte `type`-Werte** werden gespeichert und weitergereicht, aber nicht angezeigt.
- Verweise auf nicht (mehr) vorhandene Datensätze sind erlaubt und dürfen nie zum Absturz führen
  (Regeln siehe „Robustheit“).

## Datensatz-Arten

### `project`
| Feld | Typ | Regeln |
|---|---|---|
| `name` | Text | 1–120 Zeichen |
| `color` | Text | Farbschlüssel aus `UI-LEITFADEN.md` |
| `sortOrder` | Zahl | siehe „Reihenfolge“ |
| `archived` | Wahrheitswert | archivierte Projekte erscheinen nicht in der Navigation |
| `viewMode` | Text | `list` oder `board`. Gilt für Website und Android-Tablet; das Handy darf je Projekt eine eigene, nicht synchronisierte Wahl haben, die Vorrang hat (W23) |

Der **Eingang** ist kein Projekt-Datensatz: Aufgaben mit `projectId: null` liegen im Eingang.

### `section`
| Feld | Typ | Regeln |
|---|---|---|
| `projectId` | Text | Projekt, zu dem der Abschnitt gehört |
| `name` | Text | 1–120 Zeichen |
| `sortOrder` | Zahl | |

### `task`
| Feld | Typ | Regeln |
|---|---|---|
| `title` | Text | 1–500 Zeichen |
| `description` | Text | 0–10 000 Zeichen, reiner Text (kein HTML, kein Markdown) |
| `priority` | Ganzzahl | 1–4; **1 ist die höchste**, 4 der Normalfall |
| `projectId` | Text oder `null` | `null` = Eingang |
| `sectionId` | Text oder `null` | nur gültig, wenn der Abschnitt zum selben Projekt gehört |
| `parentId` | Text oder `null` | Unteraufgabe einer Aufgabe; **nur eine Ebene** (eine Unteraufgabe hat keine Unteraufgaben) |
| `labelIds` | Liste von Text | höchstens 20 |
| `deadlineDate` | Datum oder `null` | |
| `deadlineTime` | Uhrzeit oder `null` | nur zusammen mit `deadlineDate` |
| `startDate` | Datum oder `null` | „Sichtbar ab“ (W5, seit 1.1.0). **Optional:** fehlt das Feld, gilt `null`. Liegt es vor der Deadline oder auf ihr (prüft die Oberfläche, nicht `parseRecord`). Wirkung: LOGIK Abschnitt 16 |
| `durationMin` | Ganzzahl oder `null` | 5–1440 |
| `recurrence` | Objekt oder `null` | siehe unten; nur zusammen mit `deadlineDate` |
| `completedAt` | Zeitpunkt oder `null` | gesetzt = erledigt |
| `sortOrder` | Zahl | Reihenfolge innerhalb von Abschnitt bzw. Elternaufgabe |

Eine Unteraufgabe übernimmt `projectId` und `sectionId` ihrer Elternaufgabe (beim Verschieben der
Elternaufgabe mitziehen).

### `recurrence` (Feld von `task`)
| Feld | Typ | Regeln |
|---|---|---|
| `freq` | Text | `daily`, `weekly`, `monthly`, `yearly` |
| `interval` | Ganzzahl | 1–365 |
| `weekdays` | Liste von Ganzzahlen | nur bei `weekly`; 1 = Montag … 7 = Sonntag; leer = Wochentag der Deadline |
| `monthDay` | Ganzzahl oder `null` | nur bei `monthly`/`yearly`; 1–31; `null` = Tag der Deadline |
| `basis` | Text | `deadline` (fester Rhythmus) oder `completion` (ab Erledigung) |

Auswertung: `LOGIK.md`.

### `label`
`name` (1–60 Zeichen), `color` (Farbschlüssel).

### `reminder`
| Feld | Typ | Regeln |
|---|---|---|
| `taskId` | Text | |
| `kind` | Text | `absolute`, `beforeDeadline`, `beforeBlock` |
| `at` | Zeitpunkt oder `null` | nur bei `absolute` |
| `offsetMin` | Ganzzahl oder `null` | nur bei den relativen Arten; 0–40 320 (4 Wochen) |

### `timeBlock`
| Feld | Typ | Regeln |
|---|---|---|
| `taskId` | Text | |
| `startAt` | Zeitpunkt | |
| `endAt` | Zeitpunkt | nach `startAt`, höchstens 24 h später |
| `doneAt` | Zeitpunkt oder `null` | Block abgehakt (W25, seit Website 1.5.1 / Android 1.6.1). **Optional:** fehlt das Feld, gilt `null`. Die Aufgabe bleibt davon unberührt. Wirkung: LOGIK Abschnitt 21 |

### `completion`
Verlaufseintrag, wird **nur bei wiederkehrenden Aufgaben** geschrieben (einmalige Aufgaben tragen
`completedAt` selbst): `taskId`, `completedAt` (Zeitpunkt), `deadlineDate` (Datum oder `null`, die
erledigte Fälligkeit).

### `filter` (O6)
`name` (1–60), `color`, `sortOrder`, `criteria` (Objekt). Felder von `criteria`, alle optional,
fehlend = keine Einschränkung; mehrere Felder werden mit UND verknüpft:

| Feld | Typ | Bedeutung |
|---|---|---|
| `priorities` | Liste 1–4 | Aufgabe hat eine dieser Prioritäten |
| `projectIds` | Liste von Text | Projekt-ids; der Text `inbox` steht für den Eingang |
| `labelIds` | Liste von Text | |
| `labelMode` | Text | `any` (Vorgabe) oder `all` |
| `deadline` | Text | `none`, `overdue`, `today`, `next7`, `next30`, `any` |
| `scheduled` | Text | `yes` (hat künftigen oder laufenden Zeitblock, LOGIK.md 11) oder `no` |

### `template` (O15)
`name` (1–120), `content` (Objekt; Aufbau in LOGIK.md 12, Version 1).

### `settings`
Genau ein Datensatz mit `id: "settings"`.

| Feld | Typ | Vorgabe |
|---|---|---|
| `dailyCapacityMin` | Ganzzahl 0–1440 | 480 |
| `defaultBlockMin` | Ganzzahl 5–1440 | 60 |
| `weekStart` | 1 (Montag) oder 7 (Sonntag) | 1 |
| `defaultReminderTime` | Uhrzeit | `09:00` – Bezugszeit für Deadlines ohne Uhrzeit |
| `plannerStartHour` | Ganzzahl 0–23 | 6 – erste sichtbare Stunde im Planer |
| `purgeMonths` | Ganzzahl 1–120 | 6 – Frist fürs Aufräumen (AP21, SYNC.md „Aufräumen“): Erledigtes und Gelöschtes wird danach endgültig entfernt |
| `defaultReminderAllDayMin` | Ganzzahl −1 oder 0–40 320 | 1440 – Standard-Erinnerung bei Deadline ohne Uhrzeit, Minuten vor der Deadline (also vor `defaultReminderTime`); −1 = aus (W17, LOGIK.md 19) |
| `defaultReminderTimedMin` | Ganzzahl −1 oder 0–40 320 | 60 – Standard-Erinnerung bei Deadline mit Uhrzeit; −1 = aus (W17) |

Fehlt der Datensatz oder ein Feld, gilt die Vorgabe. Nicht synchronisiert (pro Gerät) sind:
heller/dunkler Modus, Benachrichtigungs-Berechtigungen, Server-Adresse und Schlüssel.

## Reihenfolge (`sortOrder`)

Gleitkommazahl. Neues Element am Ende: größter Wert + 1024. Einfügen zwischen zwei Elementen:
Mittelwert. Wird der Abstand kleiner als 0,000001, die betroffene Liste neu durchnummerieren
(1024, 2048, …). Bei Gleichstand entscheidet `id` (aufsteigend).

## Löschen mit Folgen (macht der Client, der Server kennt keine Beziehungen)

| Gelöscht wird | Mit gelöscht werden |
|---|---|
| Projekt | seine Abschnitte, seine Aufgaben (mit deren Folgen) |
| Abschnitt | nichts; seine Aufgaben bekommen `sectionId: null` |
| Aufgabe | ihre Unteraufgaben, Erinnerungen, Zeitblöcke |
| Label | nichts; die id wird aus `labelIds` der Aufgaben entfernt |

„Rückgängig“ setzt bei genau diesen Datensätzen `deleted` wieder auf `false`.

Jeder dabei auf `deleted: true` gesetzte Datensatz bekommt `deletedWith` = id des gelöschten
Datensatzes. Daran erkennt der Papierkorb (O18, AP20), was zusammen gelöscht wurde; Wiederherstellen
entfernt `deletedWith` wieder (LOGIK.md 14).

**Grabstein:** „Endgültig löschen“ ersetzt die Rohfassung eines gelöschten Datensatzes durch
`{ type, id, createdAt, updatedAt, deleted: true }` – ohne Inhalt, ohne unbekannte Felder (also
**nicht** über `mergeRecord`). Er bleibt für den Abgleich stehen. Er ist nach `parseRecord`
ungültig, wird also gespeichert und weitergereicht, aber nirgends angezeigt oder ausgewertet.

## Robustheit

- Aufgabe mit unbekanntem oder gelöschtem `projectId` → wird im Eingang angezeigt.
- Aufgabe mit unbekanntem `sectionId` → ohne Abschnitt im Projekt.
- Unteraufgabe mit unbekannter oder gelöschter Elternaufgabe → wird nicht angezeigt.
- Erinnerung/Zeitblock ohne gültige, offene Aufgabe → wird ignoriert.
- Unbekannte Label-ids in `labelIds` → werden ignoriert, bleiben aber gespeichert.
- Ungültige Datensätze vom Server (Schema verletzt) → speichern, nicht anzeigen, nicht abstürzen.
