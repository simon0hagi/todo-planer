# ToDo-Planer – Projektplan

Stand: 2026-11-15 (3. Fassung) · Arbeitstitel „ToDo-Planer“ (Name frei änderbar) ·
Status: **Phasen 0–3 abgeschlossen; Phase 4 (Inbetriebnahme) läuft, Stand 2026-11-24**

Aufgabenverwaltung nach dem Vorbild von Todoist mit Kalender-Planer, synchronisiert zwischen
mehreren Android-Geräten und dem Browser. Dieses Dokument ist zugleich die Grundlage für die
Beauftragung von Subagents. Der Orchestrator (Hauptsession) pflegt es fort.

---

## 1. Architektur-Entscheidungen

| Thema | Entscheidung | Begründung / Folge |
|---|---|---|
| Android | **Native App in Kotlin** (Jetpack Compose, Room, WorkManager, AlarmManager) | Vom Nutzer gewählt: schlechte Erfahrung mit Web-Apps am Handy. Echte App-Oberfläche, offline mit lokaler SQLite-Datenbank. Verteilung als APK. |
| Browser | **Eigene Website** (React + TypeScript + Vite, Tailwind, FullCalendar, als PWA offline-fähig) | Vom Nutzer gewählt. Klassische Website, im Browser automatisiert prüfbar. Keine Firefox-Erweiterung. |
| Folge: zwei Codebasen | Logik (Wiederholungen, Erinnerungszeiten, Ansichten, Filter, Sync) entsteht doppelt in Kotlin und TypeScript | Gleichstand wird über **gemeinsame Testfälle** erzwungen (`spec/vectors/`, sprachneutrales JSON): beide Umsetzungen müssen dieselben Fälle bestehen. Etwa doppelter Aufwand bei Oberfläche und Logik. |
| Server | **Google Apps Script** als Web-App, Daten in einer Google-Tabelle | Vom Nutzer gewählt: kein neues Konto, dauerhaft kostenlos, vom Zeitkonto bekannt. |
| Server bleibt „dumm“ | Der Server speichert Datensätze als JSON mit laufender Nummer und kennt das Datenmodell nicht | Neue Felder/Funktionen brauchen keine neue Server-Bereitstellung. Das Modell lebt nur in `spec/` und den beiden Apps. |
| Zugang | **Sync-Schlüssel** statt Login: Server-Adresse + langer Zufallsschlüssel, am Handy per QR-Code von der Website übernommen | Apps Script hat keine eigene Anmeldung für fremde Clients. Schlüssel liegt nur in den Script-Eigenschaften und lokal auf den Geräten, nie im Code, nie in einer Adresse. |
| Abgleich | Abfrage statt Live-Meldung: sofort nach eigener Änderung, im Vordergrund alle 30 s, Android im Hintergrund etwa alle 15 min | Apps Script kann nicht von sich aus melden. Änderungen erscheinen auf anderen Geräten mit bis zu ~30 s Verzögerung. |
| Benachrichtigungen Android | Lokal geplante exakte Alarme aus der lokalen Datenbank | Funktioniert ohne Netz. |
| Benachrichtigungen Browser | Nur solange die Website in einem Tab/Fenster offen ist | Ohne Push-Dienst nicht anders möglich; vom Nutzer akzeptiert. |

Geprüft und verworfen: Supabase (neues Konto), Flutter und Capacitor (eine Codebasis, aber nicht
gewünscht), Kotlin Multiplatform für geteilte Logik (Werkzeugrisiko höher als der Nutzen).

### Offene Entscheidungen

- ~~E2 Web-Hosting~~ – am 2026-11-24 entschieden: Die Website läuft **lokal** auf dem Firefox-Laptop
  (feste Adresse `http://localhost:<Port>`, Service Worker für den Start ohne laufenden Server).
  Später änderbar (z. B. Cloudflare Pages). Der Sync-Server bleibt Apps Script.
- **E4 GitHub:** am 2026-11-24 freigegeben: `main` liegt in einem **privaten** GitHub-Repo. Gepusht
  wird weiterhin nur auf ausdrücklichen Auftrag.
- ~~E3 Git~~ – am 2026-11-15 freigegeben: lokales Repo, ein Commit pro abgenommenem Arbeitspaket
  (Subagents committen auf ihrem eigenen Zweig, der Orchestrator führt nach Abnahme in `main` zusammen). Kein Push ohne ausdrücklichen Auftrag.

---

## 2. Funktionsumfang

Legende: **K** = Kern (fest) · **S** = Standard (drin, solange du nicht widersprichst) ·
**O** = optional. Alles gilt für Android **und** Website, sofern nicht anders vermerkt.

### Kern

| ID | Funktion |
|---|---|
| K1 | Aufgaben mit Titel, Beschreibung, Priorität P1–P4 (farbig) |
| K2 | Kategorien: Projekte (mit Farbe, eine Aufgabe gehört zu genau einem) + Labels (beliebig viele, quer über Projekte) |
| K3 | Deadline: Datum, optional Uhrzeit; überfällige Aufgaben hervorgehoben |
| K4 | Erinnerungen: mehrere pro Aufgabe, fester Zeitpunkt oder relativ („30 min vor Deadline“ / „10 min vor geplantem Block“) |
| K5 | Planer: Tages- und Wochenkalender; Aufgaben per Drag & Drop als Zeitblock einplanen, verschieben, Dauer ziehen; eine Aufgabe kann mehrere Blöcke haben |
| K6 | Sync zwischen mehreren Android-Geräten und Website, offline benutzbar |
| K7 | Gerät koppeln über Sync-Schlüssel (QR-Code oder Einfügen) |

Wichtig fürs Modell: **Deadline** (bis wann muss es fertig sein) und **geplanter Zeitblock**
(wann mache ich es) sind getrennt. „Heute“ zeigt beides: heute fällig/überfällig oder heute eingeplant.

### Standard

| ID | Funktion |
|---|---|
| S1 | Ansichten Eingang / Heute / Demnächst / Projekt / Label |
| S2 | Unteraufgaben und Abschnitte innerhalb von Projekten |
| S3 | Wiederkehrende Aufgaben (täglich, werktags, jeden Mo, alle 2 Wochen, monatlich …) |
| S4 | Benachrichtigungs-Aktionen „Erledigt“ und „Später (1 h)“ direkt in der Android-Benachrichtigung |
| S5 | Suche über alle Aufgaben |
| S6 | Heller und dunkler Modus |
| S7 | Rückgängig nach Erledigen/Löschen |
| S8 | Export/Backup als JSON-Datei (zusätzlich liegen die Daten ohnehin in deiner Google-Tabelle) |
| S9 | Reihenfolge per Drag & Drop, Sortierung nach Priorität/Deadline |

### Optional (Auswahl vom 2026-11-15)

| ID | Funktion | Status |
|---|---|---|
| O2 | Dauer-Schätzung pro Aufgabe + Tageskapazität im Planer (Warnung bei Überbuchung) | **bestätigt** |
| O4 | Externe Kalender (Proton Calendar) im Planer einblenden, nur lesend | zurückgestellt (siehe unten) |
| O5 | Kanban-Board als alternative Projektansicht | **bestätigt** |
| O6 | Gespeicherte Filter („P1 diese Woche“, „ohne Deadline“) | **bestätigt** |
| O10 | Android „Teilen an“: Text/Link aus anderen Apps als Aufgabe anlegen | **bestätigt** |
| O15 | Vorlagen für wiederkehrende Projekte/Checklisten | **bestätigt** |
| O16 | Tastaturkürzel + Befehlspalette (nur Website) | **bestätigt** |
| O17 | Ansicht „Erledigt“: zuletzt erledigte Aufgaben, wieder öffnen; Verlauf wiederkehrender Aufgaben | **bestätigt** (2026-11-23) |
| O18 | Papierkorb: gelöschte Aufgaben und Projekte ansehen und wiederherstellen | **bestätigt** (2026-11-23) |
| O1 | Natürliche Schnelleingabe | abgelehnt |
| O3 | Automatisch einplanen | abgelehnt |
| O7 | Tägliche Zusammenfassung | abgelehnt |
| O8 | Firefox-Erweiterung | abgelehnt |
| O9 | Startbildschirm-Widget | abgelehnt |
| O11 | Statistik | abgelehnt |
| O12 | Import aus Todoist | abgelehnt |
| O13 | Projekte mit anderen teilen | abgelehnt |
| O14 | Fokus-Timer | abgelehnt |

Zu O4: Der Nutzer verwendet Proton Calendar, nicht Google, und stuft die Funktion als wenig
wichtig ein. Sie wird deshalb erst nach Phase 3 entschieden. Möglicher Weg dann: Proton gibt den
Kalender als ICS-Link frei (Verfügbarkeit im Tarif prüfen), der Server ruft ihn ab und wandelt ihn
einmalig in Termine um, sodass die Apps keinen eigenen ICS-Parser brauchen.

Nicht vorgesehen: iOS, Play-Store-Veröffentlichung, Ende-zu-Ende-Verschlüsselung, Standort-Erinnerungen.

---

## 3. Projektstruktur (Zuständigkeiten = Ordner)

```
todo-planer/
  PLAN.md               dieses Dokument (Orchestrator)
  docs/                 DATENMODELL.md, LOGIK.md, SYNC.md, UI-LEITFADEN.md (Orchestrator)
  spec/
    schema/             Datenmodell als JSON Schema (Orchestrator)
    vectors/            gemeinsame Testfälle: Eingabe → erwartete Ausgabe (Orchestrator)
  server/
    src/                Apps-Script-Quellen (reine Logik getrennt von Google-Diensten)
    dev/                lokaler Testserver (Node) mit derselben Logik
    tests/
  web/
    src/core/           Logik in TypeScript, ohne UI und ohne Netz
    src/sync/           lokale Datenbank (Dexie), Outbox, Abgleich
    src/features/…      Oberfläche je Bereich
  android/
    core/               reine Kotlin-Logik (JVM-Modul ohne Android-Abhängigkeit)
    data/               Room, Outbox, Abgleich, Schlüsselablage
    app/                Compose-Oberfläche, Alarme, Teilen
```

Regel: Zwei Subagents schreiben nie gleichzeitig in denselben Ordner. `docs/` und `spec/` ändert
nur der Orchestrator; wer dort etwas braucht, meldet es.

---

## 4. Verträge (werden in Phase 0 ausformuliert)

### Datenmodell (Kurzfassung)

Jeder Datensatz: `id` (UUID, vom Client erzeugt), `updatedAt`, `deleted` (Löschen = markieren).
Beide Apps müssen Felder, die sie nicht kennen, beim Zurückschreiben unverändert erhalten.

- `project` – name, color, sortOrder, archived, viewMode (Liste/Board)
- `section` – projectId, name, sortOrder
- `task` – projectId, sectionId, parentId, title, description, priority (1–4), deadlineDate,
  deadlineTime (optional), durationMin, recurrence, completedAt, sortOrder, labelIds
- `label` – name, color
- `reminder` – taskId, kind (`absolute` | `beforeDeadline` | `beforeBlock`), at / offsetMin
- `timeBlock` – taskId, startAt, endAt (die Zuordnung im Planer)
- `completion` – taskId, completedAt (Verlauf, auch für wiederkehrende Aufgaben)
- `filter` – name, Kriterien (O6) · `template` – name, Inhalt (O15) · `settings` – Tageskapazität,
  Standard-Blocklänge, Wochenbeginn (O2)

Zeit: Zeitpunkte als UTC (ISO 8601); Deadlines als Datum + optionale lokale Uhrzeit.

Wiederholung: eigenes kleines Format statt RRULE (`freq`, `interval`, `weekdays`, `monthDay`,
Bezug Deadline oder Erledigung) – so hängen die beiden Umsetzungen nicht an zwei verschiedenen
Bibliotheken, sondern nur an den gemeinsamen Testfällen.

### Server-Schnittstelle

Ein einziger Aufruf per POST (Schlüssel im Rumpf, nie in der Adresse):

- `sync` – sendet Stand-Nummer + eigene Änderungen, erhält alle Änderungen seit dieser Nummer + neue Nummer
- `ping` – Verbindung und Schlüssel prüfen

Speicher: eine Tabelle mit Spalten `id`, `type`, `nummer`, `updatedAt`, `deleted`, `json` (maßgeblich ist `json`). Der Server vergibt
bei jeder Änderung eine fortlaufende Nummer (unter Sperre). Falscher Schlüssel → Ablehnung. Eine
Sperre nach Fehlversuchen gibt es bewusst nicht (256-Bit-Schlüssel; eine Sperre würde nur
ermöglichen, den Besitzer auszusperren). Verbindlich: `docs/SYNC.md`.

### Sync (in beiden Apps gleich)

1. Jede Änderung geht zuerst in die lokale Datenbank; der Datensatz wird als „noch nicht
   hochgeladen“ markiert (in Phase 0 so festgelegt statt einer getrennten Outbox-Liste).
2. Ein Abgleich = ein Aufruf: markierte Datensätze hochladen, Änderungen seit der gemerkten Nummer abholen.
3. Abgeholte Datensätze werden übernommen, außer die lokale Fassung ist noch markiert und neuer.
4. Konflikt: Die Fassung mit der jüngeren Änderungszeit (Uhr des Geräts) gewinnt, pro Datensatz.
   Lehnt der Server einen Upload als älter ab, schickt er die Gewinner-Fassung gleich mit zurück.
5. Auslöser: 2 s nach eigener Änderung, App/Tab kommt in den Vordergrund, alle 30 s im
   Vordergrund, Android im Hintergrund etwa alle 15 min.

### Benachrichtigungen

Eine Funktion `computeNotifications(daten, jetzt, horizont)` je Sprache, abgesichert über die
gemeinsamen Testfälle. Android plant daraus die nächsten ~60 Alarme (30 Tage) neu, sobald sich
Daten ändern, auch nach Neustart. Die Website zeigt Benachrichtigungen, solange sie offen ist.

Bekannte Grenze: Eine am Laptop angelegte Erinnerung kennt das Handy erst nach dem nächsten
Abgleich (App-Start oder Hintergrund-Abgleich etwa alle 15 min).

---

## 5. Phasen und Arbeitspakete

Modell je Paket (am 2026-11-15 auf Wunsch eine Stufe angehoben): **opus** für klar umrissene
Umsetzung, **fable** für heikle Logik, **sonnet** für Fleißarbeit. Haiku wird nicht eingesetzt.
**Seit 2026-11-24 (Wunsch des Nutzers): alle Subagents arbeiten mit opus**, auch wo die Tabellen
unten noch „sonnet“ nennen.

### Phase 0 – Fundament (Orchestrator selbst)

- Ordnerstruktur, `docs/DATENMODELL.md`, `docs/SYNC.md`, `docs/UI-LEITFADEN.md` (gemeinsame Farben,
  Prioritätsfarben, Begriffe – damit sich beide Apps gleich anfühlen)
- `spec/schema/` und erste `spec/vectors/` (Wiederholungen, Erinnerungszeiten, Ansichten, Sync-Zusammenführung)
- Leeres Web-Projekt und leeres Android-Projekt, die beide bauen und je einen Test ausführen
  (Android-Werkzeuge wie beim Zeitkonto: JBR von Android Studio, SDK, Gradle-Wrapper)

Fertig, wenn: Verträge liegen vor; `npm test` und `gradlew test` laufen grün durch.

**Erledigt am 2026-11-15.** Geprüft: Web – Typprüfung, 8 Tests, Lint, Build, Anzeige im Browser.
Android – `gradlew test :app:assembleDebug` erfolgreich (Tests in allen drei Modulen, Room über
KSP, Debug-APK). Nicht geprüft: Start der APK im Emulator oder auf einem Gerät.
Festgelegte Versionen: AGP 9.5.1, Gradle 9.6.0, Kotlin 2.4.21, KSP 2.3.14, Compose BOM 2026.09.00,
Room 2.8.5, `compileSdk` 37 (von den Bibliotheken verlangt), `targetSdk` 36, `minSdk` 26;
Web: React 19, Vite 8, TypeScript 6, Vitest 5, Tailwind 4.

### Phase 1 – Grundgerüst (parallel)

| AP | Inhalt | Ordner | Modell | Fertig, wenn |
|---|---|---|---|---|
| AP1 Server | `sync`/`ping`, Tabellen-Speicher hinter einer Schnittstelle, Nummernvergabe unter Sperre, Schlüsselprüfung, Einrichtung mit Schlüssel-Dialog, lokaler Testserver mit derselben Logik | `server/` | opus | besteht `spec/vectors/sync-server.json`; weitere Node-Tests grün (Seitenweise Abholen, Wiederholung desselben Uploads, Größenlimits); Testserver läuft |
| AP2 Web-Logik | Wiederholungen, `computeNotifications`, Ansichts-Abfragen, Sortierung | `web/src/core/` | opus | besteht alle `spec/vectors` |
| AP3 Web-Sync | Dexie-Schema, Outbox, Abgleich, Schnittstelle `Repository` für die Oberfläche | `web/src/sync/` | fable | Test mit zwei simulierten Geräten gegen den Testserver: Offline-Änderung, gleichzeitige Änderung, Löschen |
| AP4 Web-Oberfläche | Rahmen, Navigation, Kopplung (Adresse + Schlüssel, QR anzeigen), Listenansichten, Aufgaben-Editor, Projekte/Labels, S2/S5/S6/S7/S9 | `web/src/features/`, `web/src/app/` | opus | läuft gegen In-Memory-`Repository`; im Browser schmal und breit geprüft |
| AP5 Android-Logik | dasselbe wie AP2 in Kotlin | `android/core/` | opus | besteht alle `spec/vectors` |
| AP6 Android-Daten | Room-Schema, Outbox, Abgleich, Hintergrund-Abgleich (WorkManager), Schlüssel im Android-Keystore | `android/data/` | fable | dieselben Sync-Szenarien wie AP3 gegen den Testserver |
| AP7 Android-Oberfläche | Compose: Navigation, Kopplung per QR-Scan/Einfügen, Listenansichten, Editor, Projekte/Labels, S2/S5/S6/S7/S9 | `android/app/` | opus | im Emulator geprüft (Handy- und Tablet-Format) |

Reihenfolge (am 2026-11-15 angepasst; Nutzer: erst alles ohne Fable):

1. **Welle 1:** AP1, AP2, AP5 gleichzeitig (Server und beide Logik-Module).
2. **Welle 2:** AP4, AP7 gleichzeitig (beide Oberflächen). Sie bauen auf der fertigen Logik auf,
   statt Ansichten und Regeln vorläufig selbst nachzubauen.
3. **Welle 3:** AP3, AP6 (Sync, Fable) – brauchen den Testserver aus AP1.

Stand 2026-11-15 abends: Welle 1 und der Abgleich Web/Android (296 gemeinsame Testfälle) sind in
`main`. AP4 und AP7 (Opus) sind auf Wunsch des Nutzers **pausiert** (Zwischenstand committet auf
ihren Worktree-Zweigen `worktree-agent-a99b99fc993c68916` bzw. `worktree-agent-a2f6d51d6e794bd0a`,
dort per SendMessage fortsetzen). AP3 und AP6 laufen mit Fable vorgezogen.

Stand 2026-11-16: AP3 (Web-Sync, 437 Web-Tests) und AP6 (Android-Daten/Sync, 397 Android-Tests)
sind abgenommen und in `main`. Offen in Phase 1: AP4 und AP7 fortsetzen, danach Verdrahtung
(Oberflächen an `createSyncedStore` bzw. `DataModule`) und Durchstich Browser ↔ Emulator.

Stand 2026-11-16 nachmittags: AP4 (Website-Oberfläche, mit Sync verdrahtet, 484 Web-Tests) ist
abgenommen (im Browser schmal/breit, hell/dunkel geprüft) und in `main`. AP7 (Android-Oberfläche,
472 Android-Tests) ist abgenommen und in `main`. Durchstich gelungen: Aufgaben aus dem Browser
erscheinen im Emulator und umgekehrt (lokaler Testserver). **Phase 1 ist damit fertig.**
Echt-Test am selben Tag: Der Nutzer hat den Apps-Script-Server eingerichtet und Firefox (Website
über `localhost`) sowie das Pixel 8 (Debug-APK, selbst installiert) erfolgreich gekoppelt.

Stand 2026-11-16 abends: AP9 (Android-Planer, Fable begonnen, Opus beendet; 550 Android-Tests)
ist abgenommen und in `main`. AP12 übernimmt zusätzlich das Feld `plannerStartHour` in den
Android-Einstellungen.

Stand 2026-11-23: AP8 (Web-Planer, Opus; 579 Web-Tests, Planer-Logik mit den Kotlin-Testfällen
gleich) ist abgenommen und in `main`. Bewusste Unterschiede zu Android: breit sind Tag/3 Tage/Woche
wählbar, die Maus zieht ohne langes Drücken.

Stand 2026-11-23 nachmittags: AP10 (Android-Erinnerungen, Opus; 597 Android-Tests) ist
abgenommen und in `main`. Im Emulator pünktlich (≤ 3 s) bei weggewischter App, im Doze-Modus und
nach Neustart; „Erledigt“ aus der Benachrichtigung kommt beim Server an. Regeln in UI-LEITFADEN
„Festlegungen nach AP10“.

Stand 2026-11-23 abends: AP11 (Web-Benachrichtigungen, Opus; 630 Web-Tests) ist abgenommen und in
`main`. Im eingebauten Browser mit nachgebildeter Notification-API geprüft (zwei Tabs, Klick,
Schließen bei Erledigt/Gelöscht); Drosselung und Ruhezustand nur in Unit-Tests. Echter Test in
Firefox durch den Nutzer bestanden (Benachrichtigung pünktlich). Phase 2 ist fertig.

Stand 2026-11-23 (Phase 3): Vertrag für AP12 festgelegt – `dayLoad` in LOGIK.md 10 mit
`spec/vectors/dayLoad.json` (10 Fälle). AP12 (Sonnet; 645 Web-, 608 Android-Tests) ist abgenommen und
in `main`: Tagesauslastung und Überbuchungs-Warnung in beiden Planern, `plannerStartHour` in den
Android-Einstellungen. Dauer im Editor, Standard-Blocklänge und Kapazität gab es schon.

Stand 2026-11-23 abends: AP14 (Kanban, Opus; 665 Web-, 621 Android-Tests) ist abgenommen und in
`main`. Sync-Probe Website ↔ Emulator in beide Richtungen bestanden. Regeln in UI-LEITFADEN
„Festlegungen nach AP14“.

Vertrag für AP15 festgelegt: `filterView` in LOGIK.md 11 mit `spec/vectors/filterView.json`
(18 Fälle). AP15 (Filter, Opus; 699 Web-, 645 Android-Tests) ist abgenommen und in `main`;
Sync-Probe Website ↔ Emulator in beide Richtungen bestanden. Regeln in UI-LEITFADEN
„Festlegungen nach AP15“.

Vertrag für AP16 festgelegt (Nutzer wünscht Opus statt Sonnet): Vorlagen-Aufbau Version 1,
`templateFromProject` und `instantiateTemplate` in LOGIK.md 12 mit gemeinsamen Testfällen. Bis
AP16 zusammengeführt ist, melden beide Testläufer „kein Läufer“ für diese beiden.
AP16 (Vorlagen, Opus; 726 Web-, 663 Android-Tests) ist abgenommen und in `main`. Sync-Probe
Website → Emulator bestanden: Vorlage auf der Website gespeichert, daraus in Android ein Projekt
angelegt, gleiche Struktur auf beiden Seiten. Nachgetragen in LOGIK.md 12: Regeln für tolerantes
Lesen und Vorwärtsverweise bei `parentKey`, mit einem vierten Testfall. Regeln in UI-LEITFADEN
„Festlegungen nach AP16“.

Vorgaben für AP17 (Kürzel, Befehlspalette, Übersicht, Abschalten nach WCAG 2.1.4) in
UI-LEITFADEN. AP17 (Tastatur, Sonnet, nur Website; 795 Web-Tests) ist abgenommen und in `main`.
Auf `main` im Browser geprüft: `g d` und `Strg+K` → „pla“ → Enter. Regeln in UI-LEITFADEN
„Festlegungen nach AP17“.

AP18 (Teilen an, Opus, nur Android; 694 Android-Tests) ist abgenommen und in `main`. Bidi-Steuerzeichen
werden zusätzlich entfernt. Probe im Emulator mit dem Teilen-Intent, wie Chrome ihn sendet, über die
System-Auswahl. Teilen direkt aus Chrome blieb ungeprüft, weil die Zeitkonto-App im AVD den Browser sperrt
→ auf echtem Gerät nachholen. Regeln in UI-LEITFADEN „Festlegungen nach AP18“.

AP19 (Erledigt-Ansicht, Opus; 822 Web-, 713 Android-Tests) ist abgenommen und in `main`. Vertrag vorab
in LOGIK.md 13 (`completedView`, 7 Fälle). Sync-Probe bestanden: auf der Website erledigt, in Android unter
„Erledigt“ wieder geöffnet, danach in beiden Apps offen in „Uni“. Regeln in UI-LEITFADEN „Festlegungen nach AP19“.

AP20 (Papierkorb, Opus; 871 Web-, 750 Android-Tests) ist abgenommen und in `main`. Vertrag vorab: `deletedWith`,
Grabstein (DATENMODELL), LOGIK.md 14 (`deletionGroup`, `restoreCascade`, `trashView`, 20 neue Fälle). Sync-Probe bestanden:
Projekt mit Abschnitt, Unteraufgabe und Erinnerung auf der Website gelöscht, in Android wiederhergestellt → auf dem Server
alle Datensätze bis auf `updatedAt` wie vorher; vorher allein gelöschte Aufgabe blieb im Papierkorb; endgültig gelöscht →
nur noch der Umschlag, auf beiden Seiten weg. Regeln in UI-LEITFADEN „Festlegungen nach AP20“. Phase 3 ist damit fertig.

AP21 (Aufräumen, Opus; Server 88, Web 896, Android 770 Tests) ist abgenommen und in `main`. Vertrag vorab:
SYNC.md „Aufräumen“ (Grenze, Aufräumstand, Fehler `purge`, Nachziehen der Geräte), LOGIK.md 15 (`purgeSet`),
Einstellung `purgeMonths`; 16 neue Fälle. Sync-Probe bestanden: Datendatei 96 → 77 Zeilen; Android war offline,
sein offline geänderter Datensatz kam an, Entferntes kam nicht zurück. Nachgebessert: `cursor` = Höchststand, wenn
nichts mehr folgt. Vorfall: Der Agent hat einmal `npx tsc` ohne installierte Abhängigkeiten aufgerufen und so das
fremde Paket `tsc@2.0.4` geladen und ausgeführt – geprüft: offizieller Platzhalter des TypeScript-Teams, nur ein
Hinweistext, keine Installationsskripte. Echtes Apps Script (Auslöser, Blatt) wird bei der Inbetriebnahme geprüft.

AP22 (Feinschliff, Opus; Server 88, Web 906, Android 778 Tests) ist abgenommen und in `main`. Vorgaben vorab in
UI-LEITFADEN „Vorgaben für AP22“. Suche in beiden Apps gleich (Schalter „Erledigte einbeziehen“, offene zuerst),
Rückgängig-Leiste im Planer im Seitenfluss statt über der Einplan-Liste, dunkles Design nachgerechnet und
korrigiert, „Version 0.1.0“ in den Einstellungen. Belegt mit Screenshots (Emulator, Browser schmal und breit, hell
und dunkel). Gemeldete Kontrastmängel im hellen Design stehen in UI-LEITFADEN „Festlegungen nach AP22“. Das Paket
lief nach einem Nutzungslimit-Abbruch im selben Agenten weiter.

AP22b (Kontraste im hellen Design, Opus; Server 88, Web 939, Android 782 Tests) ist abgenommen und in `main`. Vorab
neue Tabellenrollen Feldrand und Abdunklung, Orange hell #C76A0A, Regel „Farben nie als Schrift“. Beide Apps
prüfen ihre Farben jetzt per Test gegen die Tabelle im UI-LEITFADEN. Selbst gezeichnete Kontrollkästchen der Website
nur in Chromium angesehen → Firefox im Echttest. Regeln in UI-LEITFADEN „Festlegungen nach AP22b“.

AP23 (Release-Bau, Opus; Server 88, Web 984, Android 783 Tests) ist abgenommen und in `main`. Vertrag vorab in
`docs/BETRIEB.md`. Website: `http://localhost:4280`, lokaler Server `web/scripts/serve.mjs` (nur Loopback, CSP),
Service Worker mit Update-Leiste, `Website-starten.cmd`. Android: Version 1.0.0 (Build 10000), Signatur nur aus
Umgebungsvariablen, `android/release.ps1`. Probe in Firefox 160 headless: Start ohne Server und Update-Leiste
bestanden; signierte APK im Emulator geprüft. Die CSP gegen echtes Apps Script prüfen wir bei der Inbetriebnahme.
Regeln in BETRIEB.md „Festlegungen nach AP23“.

`ANLEITUNG.md` (Einrichtung in sechs Schritten, Bedienung, Aktualisieren, Fehlerbehebung) und `PRUEFLISTE.md`
(Server, Website, App, Abgleich; 29 Punkte) stehen im Repo-Wurzelordner. Offener Gedanke für die Nachbesserung:
Die Website fordert keinen dauerhaften Speicher an (`navigator.storage.persist()`); bei Speichermangel könnte
Firefox ihre Daten verwerfen. Die Daten liegen dann noch auf dem Server, nur Ungesendetes und die Kopplung fehlen.

Jeder Subagent arbeitet in einem eigenen Git-Worktree auf einem eigenen Zweig und committet
dort. In `main` führt nur der Orchestrator nach der Abnahme zusammen. So kommen sich parallele
Pakete bei `package.json`, Lock-Dateien und Gradle-Builds nicht in die Quere.

Gemeinsame Typen und die Schnittstelle zur Datenhaltung hat der Orchestrator vorab festgelegt:
`web/src/core/model.ts`, `web/src/core/repository.ts`,
`android/core/…/model/Records.kt`, `android/core/…/repo/Repository.kt`.

Danach verbindet der Orchestrator alles und prüft den Durchstich: Aufgabe im Browser anlegen →
erscheint im Emulator und umgekehrt.

**Früher Echt-Test:** Sobald AP1 steht, stellst du das Script einmal in deinem Google-Konto
bereit (Anleitung kommt mit). So zeigt sich früh, ob der Aufruf aus dem Browser und die
Antwortzeiten in der Praxis passen.

### Phase 2 – Planer und Benachrichtigungen

| AP | Inhalt | Ordner | Modell | Fertig, wenn |
|---|---|---|---|---|
| AP8 Web-Planer | Tages-/Wochenansicht, Aufgabenliste zum Hineinziehen, Block verschieben/Dauer ziehen/entfernen, Deadlines als Markierung | `web/src/features/planner/` | opus | per Maus im Browser geprüft; Blöcke erscheinen im Emulator |
| AP9 Android-Planer | Eigene Zeitleiste in Compose (Handy: Tag/3 Tage, Tablet: Woche), Aufgabe hineinziehen, verschieben, Dauer ziehen | `android/app/…/planner/` | fable | per Touch im Emulator geprüft; Blöcke erscheinen im Browser |
| AP10 Android-Benachrichtigungen | Exakte Alarme inkl. Berechtigungen, Aktionen S4, Neuplanen nach Neustart und Datenänderung | `android/app/…/notify/` | opus | im Emulator: Erinnerung feuert bei geschlossener App pünktlich; „Erledigt“ wirkt und synchronisiert |
| AP11 Web-Benachrichtigungen | Berechtigung, Auslösen bei offener Seite, Einstellungen | `web/src/features/notify/` | sonnet | Erinnerung erscheint in Firefox bei offenem Tab im Hintergrund |

### Phase 3 – bestätigte optionale Funktionen

Jedes Paket hat einen Web- und einen Android-Teil, die parallel an zwei Subagents gehen.
(AP13 war der externe Kalender, O4 – zurückgestellt, Nummer bleibt frei.)

| AP | Inhalt | Modell | Fertig, wenn |
|---|---|---|---|
| AP12 Dauer + Kapazität (O2) | Dauer im Editor, Standard-Blocklänge, Tageskapazität, Summe und Warnung je Tag im Planer | sonnet | Summen in gemeinsamen Testfällen; Warnung in beiden Apps sichtbar |
| AP14 Kanban (O5) | Board je Projekt, Spalten = Abschnitte, Karten ziehen | opus | Ziehen ändert Abschnitt und Reihenfolge und synchronisiert |
| AP15 Filter (O6) | Auswertung in beiden Logik-Modulen, Filter-Editor | opus | gemeinsame Testfälle für alle Kriterien grün |
| AP16 Vorlagen (O15) | Projekt als Vorlage speichern und daraus neu anlegen | sonnet | Rundlauf ergibt gleiche Struktur, auch geräteübergreifend |
| AP17 Tastatur (O16, nur Web) | Kürzel, Befehlspalette, Kürzel-Übersicht | sonnet | Kürzel greifen nicht in Textfeldern |
| AP18 Teilen an (O10, nur Android) | Text/Link empfangen, Schnelleingabe vorbefüllt | opus | Link aus dem Emulator-Browser legt eine Aufgabe an |
| AP19 Erledigt-Ansicht (O17) | Erledigte Aufgaben nach `completedAt` absteigend, gruppiert (Heute/Gestern/Diese Woche/Älter), Filter nach Projekt, Nachladen beim Scrollen; Haken = `reopenTask`. Wiederkehrende Aufgaben: `completion`-Einträge nur als Verlauf, ohne Wiederherstellen (nach AP21 nur noch innerhalb der Aufräum-Frist) | sonnet | wieder geöffnete Aufgabe erscheint in ihrer Liste und auf dem anderen Gerät |
| AP20 Papierkorb (O18) | Gelöschte Aufgaben und Projekte der letzten 30 Tage; „Wiederherstellen“ holt alles zurück, was mit demselben Löschen mitgelöscht wurde (Unteraufgaben, Erinnerungen, Blöcke, Abschnitte). „Endgültig löschen“ leert nur den Inhalt, die Löschmarkierung bleibt für den Abgleich. **Vorher legt der Orchestrator `restoreCascade` in LOGIK.md mit gemeinsamen Testfällen fest.** | opus | Wiederherstellen ergibt in beiden Apps denselben Stand wie vor dem Löschen, auch nach Abgleich |

### Phase 4 – Inbetriebnahme

Reihenfolge (vom Nutzer am 2026-11-24 bestätigt):

1. **AP21 Aufräumen** – zuerst, weil es Server und Abgleich ändert; so wird das Script nur einmal
   bereitgestellt. Vorher legt der Orchestrator die Regeln fest (siehe Tabelle).
2. **AP22 Feinschliff** – Reste aus Phase 1–3: Android-Suche blendet Erledigte aus wie die Website;
   Rückgängig-Leiste verdeckt am Handy nicht die Planer-Ablage; dunkles Design in beiden Apps
   durchsehen; Versionsnummer in den Einstellungen.
3. **AP23 Release-Bau** – Website: Service Worker und Manifest (Start ohne laufenden Server), feste
   Adresse, Startskript. Android: Signatur aus Umgebungsvariablen (Schlüsseldatei außerhalb des
   Repos), Version 1.0.0, Release-Build prüfen.
4. **`ANLEITUNG.md`** für Einrichtung und Bedienung, dazu eine Prüfliste für echte Geräte
   (`PRUEFLISTE.md`). *Erledigt 2026-11-24.*
5. **Inbetriebnahme durch den Nutzer** (Orchestrator leitet an): Script in seinem Google-Konto
   bereitstellen, Sync-Schlüssel in den Passwortmanager; Signaturschlüssel mit `keytool` erzeugen
   (Passwort nur vom Nutzer); APK auf Pixel 8 und Tab S8 bringen (kein USB-Zugriff durch Claude);
   Website starten, Geräte koppeln. *Erledigt 2026-11-24:* Server bereitgestellt (ein Auslöser
   `runDailyPurge`, „Jetzt aufräumen“ ok), Website auf `localhost:4280` gekoppelt (CSP mit echtem
   Apps Script ok), APK 1.0.0 auf Pixel 8 und Tab S8 installiert und gekoppelt. Nachgebessert:
   `release.ps1` bekam im Terminal der Claude-App ein leeres verdecktes Passwort → jetzt
   Windows-Dialog als Ersatz und sofortiger Abbruch ohne Passwort.
6. **Echttest nach Prüfliste** (Pixel 8, Tab S8, Firefox-Laptop): Samsung-Akkusparen, „Teilen an“
   direkt aus Chrome, TalkBack, dunkles Design, Abgleich über alle Geräte. Fehler → Nachbesserung.
   *Erledigt 2026-11-24:* alle Punkte in B, C und D ok, keine Fehler. A3 (nächtlicher Aufräumlauf)
   am 2026-11-25 nachsehen.
7. **Danach O4 Kalender:** ICS-Freigabe bei Proton prüfen, dann entscheiden.

**Nach dem Echttest – Wünsche des Nutzers (2026-11-24), noch nicht beauftragt:**

- **W1 Website, Sync-Symbol:** Klick auf das Sync-Symbol unten in der Seitenleiste
  (`SyncIndicator` in `web/src/app/Shell.tsx`) führt in die Einstellungen. Gewünscht: Der Klick
  gleicht sofort ab („aktualisieren“). Der Weg zu den Einstellungen bleibt über „Einstellungen“.
- **W2 Android, Wechsel zwischen Tabs:** Am Pixel 8 wirkt die App etwas langsam, weil jeder
  Wechsel der unteren Tabs animiert ist (Standard-Übergang von `NavHost` in
  `android/app/.../ui/AppRoot.kt`). Gewünscht: Tabs ohne oder mit sehr kurzem Übergang.
- ~~**W3 Website, dauerhafter Speicher:**~~ `navigator.storage.persist()` – vom Nutzer am
  2026-11-24 zurückgestellt (Nutzen gering, die Daten liegen auf dem Server).
- **W4 Android, App-Symbol:** Die App hat kein eigenes Symbol (kein `android:icon`, keine
  `mipmap`-Ressourcen), der Launcher zeigt das Android-Standardsymbol. Gewünscht: eigenes Symbol,
  als adaptives Symbol mit Vordergrund, Hintergrund und einfarbiger Fassung (Android 13
  „Designsymbole“). Motiv vom Nutzer am 2026-11-24 bestätigt: wie die Website
  (`web/public/icon.svg`, weißes Häkchen auf Petrol `#0F766E`).

W1, W2, W4 laufen als AP24 (Vorgaben in UI-LEITFADEN „Vorgaben für AP24“, Version 1.0.1).
**AP24 abgenommen (2026-11-25):** Merge b806518; Web 991 Tests (+7), Android 799 (+16), Server 88.
Sync-Symbol gleicht per Klick ab, Android-Tabs ohne Übergang, adaptives App-Symbol, Version 1.0.1.
Festlegungen in UI-LEITFADEN. Offen: am Pixel 8 mit dem Release-Bau prüfen, ob der Tab-Wechsel nun
flüssig wirkt (im Emulator dauert der Listenaufbau Heute/Eingang einen Frame von etwa 350–400 ms).

**Neue Wünsche (2026-11-25), noch nicht beauftragt:**

- **W5 Sichtbar ab:** Aufgaben erscheinen erst ab einem Startdatum, vor allem wiederkehrende.
  Beispiel: wöchentliche Aufgabe, taucht montags auf, Deadline donnerstags. Braucht ein neues Feld
  (Arbeitsname `startDate`) in DATENMODELL, Schema, LOGIK (Ansichten, Wiederholung verschiebt den
  Start um denselben Abstand wie die Deadline), gemeinsame Testfälle und Sync. Vor dem Start (vom
  Nutzer am 2026-11-25 entschieden): ausgeblendet in Heute, Eingang, Demnächst, Planer-Ablage und
  Filtern; in der Projektliste und der Suche blass mit „ab <Tag>“.
  **Vertrag steht (2026-11-25):** DATENMODELL `task.startDate`, LOGIK Abschnitt 16, Schema,
  Testfälle; UI-LEITFADEN „Vorgaben für AP25“. Läuft als **AP25** nach AP24, Version 1.1.0.
  **AP25 abgenommen (2026-11-25):** Merge fe74e04; Web 1016 Tests, Android 821, Server 88.
  Abgleich von `startDate` in beide Richtungen im Emulator belegt. Festlegungen in UI-LEITFADEN.
- **W6 Tablet-Oberfläche:** Die Android-App soll den Platz am Tab S8 besser nutzen. Vorlage vom
  Nutzer (2026-11-25): zwei Screenshots von Todoist am Tab S8 quer, dunkel. Was sie zeigen:
  - **Feste Seitenleiste links** (etwa ein Viertel der Breite) statt unterer Tab-Leiste: oben
    Einstellungen; Suche, Eingang, Heute, Demnächst, Filter & Labels; darunter „Meine Projekte“ mit
    `+`, Einklappen und Anzahl offener Aufgaben je Eintrag; ausgewählter Eintrag hervorgehoben.
    Rechts der Inhalt mit eigener Kopfzeile, Plus-Knopf unten rechts.
  - **Schnelleingabe** als Leiste unten im Inhaltsbereich (nicht über die Seitenleiste), Titel und
    darunter eine Reihe Chips: Projekt, Datum, Anhang, Priorität, Erinnerungen; Senden rechts.
  - Vorschlag des Orchestrators: Aufbau wie die Website im breiten Fenster (dort gibt es die
    Seitenleiste schon). Ab 840 dp Breite (Tab S8 quer) feste Seitenleiste; 600–840 dp (Tab S8
    hochkant) Navigationsleiste am Rand (Navigation Rail) mit denselben Zielen; darunter wie bisher.
    Nach W2 (AP24), weil beides `ui/AppRoot.kt` betrifft. **Vom Nutzer am 2026-11-25 bestätigt.**
  - **Schnelleingabe auch am Handy als Leiste** (Nutzer, 2026-11-25, mit Screenshot von Todoist am
    Pixel 8): abgerundete Leiste direkt über der Tastatur, Titelfeld oben, darunter Chips (`+` für
    weitere Felder, Projekt, Datum; bei Platz Priorität, Erinnerung), Senden-Knopf rechts in der
    Akzentfarbe. Der Rest der Ansicht bleibt sichtbar und abgedunkelt.
  - **Vorgaben stehen (2026-11-25):** UI-LEITFADEN „Vorgaben für AP26“; nur Android, Version 1.2.0.
    Läuft als **AP26** nach AP25.
  **AP26 abgenommen (2026-11-25):** Merge 6d73b41; Android 843 Tests (+22), Server 88; Web unverändert.
  Festlegungen in UI-LEITFADEN. Auf echten Geräten und im Release-Bau noch ungeprüft.

**Weitere Wünsche (2026-11-25), Entscheidungen des Nutzers, geplant als AP27 nach AP26:**

- **W7 Planer-Ablage mit allen Aufgaben, Eingang als Ordner.** Der Nutzer sieht Projekte als Ordner;
  der Eingang ist der Ordner für Allgemeines.
  - Ablage: eine Liste untereinander wie bisher, aber mit allen offenen, gestarteten Aufgaben ohne
    Block im sichtbaren Zeitraum, auch aus Projekten und ohne Deadline. Sortierung wählbar: **Deadline**
    (Vorgabe) oder **Priorität**.
  - Eingang „nur Darstellung“: erster, fester Ordner oben in der Projektliste; Seite im Aussehen einer
    Projektseite, ohne Abschnitte und Board. Keine Datenänderung.
  - Handy-Leiste unten: **Heute · Projekte · Planer · Mehr**; „Projekte“ ist die Ordnerliste mit dem
    Eingang zuerst.
- **W8 Erledigt und Papierkorb nach hinten.** Vorschlag des Orchestrators (Nutzer: „überlege, wo es
  passt“): Website und Tablet-Seitenleiste ohne diese beiden Einträge; sie stehen in den
  **Einstellungen** (Abschnitt „Erledigt und Papierkorb“) und bleiben über Befehlspalette und Kürzel
  erreichbar. Handy: unter **Mehr** im unteren Teil über den Einstellungen.
- **W9 Kopie:** „Duplizieren“ im Aufgabenmenü, öffnet den Editor der Kopie (Nutzer). Neue
  LOGIK-Funktion `duplicateTask` (Abschnitt 17) mit Testfällen.
- **W10 Aufteilen im Planer:** Restzeit (Dauer minus geplante Blöcke) bleibt in der Ablage (Nutzer);
  „Aufteilen …“ am Block; Unteraufgaben einzeln einplanbar. Ablage zeigt alle Aufgaben, nicht nur die
  der Deadline-Woche.
- **W11 Fehler:** Unteraufgaben im Board abhaken (aufklappbar über den Zähler „2/5“).
- **W12 Fehler:** Im Editor speichert `Strg+Enter` auch aus der Beschreibung heraus.
- **W13 Beschreibung unter dem Titel:** Auszug klein und gedämpft wie bei Todoist (Liste eine Zeile,
  Board zwei Zeilen); Aufzählungen behalten ihre Zeilen (bis drei bzw. vier).
- **W14 Einrücken per Ziehen:** Beim Umsortieren nach rechts ziehen macht eine Aufgabe zur Unteraufgabe
  der darüber, nach links wieder zur Hauptaufgabe (wie Todoist).
- Vorgaben: UI-LEITFADEN „Vorgaben für AP27“ (W7–W14). Beide Apps; Website 1.2.0, Android 1.3.0.
- **AP27 abgenommen (2026-11-25):** Merge 795c007; Web 1070 Tests, Android 881, Server 88.
  Festlegungen in UI-LEITFADEN. Ungeprüft: echte Geräte, Release-Bau, Einrücken per Ziehen im Android-Emulator.
- **W15 Ablage nach Ordnern (2026-11-25):** Planer-Ablage in aufklappbaren Gruppen nach Ordner und
  Abschnitt (Nutzer). Vorgaben: UI-LEITFADEN „Vorgaben für AP28“.
  **AP28 abgenommen (2026-11-25):** Merge 8c315d4; Web 1078, Android 889, Server 88; Website 1.3.0,
  Android 1.4.0. Festlegungen in UI-LEITFADEN.

**Weitere Wünsche (2026-11-26), geplant, noch nicht beauftragt:**

- **W16 Dauer in Stunden und als Summe:** Eingabe auch in Stunden („2h“, „1,5 h“, „1h30“, „1:30“,
  „90“ = Minuten). Hat eine Aufgabe kein eigenes `durationMin`, gilt die Summe der Dauern ihrer
  **offenen** Unteraufgaben (Nutzer). Ein eigener Wert überschreibt die Summe; Leeren stellt sie
  wieder her. Kein neues Feld. Neue LOGIK-Funktionen `parseDuration`, `formatDuration`,
  `effectiveDuration` mit Testfällen. Die Restzeit im Planer (W10) nutzt die wirksame Dauer und zieht
  auch die Blöcke der Unteraufgaben ab; die genaue Regel legt der Orchestrator in LOGIK fest.
- **W17 Standard-Erinnerung:** Deadline ohne Uhrzeit → 1 Tag vorher (also um `defaultReminderTime`
  am Vortag), mit Uhrzeit → 1 h vorher. Ohne Deadline keine. Zwei neue Felder in `settings`
  (Vorgabe 1440 bzw. 60 Minuten, „aus“ möglich), einstellbar in den Einstellungen. Gilt nur ab jetzt
  (Nutzer): Eine Aufgabe bekommt die Erinnerung, wenn sie eine Deadline bekommt und noch keine
  Erinnerung hat. Im Editor ist sie vorab sichtbar und lässt sich entfernen. Solange sie unverändert
  ist, folgt ihr Abstand dem Hinzufügen oder Entfernen der Uhrzeit. Kein Nachtrag für bestehende
  Aufgaben. Neue Funktion `defaultReminderOffset` mit Testfällen; Schema und `parseRecord` erweitert.
- **W18 Android, Töne je Priorität:** Vier Benachrichtigungskanäle P1–P4 statt einem. Am Anfang
  klingeln P1 und P2 mit Pop-up, P3 und P4 kommen stumm in die Leiste (Nutzer). Feiner einstellen
  lässt sich das in den Android-Einstellungen; die App verlinkt aus ihren Einstellungen auf jeden
  Kanal. Der alte Kanal wird entfernt, und der Berechtigungshinweis prüft alle vier.
- **W19 Zähler bei Projekten:** Jedes Projekt zeigt wie der Eingang die Zahl offener, schon
  gestarteter Hauptaufgaben. Das gilt für die Seitenleiste der Website, die Tablet-Seitenleiste und
  den Tab „Projekte“ am Handy. Eine 0 wird nicht angezeigt. Zählregel in LOGIK §4 mit Testfällen.
- **W20 Website, Anlegen im Planer:** Mit der Maus auf freier Fläche einen Zeitraum ziehen, mit
  Raster von 15 min und Vorschau. Beim Loslassen öffnet sich der Editor einer neuen Aufgabe im Eingang
  mit diesem Zeitblock. Speichern legt Aufgabe und Block an, `Esc` bricht ab. Ein einfacher Klick
  nimmt `defaultBlockMin`. Nur Website (Nutzer); bestehendes Ziehen von Blöcken und aus der Ablage
  bleibt unverändert.
- **W21 Ordner klar von Aufgaben unterscheiden (2026-11-27):** Projekt- und Prioritätsfarben sind
  dieselben Töne, daher verwechselbar. Projekte bekommen **überall** ein Ordner-Symbol in ihrer
  Farbe statt des Farbpunkts (Nutzer): Planer-Ablage, Seitenleisten, Tab „Projekte“, Projektangabe in
  Aufgabenzeilen, Projektauswahl; beide Apps. Labels und Filter behalten ihre Punkte, der Eingang sein
  Symbol. In der Planer-Ablage zeigen Aufgaben die Priorität als Ring wie der Erledigt-Kreis (Rand in
  Prioritätsfarbe, leichte Füllung) statt als gefüllten Punkt. Der Ring ist wie in den Listen ein
  Erledigt-Knopf (Nutzer). Erledigen läuft über denselben Weg wie in den Listen, mit Rückgängig, und
  bei wiederkehrenden Aufgaben über die nächste Fälligkeit. Ein Klick auf den Ring startet kein
  Ziehen. Außerdem treten die Ordner dort zu
  wenig hervor (Nutzer): Aufgabenzeilen in kleinerer Schrift als die Ordner-Kopfzeile, Ordnername
  halbfett. Den Zieh-Griff zeigt die Website nur beim Überfahren oder bei Fokus, Android zeigt ihn
  gedämpft. Abschnitte bleiben ohne Symbol.
- **W22 Planer, 3-Tage-Ansicht:** Weiterblättern (Pfeile, Kürzel, Wischen) springt nur einen Tag statt
  drei (Nutzer). Tag- und Wochenansicht bleiben. Beide Apps, in AP29.
- **W23 Board wie Google Keep (2026-11-28):** Waagerechtes Scrollen im Board ist lästig (Nutzer).
  Website und Android-Tablet (ab 600 dp) zeigen die Abschnitte als Kacheln in mehreren Spalten über
  die ganze Breite, ohne waagerechtes Scrollen. Kachelbreite wie bisher (Web `sm:basis-72`, Android
  300 dp). Die Spaltenzahl ergibt sich aus der Breite. Jede Kachel kommt der Reihe nach in die gerade
  kürzeste Spalte, bei Gleichstand die linke. Kacheln zeigen alle Karten in voller Höhe, die Seite
  scrollt senkrecht (Nutzer). Ziehen, Mitscrollen am Rand (jetzt senkrecht), „Ohne Abschnitt“ und
  `j`/`k` in Abschnittsreihenfolge bleiben. Auch am Handy (Website unter `sm`, Android unter 600 dp)
  scrollt das Board senkrecht statt waagerecht (Nutzer, 2026-11-28): Die Kacheln stehen dort in einer
  Spalte in voller Breite untereinander; das Wischen pro Spalte entfällt.
  **Ansicht am Handy getrennt (Nutzer):** Das Handy merkt sich Liste/Board je Projekt lokal und
  synchronisiert das nicht. Solange am Handy nie umgeschaltet wurde, gilt `project.viewMode`. So kann
  das Projekt am Handy in der Liste bleiben, während es auf Website und Tablet als Board erscheint.
  Website und Tablet schreiben weiter `project.viewMode`. In AP30.
- **W24 Verpasste Aufgaben zurück in die Ablage (2026-11-29):** Ist eine Aufgabe noch offen, obwohl
  alle ihre Blöcke vorbei sind, erscheint sie wieder in der Planer-Ablage, damit man sie neu
  einplanen kann (Nutzer). Sie steht in ihrem Ordner mit Hinweis „verpasst: Mo., 14:00“ (Nutzer).
  Der verpasste Block bleibt beim Neu-Einplanen stehen (Nutzer). Beide Apps.
  Vorgaben: UI-LEITFADEN „Vorgaben für AP31“. Dazu kommen die zwei kleinen Nachbesserungen aus
  AP30 („1 Woche“ und „Nach vorne/hinten“).
- **W25 Einzelnen Block abhaken (2026-11-29):** Ein Zeitblock lässt sich abhaken, ohne dass die
  Aufgabe erledigt wird (Nutzer). Kreis im Block (Nutzer), abgehakt blass mit Häkchen und
  durchgestrichen (Nutzer). Ein abgehakter Block gilt nicht als verpasst (W24). Neues Feld
  `timeBlock.doneAt` (Vertrag in DATENMODELL, Schema, LOGIK 21, Testfällen). Beide Apps, in AP31
  (Nutzer). Vorgaben: UI-LEITFADEN „Vorgaben für AP31“.
- Vorschlag Pakete, nacheinander:
  - **AP29** umfasst W16, W17, W19 und W22 in beiden Apps, mit Vertrag (LOGIK, DATENMODELL, Schema,
    Testfälle) und Vorgaben im UI-LEITFADEN vorab; Website 1.4.0, Android 1.5.0.
  - **AP30** umfasst W18 (nur Android), W20 (nur Website), W21 und W23 (beide Apps), ohne
    Vertragsänderung; Website 1.5.0, Android 1.6.0. Dazu auf Android der
    Erinnerungstext in Tagen („2 Tage vorher“ statt „48 h vor der Deadline“), siehe Festlegungen nach AP29.
  - **AP29 abgenommen (2026-11-27):** Merge f7fb526; Web 1203, Android 994, Server 88; Website 1.4.0,
    Android 1.5.0. Festlegungen in UI-LEITFADEN. Ungeprüft: echte Geräte, Release-Bau.
  - **AP30 abgenommen (2026-11-28):** Merge 6a2fa61; Web 1234, Android 1016, Server 88; Website 1.5.0,
    Android 1.6.0. Festlegungen in UI-LEITFADEN. Ungeprüft: echte Geräte, Release-Bau.
  - **AP31** umfasst W24, W25 und die Nachbesserungen aus AP30, beide Apps, mit Vertrag für W25
    (`timeBlock.doneAt`); Website 1.6.0, Android 1.7.0.

| AP | Inhalt | Modell | Fertig, wenn |
|---|---|---|---|
| AP21 Aufräumen (2026-11-23) | Endgültiges Entfernen aus der Tabelle nach einer Frist (Vorgabe 6 Monate, in den Einstellungen änderbar): gelöschte Datensätze, erledigte einmalige Aufgaben samt ihren Erinnerungen, Blöcken und Unteraufgaben, `completion`-Einträge. Server räumt per Zeitauslöser auf und meldet im Abgleich eine Grenze `purgedBefore`; Geräte entfernen dieselben Datensätze lokal und laden ältere nie wieder hoch. **Vorher legt der Orchestrator die Regeln in SYNC.md und LOGIK.md mit gemeinsamen Testfällen fest.** Nach AP20. | opus | Tabelle schrumpft; ein Gerät, das länger als die Frist offline war, bringt Entferntes nicht zurück; seine eigenen neuen Änderungen gehen nicht verloren |

---

## 6. Regeln für jeden Subagent-Auftrag

Jeder Auftrag enthält: Ziel, eigener Ordner, zu lesende Verträge (`docs/…`, `spec/…`),
Abnahmekriterium, verlangte Tests – und diese festen Regeln:

- Nur im eigenen Ordner schreiben; Vertragsänderungen nicht selbst vornehmen, sondern melden.
- Keine Geheimnisse in Dateien oder Ausgaben. Der Sync-Schlüssel wird nur zur Laufzeit eingegeben, nie protokolliert und nie in eine Adresse geschrieben.
- Eingaben prüfen (Web: Zod, Android: beim Einlesen, Server: jede Anfrage); Datenbankzugriff nur parametrisiert (Room/Dexie); Nutzertext nie als HTML einsetzen.
- Kein `rm -rf`, kein `sudo`, kein `--no-verify`, keine neuen MCP-Server oder Hooks.
- Oberflächentexte auf Deutsch, Code und Bezeichner auf Englisch.
- Keine Abhängigkeit hinzufügen, ohne sie im Bericht zu nennen (Name, Zweck, Lizenz).
- Abschlussbericht: geänderte Dateien, ausgeführte Tests mit Ergebnis, **was nicht getestet wurde**, offene Fragen.

Der Orchestrator nimmt jedes Paket selbst ab: Tests, Blick in den Browser bzw. Emulator,
Durchsicht auf Sicherheit. Erst danach gilt es als fertig.

---

## 7. Risiken

- **Zwei Apps laufen auseinander:** Gegenmittel sind `spec/vectors`, der UI-Leitfaden und die Regel, dass jede Funktion in beiden Apps im selben Paket entsteht.
- **Apps Script aus dem Browser:** Aufruf über Weiterleitung und ohne Vorab-Anfrage muss in echtem Firefox funktionieren → früher Echt-Test nach AP1. *Erledigt 2026-11-16: Kopplung aus Firefox funktioniert.*
- **Antwortzeit und Kontingente von Apps Script:** Abfragen nur im Vordergrund und sparsam; „nichts Neues“ wird beantwortet, ohne die Tabelle zu öffnen.
- **Planer in Compose (AP9):** kein fertiger Baustein, Eigenbau – größtes Einzelpaket.
- **Exakte Alarme auf Android:** Hersteller-Akkusparen (v. a. Samsung) kann Alarme verzögern → auf dem Tab S8 testen.
- **Sync-Schlüssel im Browser:** liegt im Browser-Speicher des jeweiligen Rechners; nur auf eigenen Geräten koppeln. Schlüssel lässt sich am Server neu erzeugen.
- **Tabelle wächst:** Gelöschtes bleibt als Markierung liegen, Erledigtes bleibt stehen. Hartes Limit (10 Mio. Zellen ≈ 1,6 Mio. Zeilen) ist weit weg; spürbar langsamer wird ein Abgleich mit Änderungen erst ab etwa 30.000 Zeilen → AP21 Aufräumen.
