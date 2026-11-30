# UI-Leitfaden

Gilt für Website und Android-App, damit sich beide wie dasselbe Programm anfühlen. Die Website
setzt die Werte als CSS-Variablen um, die App als Compose-Theme (Material 3). Eigenes
Erscheinungsbild: Todoist ist Vorbild für die Bedienung, nicht für Aussehen, Namen oder Logo.

## Begriffe (Oberflächentexte, Deutsch)

| Begriff | Bedeutung |
|---|---|
| Eingang | Aufgaben ohne Projekt |
| Heute | überfällig + heute fällig oder eingeplant |
| Demnächst | die kommenden Tage |
| Planer | Kalender mit Zeitblöcken |
| Projekt, Abschnitt | Kategorie und ihre Unterteilung |
| Label | Schlagwort quer über Projekte |
| Filter | gespeicherte Ansicht |
| Aufgabe, Unteraufgabe | |
| Priorität 1–4 | 1 = höchste |
| Deadline | bis wann fertig |
| Zeitblock | wann erledigen (Planer) |
| Erinnerung | Benachrichtigung |
| Wiederholung | wiederkehrende Aufgabe |
| Erledigt, Rückgängig | |
| Gerät koppeln, Sync-Schlüssel | Verbindung zum Server |

Anrede: du. Kurze Sätze, keine Ausrufezeichen. Fehlermeldungen sagen, was passiert ist und was
man tun kann.

## Farben

Akzentfarbe (Schaltflächen, Auswahl, „Heute“-Markierung): Petrol.

| Rolle | Hell | Dunkel |
|---|---|---|
| Akzent | `#0F766E` | `#2DD4BF` |
| Text auf Akzent | `#FFFFFF` | `#042F2E` |
| Hintergrund | `#FAFAF9` | `#161615` |
| Fläche (Karten, Leisten) | `#FFFFFF` | `#1F1F1E` |
| Fläche erhöht (Dialoge) | `#FFFFFF` | `#292928` |
| Trennlinie | `#E7E5E4` | `#3A3A38` |
| Feldrand (Eingabefelder, Auswahl, Kontrollkästchen) | `#8A8580` | `#8A8580` |
| Abdunklung hinter Dialogen | `#000000` mit 40 % | `#000000` mit 60 % |
| Text | `#1C1917` | `#F5F5F4` |
| Text gedämpft | `#6B6661` | `#A8A29E` |
| Fehler / überfällig | `#C62828` | `#EF9A9A` |

Prioritäten (Rand und Füllung des Erledigt-Kreises, Fähnchen):

| Priorität | Hell | Dunkel |
|---|---|---|
| 1 | `#D93025` | `#F28B82` |
| 2 | `#C76A0A` | `#FBBC6A` |
| 3 | `#2F6FDE` | `#8AB4F8` |
| 4 | `#8A8F98` | `#9AA0A6` |

Farbschlüssel für Projekte, Labels, Filter (`color`-Feld):

| Schlüssel | Hell | Dunkel |
|---|---|---|
| `red` | `#D93025` | `#F28B82` |
| `orange` | `#C76A0A` | `#FBBC6A` |
| `yellow` | `#B58900` | `#FDD663` |
| `green` | `#2E8B57` | `#81C995` |
| `teal` | `#0F766E` | `#2DD4BF` |
| `blue` | `#2F6FDE` | `#8AB4F8` |
| `violet` | `#7C4DFF` | `#C5A8FF` |
| `pink` | `#D6336C` | `#F4A6C0` |
| `gray` | `#6B6661` | `#A8A29E` |

Unbekannter Farbschlüssel → `gray`. Farbe trägt nie allein die Bedeutung: Priorität zusätzlich als
Text („P1“) für Screenreader, überfällig zusätzlich als Wort oder Symbol.

## Maße und Schrift

- Raster 4: Abstände 4, 8, 12, 16, 24, 32.
- Eckenradius: 8 (Felder, Karten), 16 (Dialoge, untere Blätter), rund für Erledigt-Kreis und Chips.
- Tippfläche mindestens 48 × 48 (Android) bzw. 40 × 40 (Website mit Maus).
- Schrift: Systemschrift. Größen 12 (Hinweis), 14 (Nebentext), 16 (Aufgabentitel, Fließtext),
  20 (Seitentitel), 24 (große Überschrift).
- Aufgabenzeile: Erledigt-Kreis links, Titel, darunter eine Zeile Nebenangaben (Deadline, Zeitblock,
  Projekt, Labels, Wiederholungs-Symbol, Unteraufgaben-Zähler „2/5“).

## Aufbau

**Website breit (ab 900 px):** linke Seitenleiste (Eingang, Heute, Demnächst, Planer, Filter,
Projekte, Labels, unten Einstellungen + Sync-Status), rechts der Inhalt, Aufgaben-Editor als
Seitenfenster rechts.

**Website schmal und Android-Handy:** untere Leiste mit **Heute · Eingang · Planer · Mehr**
(„Mehr“ = Demnächst, Projekte, Labels, Filter, Suche, Einstellungen). Schwebende Schaltfläche „+“
für neue Aufgabe. Editor als Blatt von unten bzw. ganze Seite.

**Android-Tablet:** Navigationsleiste links statt unten, Liste und Editor nebeneinander.

## Verhalten

- **Neue Aufgabe:** Titel-Feld sofort im Fokus; darunter Chips für Deadline, Priorität, Projekt,
  Labels, Erinnerung, Dauer. Vorbelegung aus der aktuellen Ansicht (im Projekt → dieses Projekt;
  in „Heute“ → Deadline heute).
- **Erledigen:** Kreis antippen. Danach 5 s lang Leiste „Erledigt · Rückgängig“.
- **Löschen:** nie ohne Rückgängig-Möglichkeit; Projekte mit Inhalt zusätzlich mit Rückfrage.
- **Android-Wischgesten:** nach rechts = erledigen, nach links = Deadline wählen.
- **Deadline-Auswahl:** Schnellwahl Heute / Morgen / Nächste Woche / Keine, darunter Kalender,
  Uhrzeit optional.
- **Wiederholung anlegen:** bei monatlich/jährlich `monthDay` immer setzen (Tag der Deadline).
- **Leere Ansichten** zeigen einen kurzen Hinweis statt nichts („Nichts für heute geplant“).
- **Sync-Status:** unauffällig (Symbol); nur Fehler und „nicht gekoppelt“ werden als Text gezeigt.
- **Laden:** Die Oberfläche liest nur aus der lokalen Datenbank, es gibt keine Ladebildschirme für
  Netzaufrufe.

## Datum und Zeit

- 24-Stunden-Zeit: `14:30`.
- Relativ, wo möglich: „Heute“, „Morgen“, „Gestern“; innerhalb der nächsten 6 Tage der Wochentag
  („Mittwoch“); sonst `Mi., 18. Nov.`; anderes Jahr `18. Nov. 2027`.
- Mit Uhrzeit: `Morgen 14:30`.
- Woche beginnt am Montag (einstellbar).
- Dauer: `45 min`, `1 h 30 min`.

## Planer

- Raster 15 min; Ziehen rastet auf 15 min.
- Neuer Block aus einer Aufgabe: Länge = `durationMin` der Aufgabe, sonst `defaultBlockMin`.
- Block zeigt Titel und Prioritätsfarbe als linken Rand; erledigte Aufgaben blasser.
- Deadlines erscheinen als Markierung im Tageskopf (ohne Uhrzeit) bzw. als Linie zur Uhrzeit.
- „Jetzt“-Linie am heutigen Tag; beim Öffnen wird zur aktuellen Uhrzeit gescrollt.
- Android: langes Drücken hebt eine Aufgabe/einen Block an, dann ziehen.

## Zugänglichkeit

- Kontrast Text/Hintergrund mindestens 4,5 : 1.
- Alles per Tastatur (Website) bzw. TalkBack (Android) bedienbar; jede Schaltfläche hat eine
  Beschriftung.
- Ziehen hat immer eine Alternative ohne Ziehen (z. B. „Einplanen …“ im Menü der Aufgabe).

## Festlegungen nach AP4 (2026-11-16)

- **Größengrenze im Editor:** Gezählt wird die JSON-Fassung in UTF-8. Warnung ab 80 % von 32 KiB
  (26 214 Byte); Speichern gesperrt über 32 KiB − 512 Byte (32 256 Byte). Die Reserve deckt Felder
  ab, die der Editor nicht kennt (neuere Versionen). Lehnt `write` trotzdem ab, bleibt der Editor
  offen und zeigt eine Meldung.
- **Importe (Website):** Oberflächencode darf Logikmodule direkt einbinden
  (`core/time`, `core/views` …), nicht nur über `core/index.ts`.

## Festlegungen nach AP7 (2026-11-16)

- **Sprache:** Die Android-App läuft fest mit deutscher Sprachregion, damit Datums- und
  Uhrzeitwahl zu den Texten passen.
- **Wochenbeginn:** wirkt auf „Nächste Woche“ und den Planer; das Raster der Material-Datumsauswahl
  bleibt bei Montag (bekannte Einschränkung).
- **Label-Ansicht und Suche:** ohne gewählte Sortierung nach `sortOrder`, dann `id`, quer über
  Projekte. Mit AP15 in beiden Apps angeglichen; Vorgabe ist dort „Eigene Reihenfolge“.
- **Erinnerungs-Dialog:** Der Hinweis „Benachrichtigungen werden in dieser Version noch nicht
  ausgelöst“ ist mit AP10/AP11 entfallen.

## Festlegungen nach AP9 (2026-11-16) – gelten für beide Planer

- **Erste Stunde:** Das Raster beginnt bei `plannerStartHour`, aber früher, wenn am angezeigten
  Zeitraum ein Block früher liegt (auch der Teil nach Mitternacht eines Blocks vom Vortag). Ändert
  sich die erste Stunde, bleibt dieselbe Uhrzeit im Blick (kein Springen).
- **Sommerzeit:** Raster in lokaler Wanduhrzeit; die Regel steht im Kopf von
  `android/app/.../domain/planner/PlannerLogic.kt` und gilt für die Website genauso.
- **Über Mitternacht:** Ein Block erscheint am Starttag bis 24:00 und am Folgetag ab 0:00. Ob eine
  Aufgabe „an diesem Tag schon eingeplant“ ist (Einplan-Liste), entscheidet nur der Starttag.
- **Einrasten:** Der Beginn rastet immer auf 15 min. Die Länge ist `durationMin` bzw.
  `defaultBlockMin` und muss kein Vielfaches von 15 sein; das Ende liegt dann zwischen den Linien.
  Dauer ziehen rastet das Ende auf 15 min, Mindestlänge 15 min.
- **Ohne Ziehen:** „Einplanen …“ (Datum, Start, Dauer) an jeder Aufgabe, „Verschieben …“ und
  „Block entfernen“ am Block, jeweils mit Rückgängig.
- ~~**Offen:** Auf dem Handy verdeckt die Rückgängig-Leiste die unteren Zeilen der Einplan-Liste.~~
  Erledigt mit AP22 (siehe Festlegungen nach AP22).

## Festlegungen nach AP10 (2026-11-23) – gelten sinngemäß auch für AP11

- **Prüfung beim Auslösen:** Eine fällige Erinnerung wird aus den aktuellen Daten neu berechnet
  (LOGIC.md 3). Angezeigt wird sie nur, wenn sie noch gilt, höchstens 1 min zu früh und höchstens
  12 h zu spät (z. B. Gerät war aus). Älteres wird still verworfen.
- **„Später (1 h)“:** nur lokal auf dem Gerät gespeichert, übersteht einen Neustart. Ein neues
  „Später“ ersetzt ein älteres derselben Erinnerung (`key`). Es verfällt, wenn die Aufgabe erledigt
  oder gelöscht ist (bei Wiederholungen: erledigt seit dem „Später“), wenn die Erinnerung gelöscht
  ist oder ihr Zeitpunkt mehr als 12 h zurückliegt.
- **„Erledigt“:** wie Abhaken (LOGIC.md 2, also auch Wiederholungen), ohne Rückgängig-Leiste;
  stößt sofort einen Abgleich an.
- **Aufräumen:** Benachrichtigungen erledigter oder gelöschter Aufgaben verschwinden nach jeder
  Datenänderung, auch nach einem Abgleich. Je Erinnerung (`key`) höchstens eine Benachrichtigung.
- **Erlaubnis:** einmal beim ersten Anlegen einer Erinnerung erfragen, danach nur über „Erlauben“
  im Editor bzw. in den Einstellungen.
- **Nur Android:** Alarme mit `setExactAndAllowWhileIdle` (nicht `setAlarmClock`, das den echten
  Wecker auf dem Sperrbildschirm verdrängt). Berechtigung `USE_EXACT_ALARM` ab Android 13,
  `SCHEDULE_EXACT_ALARM` nur bis Android 12; ohne sie ungenaue Alarme. Neu geplant wird bei
  Datenänderung, App-Start, Neustart, Uhrzeit-/Zeitzonenwechsel, App-Update und täglich.
- **Ungeprüft:** echte Geräte (Samsung-Akkusparen, Tab S8), Android ≤ 12, Uhrzeit-/Zeitzonenwechsel
  im Gerät → Phase 4.
- **Nur Website (AP11):** Benachrichtigungen nur bei offenem Tab, ohne Aktionsknöpfe und ohne
  Service Worker. Was beim Öffnen der Seite schon vorbei war, wird nicht nachgeholt; verpasste
  Erinnerungen bei offenem Tab (Ruhezustand, Drosselung) bis 12 h. Geprüft wird per Zeitgeber, alle
  30 s und bei Sichtbarkeit/Fokus. Mehrere Tabs: Anzeige unter `navigator.locks` mit geräte-lokaler
  Merkliste (`key` + Zeitpunkt, 24 h), dazu `tag = key`. Klick öffnet die Aufgabe im Editor.
- **Chrome auf Android** kann `new Notification()` nicht (nur mit Service Worker); die Seite fängt
  das ab. Auf dem Handy ist die App zuständig, nicht die Website.

## Festlegungen nach AP12 (2026-11-23) – gelten für beide Planer

- **Tagesauslastung** (`dayLoad`, LOGIC.md 10) im Kopf jedes angezeigten Tages, auch bei 0:
  „2 h 30 / 8 h“. Dauer-Format: „45 min“, „2 h“, „2 h 30“ (Minuten zweistellig, „1 h 05“).
  Bildschirmleser: „2 h 30 min von 8 h verplant“. Umbruch nur an „ / “, nie in einer Dauer.
- **Überbucht:** Warnfarbe, Warndreieck und Zusatz „+1 h 30“; Ansage „…, überbucht um 1 h 30 min“.
- **Kapazität 0:** nur die Summe, keine Warnung.
- Die Anzeige folgt Ziehen, Einplanen, Entfernen und Rückgängig sofort.
- Android-Einstellungen haben jetzt „Planer beginnt um“ (`plannerStartHour`, 0–23).

## Festlegungen nach AP14 (2026-11-23) – Board, gelten für beide Apps

- **Umschalter** Liste/Board im Projektkopf, gespeichert in `project.viewMode` (synchronisiert).
- **Spalte „Ohne Abschnitt“** steht vorne und erscheint, wenn sie Aufgaben hat, wenn das Projekt
  keine Abschnitte hat oder während des Ziehens als Ablageziel.
- **Karten:** offene Aufgaben ohne Elternaufgabe wie `projectView`; Unteraufgaben als „erledigt/alle“.
- **Verschieben ohne Zielposition** („Verschieben nach …“): ans Ende der offenen Karten der
  Zielspalte. Beim Spaltenwechsel wandern alle Unteraufgaben mit, auch erledigte; innerhalb der
  Spalte ändert sich nur `sortOrder`.
- **Ansage** beim Verschieben ist die Rückgängig-Meldung: „Verschoben nach „X“, Platz n von m“.
- **Ziehen:** Web Maus ab 4 px, Touch nach 350 ms langem Drücken, Esc bricht ab; Android langes
  Drücken; beide scrollen am Rand mit. Ohne Ziehen: Kartenmenü „Verschieben nach …“,
  „Nach oben/unten“ (keine Pfeiltasten auf Karten).
- **Layout:** Handy eine Spalte mit 85 % Breite und Einrasten; ab Web `sm` bzw. Android 600 dp
  mehrere Spalten (Android 300 dp), freies Scrollen.
- **Archivierte Projekte** (vom Nutzer am 2026-11-23 so entschieden): Projektseite in Liste und
  Board nur lesbar – kein Abhaken, Ziehen, Wischen, Hinzufügen, keine Abschnitts- oder
  ändernden Zeilenaktionen. Antippen öffnet den Editor; Ein-/Ausklappen und Anzeige-Sortierung
  bleiben. Projektmenü: Bearbeiten, Als Vorlage speichern (seit AP16), Wiederherstellen, Löschen; Hinweisbalken mit
  „Wiederherstellen“. Der Abhak-Kreis bleibt als Statusanzeige („Offen, nur lesbar“). Andere
  Ansichten (Heute, Suche, Planer …) bleiben bearbeitbar.

## Festlegungen nach AP15 (2026-11-23) – Filter, gelten für beide Apps

- **Filter-Ansicht** wie die Label-Ansicht: Sortierwahl mit Vorgabe „Eigene Reihenfolge“
  (`sortOrder`, `id`), Menü Bearbeiten/Löschen; Löschen ohne Rückfrage, mit Rückgängig.
- **Editor:** Name (1–60 Codepunkte), Farbe, Prioritäten, Projekte inkl. „Eingang“ (archivierte mit
  „(archiviert)“), Labels mit „irgendeins/alle“ (erst ab zwei Labels), Deadline, Eingeplant;
  „Keine Auswahl = alle“. Gelöschte Einträge erscheinen als „(gelöscht)“ und lassen sich abwählen.
  Live-Vorschau „n Aufgaben“.
- **Neue Aufgabe aus einem Filter:** Projekt nur, wenn genau eines gewählt, vorhanden und nicht
  archiviert ist (`inbox` → Eingang); Label nur, wenn genau eines vorhanden ist; Priorität nur, wenn
  genau eine gewählt ist.
- **Navigation:** Website-Seitenleiste „Filter“, Android unter „Mehr“; Reihenfolge per
  Nach oben/unten.
- ~~**Offen:** Die Suche auf Android zeigt erledigte Aufgaben immer mit an.~~ Erledigt mit AP22
  (siehe Festlegungen nach AP22).

## Festlegungen nach AP16 (2026-11-23) – Vorlagen, gelten für beide Apps

- **Als Vorlage speichern** im Projektmenü, auch bei archivierten Projekten (es ändert das
  Projekt nicht). Der Dialog nennt Name (vorbelegt mit dem Projektnamen), „Enthält n
  Abschnitte · m Aufgaben“ und was nicht übernommen wird. Der Inhalt wird beim Öffnen des Dialogs
  festgehalten. Größe: Warnung ab 80 %, über 32 KiB − 512 Byte wird nicht gespeichert (wie im
  Editor). Danach Meldung „Vorlage gespeichert“ mit Rückgängig.
- **Aus Vorlage anlegen:** Website über den Knopf „Aus Vorlage“ auf der Projekte-Seite, „Aus
  Vorlage …“ im Dialog „Neues Projekt“ und im Vorlagen-Menü; Android über den Kopf des Abschnitts
  „Vorlagen“ in der Projekt-Verwaltung, „Aus Vorlage …“ im Dialog „Projekt hinzufügen“ und im
  Vorlagen-Menü. Auswahl der Vorlage plus Projektname; das neue Projekt kommt ans Ende der Liste und
  öffnet sich. Rückgängig entfernt alles in einem Schritt. Vorlage einer anderen Version: „Diese
  Vorlage kann diese Version nicht lesen.“
- **Vorlagen-Verwaltung** unter den Projekten (Website: Projekte-Seite, Android:
  Projekt-Verwaltung), nach Name sortiert, je Zeile „n Abschnitte · m Aufgaben“; Menü „Projekt
  daraus anlegen“, Umbenennen, Löschen (ohne Rückfrage, mit Rückgängig). Den Inhalt einer Vorlage
  bearbeitet man nicht direkt, sondern speichert das Projekt neu als Vorlage.


## Vorgaben für AP17 (2026-11-23) – Tastatur, nur Website

**Kürzel**

| Taste | Wirkung |
|---|---|
| `q` oder `n` | Neue Aufgabe – mit denselben Vorgaben wie „Aufgabe hinzufügen“ der aktuellen Ansicht (Projekt, Label, Filter, Heute …); in archivierten Projekten ohne Projekt-Vorgabe |
| `/` | Zur Suche springen und das Suchfeld fokussieren |
| `Strg+K` (Mac `⌘K`) | Befehlspalette öffnen/schließen |
| `?` | Kürzel-Übersicht |
| `g` dann `h` / `e` / `d` / `p` / `s` / `f` / `l` / `o` | Heute / Eingang / Demnächst / Planer / Suche / Filter / Labels / Projekte (zweite Taste innerhalb 1,5 s) |
| `j` / `k` | Fokus auf nächste / vorige Aufgabenzeile der Ansicht (auch über Abschnitte und Board-Spalten hinweg, in Lesereihenfolge) |
| `e` | Fokussierte Aufgabe erledigen bzw. wieder öffnen, mit Rückgängig; nicht in nur lesbaren Ansichten |
| `Enter` | Fokussierte Aufgabe öffnen (wie Klick) |

**Wann Kürzel nicht greifen**
- Fokus in Eingabefeld, Textbereich, Auswahlliste oder `contenteditable`, auch bei offenem Menü.
- Ein Dialog oder die Befehlspalette ist offen (dort gelten nur deren eigene Tasten; `Esc` schließt).
- Mit gedrückter `Strg`-, `Alt`- oder `Meta`-Taste (außer `Strg/⌘+K`), bei `isComposing` und bei
  gehaltener Taste (`repeat`).
- `Strg/⌘+K` greift auch in Textfeldern, nicht aber in einem offenen Dialog; das
  Browser-Verhalten (Firefox: Suchleiste) wird dabei unterdrückt.
- Gelesen wird `event.key`, nicht `code`. So passt `?` auch auf deutscher Tastatur (`Umschalt+ß`).

**Abschalten (WCAG 2.1.4):** Einstellungen → „Tastatur“ → „Einzeltasten-Kürzel“ (Vorgabe an). Die
Einstellung gilt nur für diesen Browser (`localStorage`, wird nicht abgeglichen). Aus heißt: Alle
Kürzel ohne `Strg`/`⌘` sind aus. `Strg/⌘+K` bleibt.

**Befehlspalette:** Dialog mit Suchfeld oben, darunter eine Ergebnisliste (Muster Combobox mit Listbox).
- Ohne Eingabe:
  - **Aktionen:** Neue Aufgabe, Neues Projekt, Neues Label, Neuer Filter, Einstellungen,
    Tastenkürzel anzeigen
  - **Ansichten:** Heute, Eingang, Demnächst, Planer, Suche, Projekte, Labels, Filter
- Mit Eingabe kommen Projekte (nicht archiviert, nicht gelöscht), Labels und Filter hinzu.
- Treffer: Teiltext ohne Groß-/Kleinschreibung. Reihenfolge: erst Treffer am Wortanfang, dann die
  übrigen, je Gruppe in der Reihenfolge oben. Höchstens 50 Einträge.
- Bedienung: Pfeil hoch/runter bewegt die Auswahl, `Enter` führt aus, `Esc` schließt. Danach geht
  der Fokus zurück an seinen alten Platz.
- Kein Treffer: „Nichts gefunden“.
- Jede Zeile zeigt das Kürzel, falls es eines gibt.

**Kürzel-Übersicht:** Dialog „Tastenkürzel“ mit der Tabelle oben und dem Hinweis auf die
Einstellung. Erreichbar über `?`, die Befehlspalette und einen Link in den Einstellungen.

## Festlegungen nach AP17 (2026-11-24) – ergänzen die Vorgaben oben

- **„Auch bei offenem Menü“:** Kein Kürzel greift, solange der Fokus in einem Element mit der Rolle
  `menu`, `listbox`, `textbox` oder `combobox` liegt. Bei Kontrollkästchen, Optionsfeldern und
  Knöpfen greifen Kürzel.
- **Dialog offen** heißt: Es gibt ein `[role=dialog][aria-modal=true]` oder ein `alertdialog`. Das
  gilt auch für den Aufgaben-Editor. In der offenen Palette schließt `Strg/⌘+K` sie wieder.
- **`q`/`n`** nutzen dieselben Vorgaben wie das schwebende „+“ der Shell (`prefillFor`). Im Planer
  gibt es keine Vorgaben.
- **`j`/`k`** laufen über alle Zeilen mit `data-task-id` im Hauptbereich (auch Unteraufgaben und
  Board-Karten) und bleiben an den Enden stehen. Ohne Fokus springt `j` zur ersten, `k` zur letzten
  Zeile. Verschwindet eine Zeile nach `e`, geht der Fokus an die Nachbarzeile.
- **`Enter`** wird nicht abgefangen: Der fokussierte Titelknopf öffnet die Aufgabe. Das geht auch
  bei ausgeschalteten Einzeltasten.
- **Palette:** Alle Treffer stehen in einer Liste. Rechts zeigt jede Zeile die Art (Aktion,
  Ansicht, Projekt, Label, Filter) und das Kürzel. Die Pfeile laufen im Kreis.
- **Neue Dialoge (Projekt, Aus Vorlage, Label, Filter)** öffnet die Shell zentral, damit die
  Palette sie nutzen kann.

## Festlegungen nach AP18 (2026-11-24) – „Teilen an“, nur Android

- **Empfang:** nur `ACTION_SEND` mit `text/plain`; gelesen werden nur `EXTRA_TEXT` und
  `EXTRA_SUBJECT`. Eingaben gelten als fremd:
  - Zeilenumbrüche werden vereinheitlicht.
  - Entfernt werden Steuerzeichen (außer Zeilenumbruch und Tab), Bidi-Steuerzeichen
    (U+202A–202E, U+2066–2069) und einzelne Surrogate.
  - Gekürzt wird nach Codepunkten.
- **Vorbefüllung:**
  - Titel ist der Betreff, sonst die erste nicht-leere Zeile, immer einzeilig.
  - Links (`http(s)`) und der übrige Text kommen in die Beschreibung, ohne Dopplungen.
  - Wird der Titel gekürzt, steht die volle Zeile vorne in der Beschreibung.
  - Ein Betreff allein reicht. Sind Betreff und Text leer: „Nichts zum Übernehmen“.
- **Ablauf:**
  - Eigene Schnelleingabe in einer eigenen Task. Ziel ist der Eingang, ohne Deadline.
  - „Speichern“ zeigt „Aufgabe gespeichert“ und führt zurück in die teilende App.
  - Ein zweites Teilen bei geändertem Entwurf fragt „Neuen geteilten Text übernehmen?“.
  - Ein offener Editor in der App selbst bleibt unberührt.
  - Entwürfe des Editors überstehen Drehen und Prozess-Neustart (gilt für alle Editoren).

## Vorgaben für AP19 (2026-11-24) – Erledigt-Ansicht, beide Apps

- **Inhalt:** `completedView` (LOGIC.md 13). `weekStart` kommt aus den Einstellungen, `heute` und
  die Zone wie in den übrigen Ansichten. Die Liste aktualisiert sich bei Datenänderungen, auch
  nach dem Abgleich.
- **Navigation:**
  - Website: Seitenleiste „Erledigt“ nach „Suche“ (siehe Festlegungen nach AP19), Befehlspalette (Ansichten) und Kürzel `g` dann
    `c`. Die Kürzel-Übersicht wird ergänzt.
  - Android und schmale Website: unter „Mehr“.
- **Kopf:** Titel „Erledigt“ und die Auswahl „Projekt“ mit diesen Einträgen:
  - „Alle Projekte“ (Vorgabe)
  - „Eingang“
  - die Projekte nach Reihenfolge, archivierte am Ende mit „(archiviert)“; gelöschte fehlen
  
  Die Wahl gilt nur für die laufende Sitzung. Sie wird nicht gespeichert und nicht abgeglichen.
- **Gruppen:** Überschriften „Heute“, „Gestern“, „Diese Woche“ und „Älter“. Leere Gruppen fehlen.
- **Seiten:**
  - Anfangs werden 50 Einträge gezeigt. Kurz vor dem Ende kommen die nächsten 50 dazu.
  - Website zusätzlich: Knopf „Mehr laden“ am Ende, auch für Tastatur und Screenreader.
  - Die Gruppenüberschriften passen auch über Seitengrenzen.
- **Zeile „Aufgabe“:**
  - Abgehakter Erledigt-Kreis, dann der Titel im Stil erledigter Aufgaben.
  - Nebenangaben: Projekt (bzw. „Eingang“), bei Unteraufgaben „in: <Titel der Elternaufgabe>“, und
    die Erledigungszeit. Bei „Heute“ und „Gestern“ nur die Uhrzeit, sonst Datum und Uhrzeit nach
    „Datum und Zeit“.
- **Haken antippen** heißt Wiederöffnen mit `reopenTask`:
  - Ist die Elternaufgabe ebenfalls erledigt, wird auch sie wieder geöffnet, sonst stünde die
    Unteraufgabe unsichtbar unter einer erledigten.
  - Rückgängig ist ein Schritt für alles: Leiste „Wieder geöffnet · Rückgängig“.
  - Der Eintrag verschwindet aus der Liste.
  - Das gilt auch in archivierten Projekten, denn andere Ansichten bleiben bearbeitbar (nach AP14).
- **Zeile „Verlauf“** (wiederkehrende Aufgabe):
  - Statt des Kreises steht das Wiederholungs-Symbol, ohne Knopf und ohne Wiederherstellen.
  - Titel der Aufgabe.
  - Nebenangaben: „Fällig war <Datum>“ (falls `deadlineDate` gesetzt), dann Projekt und
    Erledigungszeit.
  - Zugänglicher Name, z. B. „<Titel>, wiederkehrend, erledigt <Zeit>“.
- **Antippen des Titels** öffnet den Editor der Aufgabe, bei beiden Arten.
- **Leer:**
  - „Noch nichts erledigt“
  - mit Projektwahl: „In diesem Projekt ist nichts erledigt“
- **Tastatur (Website):**
  - `j`/`k` laufen über alle Zeilen.
  - `e` öffnet Aufgabenzeilen wieder und wirkt auf Verlaufszeilen nicht.
  - `Enter` öffnet den Editor.

## Festlegungen nach AP19 (2026-11-24) – ergänzen die Vorgaben oben

- **Wiederöffnen mit Elternaufgabe** gilt überall, wo eine Aufgabe wieder geöffnet wird (Haken,
  `e`, Suche), nicht nur in der Erledigt-Ansicht. Eine erledigte, nicht gelöschte Elternaufgabe
  wird mit geöffnet, und Rückgängig ist ein Schritt.
- **Seitenleiste:** „Erledigt“ steht bei den Ansichten nach „Suche“, nicht unter „Filter“. Dort sah
  es wie ein gespeicherter Filter aus.
- **Projektwahl:** Ist das gewählte Projekt gelöscht, fällt die Wahl auf „Alle Projekte“ zurück.
- **Nachladen:**
  - Website: `IntersectionObserver` mit 600 px Vorlauf, dazu der Knopf „Mehr laden“ mit dem Zusatz
    „x von y angezeigt“ für Screenreader.
  - Android: Nachladen, wenn noch 10 Einträge fehlen.
- **Verlaufszeilen** tragen auf der Website `data-task-readonly`. `e` wirkt dort nicht.
- **Ungeprüft:**
  - echte Geräte, TalkBack und Screenreader
  - schmale Website im echten Browser
  - Nachladen mit vielen echten Einträgen (nur jsdom bzw. ViewModel)
  - die Sync-Gegenrichtung Android → Website

## Vorgaben für AP20 (2026-11-24) – Papierkorb, beide Apps

- **Inhalt:** `trashView` (LOGIC.md 14), die neuesten zuerst. Darüber steht der Hinweis
  „Gelöschtes bleibt 30 Tage im Papierkorb.“ Die Liste aktualisiert sich bei Datenänderungen.
- **Navigation:**
  - Website: Seitenleiste „Papierkorb“ nach „Erledigt“ und in der Befehlspalette (Ansichten).
    Ein Kürzel gibt es nicht.
  - Android und schmale Website: unter „Mehr“.
- **Zeile:**
  - Symbol für die Art: Aufgabe (Kreis) oder Projekt (Farbpunkt).
  - Titel bzw. Name, durchgestrichen.
  - Nebenangaben bei einer Aufgabe: Projekt bzw. „Eingang“, bei einer Unteraufgabe
    „in: <Elternaufgabe>“, und „mit n Unteraufgaben“, wenn die Gruppe welche enthält.
  - Nebenangaben bei einem Projekt: „n Aufgaben“ (Aufgaben der Gruppe).
  - Dazu „Gelöscht <Zeit>“: heute und gestern mit Uhrzeit, sonst mit Datum.
  - Die Zeile öffnet keinen Editor, Gelöschtes ist nur lesbar.
- **„Wiederherstellen“:**
  - Knopf in der Zeile, wirkt mit `restoreCascade` als ein Schritt.
  - Es erscheint die Leiste „Wiederhergestellt · Rückgängig“. Rückgängig schreibt die vorherigen
    Fassungen zurück, also wieder gelöscht mit `deletedWith`.
  - Kommt die Elternaufgabe mit zurück, lautet die Meldung „Wiederhergestellt, mit „<Elternaufgabe>““.
- **„Endgültig löschen“:**
  - Im Zeilenmenü bzw. als zweiter Knopf.
  - Vorher fragt ein Dialog: „„<Titel>“ endgültig löschen? Das lässt sich nicht rückgängig
    machen.“ Die Knöpfe heißen „Endgültig löschen“ (Gefahr) und „Abbrechen“ (Vorgabe-Fokus).
  - Danach werden alle Datensätze aus `deletionGroup` zu Grabsteinen. Ein Rückgängig gibt es nicht.
- **„Papierkorb leeren“:**
  - Im Kopf, nur wenn Einträge da sind.
  - Bestätigung: „Alle n Einträge endgültig löschen? Das lässt sich nicht rückgängig machen.“
  - Betroffen sind alle Einträge aus `trashView`. Ältere Löschungen außerhalb der 30 Tage bleiben
    für AP21.
- **Seiten:** wie in der Erledigt-Ansicht, je 50 Einträge mit Nachladen und auf der Website mit
  „Mehr laden“.
- **Leer:** „Der Papierkorb ist leer“.
- **Löschen anderswo:** Die Meldung nach dem Löschen bleibt wie bisher. Gelöschtes ist jetzt aber
  auch nach Ablauf der Rückgängig-Leiste noch 30 Tage wiederherstellbar.

## Festlegungen nach AP20 (2026-11-24) – ergänzen die Vorgaben oben

- **Grabsteine schreiben:** Beide Repository-Schnittstellen haben `writeTombstones`.
  - Alle Grabsteine gehen in einem Schreibvorgang. Die Rohfassung wird ersetzt, nicht über
    `mergeRecord` zusammengeführt.
  - `updatedAt` ist jetzt, mindestens aber der alte Wert + 1 ms. Der Datensatz wird als
    ungesendet markiert.
  - Ein nicht gelöschter Datensatz wird abgelehnt.
- **„Endgültig löschen“:** Website als zweiter Knopf in der Zeile, Android im Zeilenmenü (⋮).
  Danach kommt „Endgültig gelöscht“ bzw. „Papierkorb geleert“, ohne Rückgängig.
- **Bestätigung bei genau einem Eintrag:** „Den einen Eintrag endgültig löschen? …“.
- **Gelöschtes Projekt:** Liegt eine Aufgabe in einem gelöschten Projekt, zeigt ihre Zeile
  „Eingang“. So steht sie nach dem Wiederherstellen auch da.
- **Fokus im Dialog:**
  - Android: „Abbrechen“ bekommt den Fokus nur bei Tastaturbedienung. Im Touch-Modus vergibt
    Compose keinen Fokus.
  - Android-Liste: Tab überspringt die Zeilen, die Pfeiltasten erreichen sie.
- **Ungeprüft:**
  - TalkBack
  - echte Geräte
  - Firefox

## Vorgaben für AP21 (2026-11-24) – Aufräumen, beide Apps

- **Einstellungen**, Karte „Aufräumen“, im synchronisierten Teil:
  - Auswahl „Endgültig entfernen nach“ mit 1, 3, 6 (Vorgabe), 12 und 24 Monaten.
  - Speichert `purgeMonths`. Ein anderer gültiger Wert, etwa von einem anderen Gerät, erscheint
    als zusätzlicher Eintrag „n Monate“.
  - Hinweis darunter: „Erledigte Aufgaben, gelöschte Einträge und der Verlauf wiederkehrender
    Aufgaben werden nach dieser Frist endgültig vom Server entfernt. Der Server räumt einmal
    täglich auf. Neuere Änderungen bleiben erhalten.“
- **Diagnose** (Sync-Bereich der Einstellungen): „Aufgeräumt bis: <Datum>“, sobald ein
  `purgedBefore` gemerkt ist.
- **Erledigt-Ansicht und Papierkorb:** keine Änderung. Was entfernt ist, verschwindet einfach.
  Der Hinweis „Gelöschtes bleibt 30 Tage im Papierkorb.“ bleibt.
- **Neuabgleich nach `purge`:** keine eigene Meldung. Die Ansichten aktualisieren sich wie nach
  jedem Abgleich.

## Vorgaben für AP22 (2026-11-24) – Feinschliff, beide Apps

- **Suche (Android wie Website):** Schalter „Erledigte einbeziehen“ unter dem Suchfeld, Vorgabe aus.
  Aus: nur offene Aufgaben. An: offene zuerst, dann erledigte, wie auf der Website. Der Zustand
  gilt nur für die laufende Suche und wird nicht gespeichert. Damit entfällt der offene Punkt in
  „Festlegungen nach AP15“.
- **Rückgängig-Leiste im Planer (Handy):** Solange die Leiste sichtbar ist, bleiben alle Zeilen der
  Einplan-Liste erreichbar. Die Liste bekommt unten so viel zusätzlichen Platz wie die Leiste hoch
  ist, oder die Leiste sitzt über der Ablage. Die Leiste verdeckt keine Schaltfläche. Gilt sinngemäß
  für die Website bei schmalem Fenster. Damit entfällt der offene Punkt in „Festlegungen nach AP9“.
- **Dunkles Design:** Beide Apps in allen Ansichten dunkel durchsehen: Liste, Heute, Demnächst,
  Planer, Board, Filter, Suche, Erledigt, Papierkorb, Einstellungen, Editor, Dialoge, Befehlspalette
  (Website), Benachrichtigung (Android). Nur Farben aus der Tabelle „Farben“. Fest verdrahtete helle
  Farben, Text unter 4,5:1 (große Schrift und Bedienelemente unter 3:1) und unsichtbare Fokusrahmen
  werden behoben. Die Tabelle selbst bleibt; passt ein Wert dort nicht, wird es gemeldet.
- **Version:** In den Einstellungen ganz unten, nicht synchronisiert: „Version 0.1.0“. Die Zahl kommt
  aus genau einer Quelle je App: Website `web/package.json`, Android `versionName` in
  `android/app/build.gradle.kts`. AP23 ändert dann nur diese Stelle auf 1.0.0. Auf Android darunter
  in gedämpfter Schrift der `versionCode`: „Build 1“.

## Festlegungen nach AP22 (2026-11-24) – ergänzen die Vorgaben oben

- **Suche, beide Apps gleich** (`searchTasks`, je 5 gleiche Testfälle):
  - Ohne „Erledigte einbeziehen“ nur sichtbare Aufgaben (offen, Elternaufgabe vorhanden und offen).
  - Mit dem Schalter folgen danach die übrigen nicht gelöschten Treffer, deren Elternaufgabe (falls
    vorhanden) da und nicht gelöscht ist. Jeder Teil nach der gewählten Sortierung.
  - Die Website mischte vorher erledigte und offene Treffer; sie ist angeglichen.
- **Rückgängig-Leiste im Planer:** steht im Seitenfluss unter dem Raster. Schmal sitzt sie zwischen
  Raster und Einplan-Liste, breit unter dem Raster neben der Liste. Website: `NoticeSlot` in
  `web/src/app/undo.tsx`; Seiten ohne Slot behalten die schwebende Leiste. Android: eigener
  `SnackbarHost` in der Planer-Spalte. Wechselt man die Seite, solange sie steht, beginnt ihre Zeit neu.
- **Dunkles Design:**
  - Website: Feldränder über das Token `--field-border`, dunkel = „Text gedämpft“ (#A8A29E, 6,5:1),
    hell weiter die Trennlinie. Kontrollkästchen und Optionsfelder in der Akzentfarbe
    (`accent-color`).
  - Uhrzeit im Planer-Block in beiden Apps in Textfarbe statt gedämpft (vorher unter 4,5:1 bei P2).
  - Android dunkel nutzt nur Farben aus der Tabelle: Container = Akzent mit „Text auf Akzent“,
    Rand = gedämpft. FAB und Navigationsanzeige damit im Akzent wie auf der Website.
    Benachrichtigungsakzent dunkel #2DD4BF. Systemleisten-Hintergrund = Hintergrund der Tabelle.
  - Die Android-Rückgängig-Leiste bleibt im Material-Standard (dunkel als helle Fläche).
- **Version:** Website `__APP_VERSION__` per Vite `define` aus `web/package.json` (Form 1.2.3 wird
  beim Bauen geprüft). Android `BuildConfig.VERSION_NAME`/`VERSION_CODE` (`buildConfig = true`).
- **Offen (helles Design, gemeldet von AP22) – behoben mit AP22b**, siehe Festlegungen nach AP22b:
  - Feldränder nutzen die Trennlinie, nur 1,26:1 (Bedienelemente brauchen 3:1).
  - Orange (P2, `orange`) als Symbolfarbe 2,73:1.
  - Prioritätstext im Board-Chip unter 4,5:1 (P1 3,87, P2 2,40, P3 3,93, P4 2,83).
  - Android hell nutzt noch Farben außerhalb der Tabelle (#CCFBF1, #F0EFEE, Rand #8A8580).
  - Abdunklung hinter Dialogen (Scrim) fehlt in der Tabelle; dunkel kaum sichtbar.

## Vorgaben für AP22b (2026-11-24) – Kontraste im hellen Design, beide Apps

Die Tabelle „Farben“ ist dafür geändert: neue Rollen **Feldrand** und **Abdunklung**, Orange (P2 und
`orange`) hell jetzt `#C76A0A` (3,66:1 auf Hintergrund). Nachgerechnet nach WCAG 2.1.

- **Feldrand** `#8A8580` in beiden Modi für Rahmen von Eingabefeldern, Auswahlfeldern,
  Kontrollkästchen und Optionsfeldern (hell ≥ 3,5:1, dunkel ≥ 3,9:1 auf allen Flächen). Ersetzt auf
  der Website das Token `--field-border` aus AP22 (dunkel bisher „Text gedämpft“). Trennlinien
  zwischen Zeilen bleiben „Trennlinie“.
- **Prioritäts- und Projektfarben sind nie Schriftfarbe.** Text in Chips, Etiketten und Badges
  (z. B. Prioritäts-Chip im Board) steht in „Text“ oder „Text gedämpft“; die Farbe erscheint als
  Rand, Punkt, Fähnchen oder Füllung des Erledigt-Kreises. Ausnahme bleibt die Akzentfarbe.
- **Abdunklung** hinter Dialogen, Menüs als Blatt und der Befehlspalette: hell Schwarz mit 40 %,
  dunkel Schwarz mit 60 %.
- **Android hell** nutzt wie dunkel nur Tabellenfarben: Container = Akzent mit „Text auf Akzent“,
  `surfaceVariant`/`surfaceContainer*` = Fläche bzw. Fläche erhöht, `outline` = Feldrand,
  `outlineVariant` = Trennlinie.
- Danach in beiden Modi alle Ansichten wie in den Vorgaben für AP22 auf Kontrast prüfen.

## Festlegungen nach AP22b (2026-11-24) – ergänzen die Vorgaben oben

- **Farbtabelle ist geprüft:** `web/src/app/theme.test.ts` liest die Tabelle „Farben“ aus dieser Datei
  und vergleicht sie mit `theme.css`; `ThemeColorsTest.kt` prüft die Android-Rollen und dass die
  Material-Schemas nur Tabellenfarben enthalten. Wer die Tabelle ändert, ändert beide Apps mit.
- **Kontrollkästchen und Optionsfelder auf der Website** sind selbst gezeichnet (`appearance: none`
  in `theme.css`): Rand Feldrand, gewählt Akzent mit „Text auf Akzent“. Im Windows-Kontrastmodus
  (`forced-colors`) bleibt die Systemdarstellung. Nur in Chromium angesehen → Firefox im Echttest.
- **Android:** Checkbox und RadioButton über `ui/theme/FieldColors.kt` mit Feldrand. Labelnamen in
  Aufgabenzeile und Board gedämpft, nur das Symbol farbig. Abdunklung über
  `android:backgroundDimAmount`; `AppActivity` legt die Überlagerung nach dem App-Design an, nicht nur
  nach dem System.
- **Bekannt, kein Mangel:**
  - Hell sind „Fläche“ und „Fläche erhöht“ gleich (#FFFFFF). Das Android-Banner „Projekt archiviert“
    hebt sich hell kaum ab; Text und Schaltfläche bleiben lesbar.
  - Auswahl-Chips (Filter-Editor, Wochentage, Priorität im Editor) haben ungewählt den Rand
    „Trennlinie“; der Zustand ist über Füllung, Haken oder Text erkennbar.
  - P4 und `yellow` liegen hell knapp über 3:1 – nur als Symbolfarbe verwenden.
  - „Text gedämpft“ auf der getönten Planer-Fläche läge unter 4,5:1; dort steht deshalb „Text“.
- **Unzuverlässiger Test:** `Shortcuts.test.tsx` „arbeiten im Board über die Spalten hinweg“ schlägt
  etwa jeden fünften Lauf fehl, auch schon vor AP22b. Noch nicht behoben.

## Vorgaben für AP24 (2026-11-24) – Nachbesserung nach dem Echttest, beide Apps

- **Sync-Symbol (W1, beide Apps gleich):** `SyncIndicator` (Website `web/src/app/Shell.tsx`,
  Android `ui/AppRoot.kt`) ist eine Schaltfläche statt eines Links.
  - Gekoppelt (abgeglichen oder Fehler): Klick bzw. Tippen startet sofort einen Abgleich über denselben
    Weg wie der automatische Abgleich (nie zwei gleichzeitig; läuft schon einer, passiert nichts
    weiter). Das Symbol dreht sich wie bisher, solange er läuft.
  - Nicht gekoppelt: führt wie bisher in die Einstellungen.
  - Zugänglicher Name: „Jetzt abgleichen. Status: <Status>“ bzw. „Nicht gekoppelt. Einstellungen
    öffnen“; dazu ein Tooltip (Website `title`) „Jetzt abgleichen“.
  - Der Weg in die Einstellungen bleibt über den Eintrag „Einstellungen“.
- **Tab-Wechsel (W2, nur Android):** Wechsel zwischen den unteren Tabs (Heute, Eingang, Planer, Mehr)
  ohne Übergangsanimation. Andere Wechsel (in Unterseiten und zurück) höchstens 150 ms
  Überblendung. Die Systemeinstellung „Animationen entfernen“ wirkt weiter.
- **App-Symbol (W4, nur Android):** adaptives Symbol nach `web/public/icon.svg`:
  - Hintergrund Petrol `#0F766E`, Vordergrund das weiße Häkchen als Vektor, vollständig in der
    sicheren Zone (mittlere 66 dp von 108 dp).
  - Einfarbige Fassung (`<monochrome>`, Android 13 „Designsymbole“) = Häkchen.
  - `android:icon` und `android:roundIcon` im Manifest; minSdk 26, daher keine PNG-Fassungen.
  - Das Benachrichtigungssymbol bleibt.
- **Version 1.0.1:** Website `web/package.json` (und Lock-Datei), Android `versionName` 1.0.1,
  `versionCode` 10001 (Formel in OPERATIONS.md).

## Festlegungen nach AP24 (2026-11-25) – ergänzen die Vorgaben oben

- **Sync-Symbol:** Läuft schon ein Abgleich, bewirkt ein Klick nichts (Prüfung in der Oberfläche, weil
  `requestSync` sonst genau einen Abgleich nachholt). Android liest den Zustand erst beim Tippen, damit
  ein Doppeltippen keinen zweiten Abgleich auslöst. Website: `title` „Jetzt abgleichen“ nur gekoppelt.
  Android: Hinweis „Jetzt abgleichen“ beim langen Drücken, nur gekoppelt. Das Android-Symbol dreht
  sich nicht (hat es nie getan).
- **Übergänge Android:** Ziel ist ein Haupt-Tab oder eine wiederhergestellte Unterseite → kein
  Übergang; Öffnen einer Unterseite und Zurück dorthin → Überblendung 150 ms (`NAV_FADE_MS`); Zurück
  auf einen Haupt-Tab ohne Übergang. Logik in `navTransition()` (getestet).
- **App-Symbol:** Häkchen aus dem 512er-Raster der Website mit Faktor 9/64 umgerechnet, ein Test
  prüft die 66-dp-Zone. Ordner `mipmap-anydpi`.
- **Beobachtung (offen):** Im Emulator mit Debug-Bau braucht der Wechsel auf Heute/Eingang einen
  einzelnen Frame von etwa 350–400 ms (Listenaufbau), Planer/Mehr 65–81 ms. Am Pixel 8 mit dem
  Release-Bau ungeprüft; wirkt die App dort weiter träge, eigenes Paket zur Listenleistung.

## Vorgaben für AP25 (2026-11-25) – Sichtbar ab (W5), beide Apps

Regeln: DATENMODELL `task.startDate`, LOGIK Abschnitt 16. Vom Nutzer entschieden: vor dem Start
fehlt die Aufgabe in Heute, Eingang, Demnächst, Filtern, Labels und in der Einplanen-Ablage des
Planers; im Projekt (Liste und Board) und in der Suche erscheint sie blass mit „ab <Tag>“.

- **Editor:** neues Feld **„Sichtbar ab“** direkt unter der Deadline, mit derselben Datumsauswahl
  (Kurzwahl Heute, Morgen, Nächste Woche, Datum wählen) und „Entfernen“. Nur bei Aufgaben ohne
  Elternaufgabe; eine Unteraufgabe richtet sich nach ihrer Elternaufgabe. Leer = sofort sichtbar.
- **Prüfung beim Speichern:** Liegt „Sichtbar ab“ nach der Deadline, zeigt das Feld „Liegt nach der
  Deadline“ in Fehlerfarbe, und Speichern ist gesperrt. Wird die Deadline entfernt, bleibt der Start.
- **Wiederholung:** Hinweis unter dem Feld bei wiederkehrenden Aufgaben: „Rückt bei jeder Wiederholung
  mit“. Die Verschiebung macht `completeTask`.
- **Anzeige vor dem Start** (Projektliste, Board, Suche, Detail): Zeile mit derselben Blässe wie
  erledigte Aufgaben, aber ohne Durchstreichen, und ein Hinweis „ab Mo., 30.11.“ (Datumsformat wie
  die Deadline in der Zeile, Uhrsymbol nicht nötig). Abhaken bleibt möglich. Bildschirmleser:
  „Sichtbar ab Montag, 30. November“.
- **Einplanen-Ablage des Planers** (`PlannerTray` bzw. Android-Gegenstück): nur am heutigen Tag
  gestartete Aufgaben. Schon vorhandene Zeitblöcke bleiben im Raster sichtbar.
- **Zähler** (Seitenleiste, Badges, Tabs) zählen wie die zugehörige Ansicht.
- **Tageswechsel:** Die Ansichten rechnen mit dem aktuellen `heute`; wer die App über Mitternacht offen
  hat, sieht neu gestartete Aufgaben spätestens beim nächsten Neuzeichnen der Ansicht (wie Überfälliges).
- **Daten:** Ausnahme von LOGIK Abschnitt 7: AP25 ergänzt `startDate` in `web/src/core/model.ts`
  (`string | null`) und `android/core/…/model/Records.kt` (`LocalDate?`) neben `deadlineTime`.
  Beide Apps speichern Datensätze als JSON (Android `RecordEntity.json`), daher keine Datenbank-
  Migration: gespeicherte Aufgaben ohne Feld gelten beim Lesen als `null` (`parseRecord`).
  Sync und Server bleiben unverändert (der Server prüft nur den Umschlag).
- **Version 1.1.0:** Website `web/package.json` (und Lock-Datei), Android `versionName` 1.1.0,
  `versionCode` 10100.
- **Ältere App-Fassungen** behalten das Feld als unbekanntes Feld und zeigen die Aufgabe sofort. Darum
  beide Geräte und die Website zusammen aktualisieren.

## Festlegungen nach AP25 (2026-11-25) – ergänzen die Vorgaben oben

- **Speichern:** Beide Apps schreiben `startDate` immer mit, auch als `null`. Liegt der Start nach der
  Deadline, steht der Fehler sofort am Feld, und Speichern/Anlegen ist gesperrt.
- **Hinweis in der Zeile:** Datumsformat wie die Deadline in der Zeile („ab Montag“, „ab Morgen“,
  „ab Do., 3. Dez.“); das Beispiel „ab Mo., 30.11.“ in den Vorgaben gilt nicht. Bei einer Unteraufgabe
  zählt der spätere Start von Aufgabe und Elternaufgabe. Website blass mit `opacity-60`, Android mit
  gedämpftem Titel.
- **Android-Editor:** „Sichtbar ab“ ist ein Chip (Augensymbol) direkt hinter dem Deadline-Chip.
  Unteraufgaben haben kein Feld; ein vorhandener Wert bleibt beim Speichern erhalten.
- **Zähler:** Eingang, Heute und Labels zählen nur gestartete Aufgaben; Projektzähler zählen alle
  offenen, weil das Projekt sie blass zeigt.
- **Planer-Ablage:** Auch die Suche in der Ablage lässt nicht gestartete Aufgaben weg.

## Vorgaben für AP26 (2026-11-25) – Tablet-Aufbau und Schnelleingabe (W6), nur Android

Vom Nutzer bestätigt (PLAN.md, W6), Vorlage: Todoist am Tab S8 und am Pixel 8. Die Website bleibt
unverändert. Ersetzt für Android den Absatz „Android-Tablet“ unter „Aufbau“.

**Aufbau nach Fensterbreite** (`screenWidthDp`, Grenzen wie bisher in `AppRoot.kt`):

| Breite | Navigation | Editor |
|---|---|---|
| unter 600 dp (Handy) | untere Leiste wie bisher | ganze Seite |
| 600–839 dp (Tab S8 hochkant) | Navigationsleiste am Rand (Rail) wie bisher | ganze Seite |
| ab 840 dp (Tab S8 quer) | **feste Seitenleiste** links | Seitenfenster rechts wie bisher |

- **Seitenleiste** (ab 840 dp), Breite 280 dp, Hintergrund wie die Seitenleiste der Website im
  jeweiligen Design. Inhalt und Reihenfolge wie die Website (Abschnitt „Aufbau“ und Festlegungen
  nach AP19/AP20): App-Name oben; Eingang, Heute, Demnächst, Planer, Suche, Erledigt, Papierkorb;
  dann Abschnitte **Filter**, **Projekte**, **Labels**, je mit Überschrift und „+“ (legt an wie die
  bisherigen Wege unter „Mehr“); unten, abgetrennt, Einstellungen und das Sync-Symbol (Verhalten
  nach AP24). Zähler bei Eingang und Heute wie auf der Website (Anzahl wie die Ansicht, also ohne
  nicht gestartete Aufgaben). Projekte und Labels mit Farbpunkt; archivierte Projekte fehlen.
  Der gewählte Eintrag ist hervorgehoben (Akzentfarbe für Symbol und Text, Fläche wie auf der
  Website). Die Leiste scrollt für sich, wenn sie nicht passt. „Mehr“ gibt es in diesem Aufbau
  nicht; jede Seite ist direkt erreichbar.
- Wechsel zwischen Seitenleisten-Einträgen ohne Übergang (wie Tabs nach AP24). Beim Drehen des
  Tablets bleiben die geöffnete Seite und ein offener Editor erhalten.
- Bildschirmleser: Seitenleiste als Navigation, Einträge mit Zähler „Heute, 4 Aufgaben“.

**Schnelleingabe als Leiste** (alle Breiten):

- Jedes „+“, das bisher den Editor für eine neue Aufgabe öffnet (schwebende Schaltfläche in Listen,
  Projekt, Board), öffnet stattdessen die Schnelleingabe. Vorbelegung aus der Ansicht wie bisher (im
  Projekt dieses Projekt und ggf. Abschnitt, in Heute Deadline heute). Der Planer und „Teilen an“
  bleiben unverändert.
- **Form:** Leiste mit oben abgerundeten Ecken (16 dp), direkt über der Tastatur (`imePadding`),
  Hintergrund wie Dialoge. Handy und Rail: volle Breite. Mit Seitenleiste: nur über dem Inhaltsbereich,
  nicht über der Seitenleiste. Dahinter die Abdunklung aus der Farbtabelle; Tippen darauf oder Zurück
  schließt (ein schon getippter Titel geht dann verloren, wie bei Todoist; kein Nachfragen).
- **Animation** (Wunsch des Nutzers, 2026-11-25, wie Todoist): Die Leiste wächst aus dem „+“ heraus.
  Das „+“ verwandelt sich in die Leiste (Container-Transform: Form, Größe und Position gehen fließend vom
  runden Knopf in die Leiste über, der Inhalt blendet ein), die Abdunklung blendet gleichzeitig ein.
  Schließen läuft umgekehrt zurück ins „+“. Dauer 200 ms, Kurve „emphasized“ aus Material 3. Ausnahme
  von der 150-ms-Grenze aus AP24, nur für diese Leiste. Die Tastatur geht parallel auf, ohne dass die
  Leiste springt. Bei „Animationen entfernen“ erscheint sie sofort. Nach dem Senden bleibt die Leiste
  stehen (keine Animation). Wird die Leiste ohne sichtbares „+“ geöffnet, blendet sie nur ein.
- **Inhalt:** Titelfeld oben mit Fokus und Tastatur sofort offen, Hinweistext „Aufgabe“. Darunter eine
  waagrecht scrollbare Reihe Chips: **„+“** (weitere Felder), **Projekt**, **Datum**, **Priorität**,
  **Erinnerung**. Rechts der **Senden-Knopf**: runder Knopf in der Akzentfarbe mit Pfeil, gesperrt
  (blass), solange der Titel leer ist. Kein Sprach- und kein Anhang-Knopf.
- **Chips:** zeigen den gewählten Wert („Eingang“, „Heute“, „P1“ …) bzw. ihren Namen, gewählt in
  Akzentfarbe. Projekt: Auswahl wie im Editor (Eingang, Projekte, Abschnitte). Datum: Kurzwahl wie im
  Editor (Heute, Morgen, Nächste Woche, Datum wählen, Entfernen), setzt die Deadline. Priorität: P1–P4.
  Erinnerung: Auswahl wie im Editor; ohne Datum ist nur die absolute Erinnerung möglich. Die Auswahlen
  öffnen sich als Menü oder Dialog über der Leiste; die Tastatur darf dafür schließen und kommt danach
  zurück.
- **„+“** öffnet den vollen Editor für eine neue, noch nicht gespeicherte Aufgabe mit Titel und
  gewählten Werten; die Leiste schließt.
- **Senden** (Knopf oder Eingabetaste): legt die Aufgabe an (gleicher Weg wie der Editor, also Sync und
  Benachrichtigungen wie bisher). Die Leiste bleibt offen, das Titelfeld leert sich, die Chips gehen auf
  die Vorbelegung der Ansicht zurück, damit mehrere Aufgaben hintereinander gehen. Kurze Ansage für den
  Bildschirmleser „Aufgabe hinzugefügt“.
- Der Titel wird nicht ausgewertet (keine natürliche Spracheingabe, vom Nutzer abgelehnt).
- Bildschirmleser: Leiste als Dialog „Neue Aufgabe“; Chips mit Namen und Wert („Datum: Heute“);
  Senden-Knopf „Aufgabe hinzufügen“.

**Sonstiges:**
- Version Android **1.2.0**, `versionCode` 10200. Die Website bleibt bei ihrer Version.
- Tests: Aufbau je Breite (reine Logik wie `navTransition`), Inhalt der Seitenleiste, Vorbelegung und
  Zurücksetzen der Schnelleingabe, Senden gesperrt bei leerem Titel, „+“ übergibt die Werte an den Editor.

## Festlegungen nach AP26 (2026-11-25) – ergänzen die Vorgaben oben

- **Anlegen:** Editor und Schnelleingabe nutzen denselben Weg (`buildTaskRecords` in
  `ui/editor/TaskDraftLogic.kt`); „+“ übergibt Titel und Werte per `EditorRoute.quickDraft`.
- **Weitere „+“:** Auch „Neue Aufgabe“ im Abschnittsmenü und das „+“ einer Board-Spalte öffnen die
  Schnelleingabe (mit Abschnitt vorbelegt), ohne Container-Transform. „Unteraufgabe hinzufügen“ bleibt
  im Editor.
- **Mit Seitenleiste:** keine Zurück-Pfeile in den Kopfzeilen, kein Sync-Symbol oben in Heute/Eingang
  (es steht unten in der Seitenleiste). Die Überschriften Filter, Projekte, Labels öffnen die
  Verwaltungsseiten. Editor-Fenster 45 % des Platzes neben der Seitenleiste, 320–560 dp.
- **Schnelleingabe:** genau eine Erinnerung; wird das Datum entfernt, entfällt eine relative
  Erinnerung. Der Chip „Eingang“ ist nicht in Akzentfarbe (kein gewählter Wert). Mit offener Tastatur
  scrollt die Seitenleiste im verbleibenden Platz.

## Vorgaben für AP27 (2026-11-25) – Ordner, Planer-Ablage, Aufteilen, Kopie, Board, Tastatur, Beschreibung, Einrücken, Erledigt/Papierkorb (W7–W14), beide Apps

Vom Nutzer entschieden (PLAN.md, W7–W11). Keine Änderung an Datenmodell und Sync; neu in LOGIK nur
`duplicateTask` (Abschnitt 17, Testfälle `spec/vectors/duplicateTask.json`).

**Eingang als Ordner („nur Darstellung“):**
- Navigation (Website-Seitenleiste, Android-Seitenleiste ab 840 dp, Ordnerliste): Der Eingang steht
  nicht mehr oben bei den Ansichten, sondern als **erster Eintrag im Abschnitt „Projekte“**, mit
  Eingangssymbol statt Farbpunkt und Zähler wie bisher. Er lässt sich nicht umbenennen, löschen,
  archivieren, umfärben oder verschieben; sein Menü fehlt bzw. enthält nur, was für ihn Sinn ergibt.
- Die Eingang-Seite übernimmt Kopf und Aussehen der Projektseite (Titel mit Symbol, Sortierwahl wie im
  Projekt, „Aufgabe hinzufügen“), ohne Abschnitte, ohne Board-Umschalter und ohne Projektmenü.
- Auswahlen „Projekt“ (Editor, Schnelleingabe, Verschieben, Filter) zeigen den Eingang wie bisher
  als ersten Eintrag; Bezeichnung bleibt „Eingang“.
- Oberste Ansichten danach: **Heute, Demnächst, Planer, Suche** (Website und Android-Seitenleiste).

**Android-Handy und Rail:** untere Leiste bzw. Rail **Heute · Projekte · Planer · Mehr**. „Projekte“
öffnet die Ordnerliste (Eingang zuerst, dann die Projekte in ihrer Reihenfolge, archivierte wie bisher
eingeklappt). „Mehr“ enthält Demnächst, Labels, Filter, Suche und, abgetrennt im unteren Teil,
Erledigt, Papierkorb, Einstellungen. Projekte stehen nicht mehr unter „Mehr“. Teilen-an und
Benachrichtigungen, die bisher den Eingang öffnen, öffnen ihn weiter (unter dem Tab „Projekte“).

**Planer-Ablage („Einplanen“):**
- Kandidaten ohne Suchtext (Nutzer: „immer angezeigt, nicht nur in der Woche der Deadline“): alle
  sichtbaren, am Tag `heute` gestarteten offenen Aufgaben **und Unteraufgaben** aus allen Ordnern
  (Eingang und nicht archivierte Projekte), mit oder ohne Deadline, egal wann fällig. Ausgenommen:
  - Aufgaben **mit** `durationMin`, deren nicht gelöschte Blöcke (alle, auch vergangene) zusammen
    mindestens `durationMin` lang sind (siehe „Aufteilen“ unten);
  - Aufgaben **ohne** `durationMin`, die im angezeigten Zeitraum schon einen Block haben (wie bisher).
  Die Suche bleibt wie bisher.
- Unteraufgaben stehen direkt unter ihrer Elternaufgabe, eingerückt; fehlt die Elternaufgabe in der
  Liste, steht die Unteraufgabe mit dem Titel der Elternaufgabe als Vorsatz („Umzug › Kartons“) an ihrem
  Sortierplatz. So lassen sich einzelne Unteraufgaben an verschiedenen Tagen einplanen.
- Eine Liste untereinander, ohne Gruppenüberschriften nach Herkunft. **Sortierung wählbar** über ein
  kleines Auswahlfeld im Kopf der Ablage: **„Deadline“** (Vorgabe): Überfälliges zuerst, dann nach
  `deadlineDate`, Aufgaben ohne Deadline am Ende; bei Gleichstand `priority`, Ordner (Eingang, dann
  Projektreihenfolge), `sortOrder`, `id`. **„Priorität“**: `priority`, dann wie „Deadline“. Die Wahl
  merkt sich das Gerät (wie die anderen Sortierwahlen).
- Jede Zeile zeigt wie bisher Deadline (überfällig rot) und zusätzlich den Ordner (Farbpunkt und
  Name, beim Eingang „Eingang“). Der Zähler „Einplanen (n)“ zählt die ganze Liste.
- Die Logik bleibt eine reine Funktion je App (`planningCandidates` bzw. Android-Gegenstück) mit Tests
  für beide Sortierungen, ausgeschlossene archivierte Projekte, nicht gestartete Aufgaben und schon
  eingeplante Aufgaben.

**Aufteilen im Planer (W10, Nutzer: „Restzeit bleibt in der Ablage“):**
- **Restzeit** einer Aufgabe mit `durationMin` = `durationMin` minus Summe der Längen ihrer nicht
  gelöschten Blöcke (alle, auch vergangene), nicht unter 0. Solange sie größer als 0 ist, bleibt die
  Aufgabe in der Ablage, mit „noch 3 h“ bzw. „noch 1 h 30 min“ in der Zeile (statt der Dauer).
- Ein neuer Block aus der Ablage bekommt die **Restzeit** als Länge (statt `durationMin`), höchstens
  wie bisher. Die Länge lässt sich wie bisher am Block ziehen; was fehlt, steht wieder in der Ablage.
- Am Block neu **„Aufteilen …“** (Menü des Blocks, Website und Android; Tastatur/TalkBack ohne Ziehen):
  Dialog mit der Länge des ersten Teils (15-min-Schritte, 15 min bis Blocklänge − 15 min, Vorgabe die
  Hälfte auf 15 min gerundet). Der Block wird auf diese Länge gekürzt; der Rest geht in die Ablage
  (bei Aufgaben mit `durationMin` über die Restzeit). Hat die Aufgabe kein `durationMin`, setzt
  „Aufteilen“ `durationMin` auf die bisherige Blocklänge, damit der Rest als Restzeit erscheint.
  Mit Rückgängig.
- Die Restzeit ist reine Anzeige- und Planerlogik je App (Tests in beiden Apps), keine LOGIK-Funktion.

**Kopie einer Aufgabe (W9, Nutzer: „Editor der Kopie öffnen“):**
- Neuer Menüpunkt **„Duplizieren“** im Menü jeder Aufgabe (Listen, Board, Suche, Editor-Menü), Website
  auch Kürzel `c` (fokussierte Aufgabe, wie `e`; nicht `Strg+D`, das legt in Firefox ein Lesezeichen an)
  und in die Kürzel-Übersicht aufnehmen.
- Legt die Kopie nach LOGIK Abschnitt 17 (`duplicateTask`, gemeinsame Testfälle) in einem Schreibvorgang
  an und öffnet sofort den Editor der Kopie; der Titel ist markiert, damit man ihn überschreiben kann.
- Rückgängig (Leiste wie beim Löschen) löscht die Kopie samt mitkopierten Unteraufgaben und
  Erinnerungen wieder.

**Unteraufgaben im Board abhaken (W11, Fehler):**
- Board-Karten zeigen bisher nur „2/5“. Neu: Tippen/Klicken auf diesen Zähler klappt die
  Unteraufgaben unter der Karte auf (eingerückt, mit Erledigt-Kreis wie in der Liste, Titel tippen
  öffnet den Editor); erneut tippen klappt zu. Abhaken wirkt wie in der Liste (mit Rückgängig).
  Erledigte Unteraufgaben bleiben durchgestrichen sichtbar, solange die Karte aufgeklappt ist.
- Aufgeklappt bleibt eine Karte, bis man sie zuklappt oder die Seite verlässt. Bildschirmleser: Zähler als
  Schaltfläche „Unteraufgaben anzeigen, 2 von 5 erledigt“.

**Speichern per Tastatur im Editor (W12, Fehler):**
- Website: `Strg+Enter` (Mac `⌘+Enter`) speichert bzw. legt an, egal welches Feld den Fokus hat,
  auch in der Beschreibung und im Unteraufgaben-Feld (ein dort getippter Unteraufgaben-Text wird
  vorher übernommen). Ist Speichern gesperrt (Fehler, Start nach der Deadline), passiert nichts außer
  der Fehleranzeige. `Enter` in der Beschreibung bleibt ein Zeilenumbruch. In Kürzel-Übersicht und
  als Hinweis (`title`) am Speichern-Knopf aufnehmen.
- Gilt genauso im Dialog „Neue Aufgabe“ und in anderen Dialogen mit mehrzeiligem Feld (z. B. Projekt
  mit Beschreibung, falls vorhanden).
- Android mit Hardware-Tastatur (Tablet): `Strg+Enter` im Editor speichert ebenso.

**Beschreibung in der Aufgabenzeile (W13, Vorlage Todoist):**
- Hat eine Aufgabe eine Beschreibung, steht ein Auszug klein und gedämpft (Farbe `muted`, eine Stufe
  kleiner als der Titel) direkt unter dem Titel und über der Zeile mit den Nebenangaben.
- Auszug: höchstens die ersten 200 Zeichen. Gewöhnlicher Text: Zeilenumbrüche und mehrfache
  Leerzeichen werden zu einem Leerzeichen. **Aufzählungen behalten ihre Zeilen** (Nutzer): Eine Zeile,
  die (nach Leerraum) mit `- `, `* `, `• ` oder einer Zahl mit Punkt (`1. `) beginnt, steht im Auszug
  auf einer eigenen Zeile, so wie getippt; Text davor bildet eine Zeile für sich. Leere Zeilen fallen weg.
- Höhe: Listen und Suche zeigen **bis zu drei Zeilen**, Board-Karten **bis zu vier**; jede Zeile wird
  einzeln mit „…“ abgeschnitten. Gibt es mehr Zeilen, endet die letzte gezeigte Zeile mit „…“. Ohne
  Aufzählung ist der Auszug in Listen eine Zeile, im Board bis zu zwei (Website `truncate`/`line-clamp`,
  Android `maxLines` + `Ellipsis`). Die Aufteilung in Zeilen ist eine reine Funktion je App mit Tests.
- Gilt für alle Aufgabenlisten (Heute, Eingang, Demnächst, Projekt, Labels, Filter, Suche, Erledigt)
  und das Board, auch für Unteraufgaben. Nicht in der Planer-Ablage und nicht in Planer-Blöcken.
- Erledigte und nicht gestartete Aufgaben: Auszug in derselben Blässe wie die Zeile, nicht
  durchgestrichen. Bildschirmleser liest den Auszug nach dem Titel.

**Per Ziehen zur Unteraufgabe machen (W14, Vorlage Todoist):**
- Gilt beim Umsortieren per Ziehen in Listen mit eigener Reihenfolge (Projektliste, Eingang; Sortierung
  „Eigene Reihenfolge“), Website und Android. Nicht im Board und nicht in Heute/Filtern.
- Beim Ziehen zeigt die Einfügelinie die Ebene: **nach rechts** gezogen (mindestens eine Einrückung,
  etwa 32 px bzw. 32 dp, über die Startposition hinaus) rückt die Linie ein, und die Aufgabe wird
  **Unteraufgabe** der Aufgabe direkt darüber (bzw. von deren Elternaufgabe, wenn darüber eine
  Unteraufgabe steht), an der Stelle der Linie. **Nach links** gezogen wird eine Unteraufgabe wieder
  eine Hauptaufgabe an der Stelle der Linie. Die Linie springt sichtbar zwischen den beiden Ebenen.
- Nur eine Ebene (DATENMODELL): Eine Aufgabe, die selbst Unteraufgaben hat, lässt sich nicht einrücken
  (die Linie bleibt auf Hauptebene). Über einer Hauptaufgabe ganz oben gibt es keine Einrückung.
- Beim Einrücken übernimmt die Aufgabe `projectId` und `sectionId` der neuen Elternaufgabe;
  `sortOrder` nach Abschnitt 6 zwischen den neuen Nachbarn. Alle übrigen Felder (Deadline,
  Wiederholung, Erinnerungen, Blöcke, Sichtbar ab) bleiben. Beim Ausrücken bleiben Projekt und
  Abschnitt der bisherigen Elternaufgabe. Mit Rückgängig.
- **Ohne Ziehen** (Zugänglichkeit): Menü der Aufgabe „Unteraufgabe von …“ (Auswahl einer Hauptaufgabe
  desselben Projekts bzw. des Eingangs, ohne solche mit eigenen Unteraufgaben-Sperre wie oben) und bei
  Unteraufgaben „Zur Hauptaufgabe machen“. Website zusätzlich Kürzel `Tab`/`Umschalt+Tab` auf der
  fokussierten Zeile in Listen mit eigener Reihenfolge, falls das mit der Fokusführung vereinbar ist;
  sonst weglassen und melden.
- Logik (Ziel-Ebene aus Zeigerposition, erlaubte Elternaufgabe, neue Felder) als reine Funktion je App
  mit Tests.

**Erledigt und Papierkorb (W8):**
- Website und Android-Seitenleiste (ab 840 dp): Einträge „Erledigt“ und „Papierkorb“ entfallen.
- **Einstellungen** bekommen oben einen Abschnitt „Erledigt und Papierkorb“ mit zwei Zeilen, die die
  Seiten öffnen (Website und Android, alle Breiten). Zurück aus diesen Seiten führt in die
  Einstellungen bzw. dorthin, woher man kam.
- Website: Befehlspalette (Ansichten) und Kürzel bleiben. Android-Handy: zusätzlich unter „Mehr“ (s. o.).
- Hinweise im Programm, die auf „Erledigt“ oder „Papierkorb“ in der Seitenleiste verweisen (Texte,
  Rückgängig-Leisten, Leer-Zustände), auf den neuen Ort anpassen.

**Version:** Website **1.2.0**, Android **1.3.0**, `versionCode` 10300.

## Festlegungen nach AP27 (2026-11-25) – ergänzen die Vorgaben oben

- **Website schmal:** Die untere Leiste der Website bleibt „Heute · Eingang · Planer · Mehr“; „Mehr“
  der Website behält Erledigt und Papierkorb. Die Seitenleiste markiert „Einstellungen“ auch auf den
  Seiten Erledigt und Papierkorb.
- **Android:** Der Sync-Hinweis sitzt in der Ordnerliste „Projekte“, nicht mehr im Eingang.
- **Ablage:** Sortierwahl Website `localStorage` `sort.planTray`, Android `DevicePrefs.traySort`.
  Ablage der Website ist `w-80` breit.
- **Duplizieren im Editor** speichert zuerst den Entwurf, dann wird kopiert.
- **Aufteilen:** Menüpunkt erst ab 30 min Blocklänge. Website Auswahlfeld, Android „Kürzer“/„Länger“.
  Hat die Aufgabe schon `durationMin`, bleibt es; ein Rest erscheint nur, solange die Blöcke zusammen
  kürzer sind.
- **Einrücken:** Die eingerückte Aufgabe kommt ans Ende der Unteraufgaben der neuen Elternaufgabe (nicht
  an die Stelle der Linie); Ausrücken setzt sie direkt hinter die frühere Elternaufgabe. Anzeige beim
  Ziehen: Versatz ±40 px/dp mit Akzentrand. Menü nur in Listen mit eigener Reihenfolge. `Tab`/
  `Umschalt+Tab` entfällt (Fokusführung).

## Vorgaben für AP28 (2026-11-25) – Planer-Ablage nach Ordnern und Abschnitten (W15), beide Apps

Vom Nutzer entschieden: Die Ablage („Einplanen“) zeigt ihre Aufgaben in **aufklappbaren Gruppen**
nach Ordner und darin nach Abschnitt (Unterordner). Ersetzt die „eine Liste untereinander“ aus den
Vorgaben für AP27; Kandidaten, Restzeit, Sortierwahl und Unteraufgaben-Regeln von AP27 bleiben.

- **Gruppen:** Eingang zuerst, dann die nicht archivierten Projekte in ihrer Reihenfolge. Innerhalb
  eines Projekts zuerst die Aufgaben ohne Abschnitt (ohne eigene Überschrift, direkt unter dem
  Projekt), dann je Abschnitt eine eingerückte Untergruppe in Abschnitts-Reihenfolge. Gruppen und
  Untergruppen ohne Kandidaten fehlen.
- **Kopfzeile** je Gruppe: Pfeil (auf/zu), Farbpunkt bzw. Eingangssymbol beim Ordner, Name, Anzahl
  der Einträge in Klammern bzw. gedämpft rechts. Klick/Tippen auf die ganze Kopfzeile klappt.
  Bildschirmleser: Schaltfläche „Arbeit, 12 Aufgaben, ausgeklappt“ (`aria-expanded`).
- **Auf/zu:** Vorgabe ausgeklappt. Der Zustand wird je Gerät gemerkt (Website `localStorage`, Android
  `DevicePrefs`), Schlüssel = Projekt- bzw. Abschnitts-id (Eingang: `inbox`). Ein zugeklappter Ordner
  verbirgt auch seine Abschnitte.
- **Innerhalb einer Gruppe** gilt die gewählte Sortierung (Deadline/Priorität) wie in AP27, ohne das
  Ordner-Kriterium. Unteraufgaben stehen eingerückt unter ihrer Elternaufgabe; fehlt die Eltern-
  aufgabe in der Ablage, steht die Unteraufgabe mit Vorsatz „Eltern › Kind“ in der Gruppe ihrer
  Elternaufgabe.
- **Zeilen:** Die Ordnerangabe in der Zeile (AP27) entfällt, weil die Gruppe sie zeigt. Deadline,
  „noch …“, Priorität bleiben.
- **Suche** in der Ablage: wie bisher eine flache Liste ohne Gruppen.
- „Einplanen (n)“ zählt weiter alle Einträge, auch in zugeklappten Gruppen.
- Ziehen ins Raster und „Einplanen …“ wie bisher, aus jeder Gruppe.
- Gruppierung als reine Funktion je App mit Tests (Reihenfolge der Gruppen, leere Gruppen fehlen,
  Unteraufgaben-Zuordnung, Sortierung innerhalb der Gruppe, archivierte Projekte fehlen).
- **Version:** Website 1.3.0, Android 1.4.0 (`versionCode` 10400).

## Festlegungen nach AP28 (2026-11-25) – ergänzen die Vorgaben oben

- Die Suche in der Ablage zeigt den Ordner weiter in der Zeile (dort gibt es keine Gruppe).
- Die Anzahl beim Ordner zählt alle Einträge samt seiner Abschnitte. Abschnitts-Kopfzeilen haben weder
  Farbpunkt noch Symbol und sind eingerückt.
- Unteraufgaben stehen in der Gruppe ihrer Elternaufgabe; gelöschte oder fremde Abschnitte zählen als
  „ohne Abschnitt“.
- Gemerkt werden die zugeklappten Schlüssel: Website `localStorage`
  `todo-planer.pref.planner.trayCollapsed` (JSON-Liste), Android `DevicePrefs`
  `planner_tray_collapsed` (String-Set). Schlüssel gelöschter Projekte/Abschnitte fallen beim nächsten
  Umschalten weg.

## Vorgaben für AP29 (W16, W17, W19) – 2026-11-27

Vertrag: LOGIC.md Abschnitte 18–20, DATENMODELL `settings`, Schema und Testfälle. Beide Apps.

**Dauer (W16):**
- **Editor:** Das Feld „Dauer“ wird ein Textfeld (Android: Texttastatur, nicht nur Ziffern). Es liest mit
  `parseDuration`. Ein gespeicherter Wert erscheint mit `formatDuration` („1 h 30 min“). Die Chips
  bleiben (15 min, 30 min, 1 h, 1 h 30 min), ebenso „Keine“. Bei leerem Feld und vorhandener Summe der
  Unteraufgaben ist der Platzhalter „Summe: 2 h 30 min“ und darunter steht gedämpft „aus den
  Unteraufgaben, eigener Wert ersetzt die Summe“. Sonst ist der Platzhalter „z. B. 90, 1,5 h, 1:30“.
- **Fehler** beim Speichern wie bei den anderen Feldern: „Dauer nicht erkannt, z. B. 90, 1,5 h oder 1:30“
  bzw. bei einem Wert außerhalb des Bereichs „Dauer zwischen 5 min und 24 h“. Die Prüfung muss nicht live
  beim Tippen laufen.
- **Anzeige:** Wo die Dauer bisher erscheint (Zeilen, Board, Planer), gilt die wirksame Dauer
  (`effectiveDuration`). Sie sieht aus wie eine eigene Dauer, ohne besonderes Zeichen. Alle
  Dauertexte kommen aus `formatDuration`; eigene Formatierer der Apps entfallen.
- **Planer:** Die Restzeit ist `remainingDuration` und ersetzt die Restzeit-Regel aus den Vorgaben für
  AP27. In der Ablage ist eine Aufgabe mit wirksamer Dauer und Restzeit 0 ausgeschlossen. Eine
  Aufgabe ohne wirksame Dauer ist ausgeschlossen, wenn sie im angezeigten Zeitraum einen Block hat (wie
  bisher). Ein neuer Block bekommt die Restzeit als Länge, sonst `defaultBlockMin`. „Aufteilen“ setzt
  `durationMin` nur, wenn die Aufgabe keine wirksame Dauer hat. Dass eine Hauptaufgabe und ihre
  Unteraufgaben zugleich in der Ablage stehen, ist gewollt (W10).
- `dayLoad` bleibt (zählt Blöcke).

**Standard-Erinnerung (W17, Nutzer: „nur ab jetzt“):**
- **Einstellungen**, Abschnitt mit der Bezugszeit `defaultReminderTime`, zwei Auswahlfelder:
  - „Standard-Erinnerung ohne Uhrzeit“: Aus, Am Tag der Deadline (0), 1 Tag vorher (Vorgabe),
    2 Tage vorher, 1 Woche vorher.
  - „Standard-Erinnerung mit Uhrzeit“: Aus, Zur Deadline (0), 15 min, 30 min, 1 h vorher (Vorgabe),
    2 h, 1 Tag vorher.
  - Ein Wert, der nicht in der Liste steht (von einem anderen Gerät), wird zusätzlich angezeigt.
  - Aus = −1.
- **Wann:** Eine Aufgabe (auch eine Unteraufgabe) bekommt beim Speichern eine Erinnerung
  `beforeDeadline` mit `offsetMin` = `defaultReminderOffset(…)`, wenn alle drei Bedingungen gelten:
  1. Sie hat nach dem Speichern eine Deadline.
  2. Vorher hatte sie keine, oder sie ist neu.
  3. Sie hat keine nicht gelöschte Erinnerung.

  Das gilt für jeden Weg, der eine Deadline setzt: Editor, Schnelleingabe, Teilen an, Datum-
  Schnellwahl in Menüs, Planer und Board.
- **Kein Nachtrag:** Bestehende Aufgaben ohne Erinnerung bekommen keinen. Nicht betroffen sind das
  Ändern einer vorhandenen Deadline, Kopie, Vorlage, Erledigen mit Wiederholung und Abgleich.
- **Editor:** Die Standard-Erinnerung erscheint sofort beim Setzen der Deadline in der Liste der
  Erinnerungen, als normaler Eintrag, und lässt sich ändern oder entfernen. Entfernt der Nutzer sie,
  kommt sie in dieser Bearbeitung nicht wieder. Solange sie unverändert ist:
  - Hinzufügen oder Entfernen der Uhrzeit stellt ihren Abstand auf den anderen Wert um bzw. entfernt
    sie, wenn der andere Wert „aus“ ist.
  - Entfernen der Deadline entfernt auch sie.
- **Schnelleingabe:** Wird ein Datum gewählt und ist noch keine Erinnerung gewählt, zeigt der Chip
  „Erinnerung“ die Standard-Erinnerung als gewählten Wert. Der Nutzer kann sie dort ändern oder
  entfernen; sonst gelten dieselben Regeln wie im Editor.
- Die Erlaubnis für Benachrichtigungen wird wie bisher beim ersten Anlegen einer Erinnerung erfragt,
  auch wenn es die Standard-Erinnerung ist.
- Die Regel „wann“ ist eine reine Funktion je App mit Tests: neu mit Deadline, Deadline nachträglich
  gesetzt, Deadline geändert, schon eine Erinnerung vorhanden, Einstellung aus, mit und ohne Uhrzeit.

**Zähler bei Projekten (W19):**
- Seitenleiste der Website, Tablet-Seitenleiste und Ordnerliste im Tab „Projekte“ am Handy zeigen bei
  Eingang und jedem Projekt rechts gedämpft die Zahl aus `folderCounts`. Der Eingang nutzt dieselbe
  Funktion. 0 wird nicht gezeigt.
- Bildschirmleser: „Uni, 4 offene Aufgaben“.
- Die Zähler der Planer-Ablage (AP28, Einträge der Ablage) bleiben, wie sie sind.

**3-Tage-Ansicht im Planer (W22, Nutzer):** Vor und zurück (Pfeile, Kürzel, Wischen) verschiebt
den Ausschnitt um **einen Tag**, nicht um drei. „Heute“ setzt wie bisher heute als ersten Tag. Tag- und
Wochenansicht bleiben unverändert (1 bzw. 7 Tage). Tests für den Schritt je Ansicht in beiden Apps.

**Version:** Website 1.4.0, Android 1.5.0 (`versionCode` 10500).

## Festlegungen nach AP29 (2026-11-27) – ergänzen die Vorgaben oben

- **Zähler:** Auch der Projektzähler in der Ordnerliste und in der Projektverwaltung (Android) nutzt
  `folderCounts`, zählt also nur gestartete Hauptaufgaben. Das ersetzt die frühere Zählung „alle
  offenen Aufgaben“ beim Projekt.
- **Wege der Regel „wann“:** Website nur der Editor (auch mit Vorbelegung aus „Heute“ und
  „Demnächst“), denn andere Wege setzen dort keine Deadline. Android: Editor, Schnelleingabe (auch aus
  „Teilen an“) und Datum-Schnellwahl im Listenmenü. Im Listenmenü schreibt die Aktion die Erinnerung
  im selben Schreibvorgang mit.
- Auf Android übersteht der Zustand der Standard-Erinnerung im Editor (vorgeschlagen bzw. entfernt)
  auch einen Prozess-Neustart.
- **Benachrichtigungs-Erlaubnis:** wird erfragt, sobald eine Standard-Erinnerung vorgeschlagen wird;
  auf der Website zusätzlich beim Speichern.
- **Neuer Block aus der Ablage bei Restzeit 0** (nur über die Suche erreichbar): Länge = wirksame
  Dauer, sonst `defaultBlockMin`.
- **Android-Dauer-Dialog:** Das Feld ist beim Öffnen fokussiert, damit der Platzhalter
  „Summe: …“ sichtbar ist.
- **Offen für AP30:** Android zeigt Erinnerungen im Format „48 h vor der Deadline“. Ab ganzen
  Tagen soll dort wie in den Einstellungen und auf der Website „2 Tage vorher“ stehen.
- Ungeprüft: echte Geräte, Release-Bau, Systemdialog der Erlaubnis, Folgen der Uhrzeit in der
  Android-Oberfläche (nur Unit-Tests), Auslösen der Benachrichtigungen.

## Vorgaben für AP30 (W18, W20, W21, W23) – 2026-11-28

Ohne Vertragsänderung (LOGIK, Schema und Testfälle bleiben). Hintergrund und Nutzerentscheidungen:
PLAN.md „Weitere Wünsche (2026-11-26)“.

**Töne je Priorität (W18, nur Android):**
- **Vier Kanäle** in einer Kanalgruppe „Erinnerungen“:

  | id | Name | Anfangswert |
  |---|---|---|
  | `reminders_p1` | „Priorität 1“ | `IMPORTANCE_HIGH`: Ton und Pop-up |
  | `reminders_p2` | „Priorität 2“ | `IMPORTANCE_HIGH` |
  | `reminders_p3` | „Priorität 3“ | `IMPORTANCE_LOW`: stumm, nur in der Leiste |
  | `reminders_p4` | „Priorität 4“ | `IMPORTANCE_LOW` |

  Danach entscheidet der Nutzer in den Android-Einstellungen; die App überschreibt seine Wahl nie.
  Der alte Kanal `reminders` wird beim Start gelöscht.
- Die Benachrichtigung nimmt den Kanal zur Priorität der Aufgabe beim Anzeigen. Ist die Priorität
  unbekannt oder ungültig, gilt P4.
- **Einstellungen**, Abschnitt „Benachrichtigungen“:
  - Vier Zeilen „Priorität 1“ … „Priorität 4“ mit dem aktuellen Zustand des Kanals: „Ton“, „Stumm“
    oder „Aus“.
  - Tippen öffnet die Systemseite dieses Kanals (`ACTION_CHANNEL_NOTIFICATION_SETTINGS`).
- **Berechtigungshinweis:** wie bisher bei fehlender App-Erlaubnis; zusätzlich, wenn alle vier
  Kanäle aus sind. Ein einzelner ausgeschalteter Kanal ist eine Entscheidung des Nutzers und zeigt
  nur „Aus“ in seiner Zeile.
- **Erinnerungstext:** Android beschreibt Abstände wie die Website und die Einstellungen,
  z. B. „2 Tage vorher“ statt „48 h vor der Deadline“. Der Wortlaut folgt der Website-Funktion.
  Das gilt überall, wo Android eine Erinnerung beschreibt: Editor, Schnelleingabe-Chip, Detail.
- **Tests:** Kanalwahl je Priorität als reine Funktion, Zustandstext je Wichtigkeit,
  Erinnerungstexte (min, h, Tage, Woche).

**Anlegen im Planer (W20, nur Website):**
- **Ziehen:** Maus oder Stift auf freier Fläche einer Tagesspalte drücken und ab 4 px ziehen. Das
  zeigt eine Vorschau:
  - Rechteck mit gestricheltem Rand in Akzentfarbe und Text „09:00–10:30“.
  - Raster 15 min, mindestens 15 min.
  - Auch nach oben ziehbar, nur innerhalb dieses Tages.
  - Am Rand scrollt das Raster mit.
  - Freie Fläche heißt: nicht auf einem Block und nicht auf seinem Griff.
- **Einfacher Klick** (unter 4 px): Beginn auf die angeklickte Zeit, abgerundet auf 15 min, Länge
  `defaultBlockMin`, gekappt am Tagesende.
- **Loslassen** öffnet den Editor „Neue Aufgabe“:
  - Projekt Eingang, Dauer leer. Die Dauer setzt der Block nicht, wie bei „Einplanen …“.
  - Oben eine Zeile „Zeitblock: Fr., 28. Nov., 09:00–10:30“ mit „×“ zum Entfernen.
  - Die Vorschau bleibt im Raster stehen, bis der Editor schließt.
- **Speichern** legt Aufgabe und Block in einem Schreibvorgang an; die Meldung lautet „Eingeplant“
  mit Rückgängig.
- **Abbrechen:** „Abbrechen“, `Esc` im Editor oder `Esc` während des Ziehens legt nichts an, die
  Vorschau verschwindet.
- **Unverändert:** Ziehen von Blöcken und aus der Ablage, Klick auf Blöcke. Touch legt nichts an,
  denn Wischen scrollt. Die Alternative ohne Ziehen bleibt „+“ und dann „Einplanen …“.
- **Tests:** Rasterung als reine Funktion (Ziehen nach unten und nach oben, Klick mit
  `defaultBlockMin`, Kappung am Tagesende, Mindestlänge); Editor speichert Aufgabe und Block; `Esc`
  in beiden Phasen; ein Klick auf einen Block legt nichts an.

**Ordner klar von Aufgaben unterscheiden (W21, beide Apps):**
- **Ordner-Symbol statt Farbpunkt** bei Projekten, überall in der Projektfarbe, gefüllt. Website
  16 px, Android 18 dp, Android-Symbol `Icons.Filled.Folder`. Es gilt in:
  - Seitenleisten und Tablet-Seitenleiste, Tab „Projekte“, Projektkopf
  - Projektverwaltung, Archiv
  - Projektauswahl in Editor, Schnelleingabe, „Verschieben nach …“ und Filter-Editor
  - Projektangabe in Aufgabenzeilen und Board-Karten
  - Planer-Ablage (Gruppen und Suchzeilen)
  - Erledigt und Papierkorb

  Unverändert bleiben:
  - die Farbauswahl im Projektdialog (Kreise, weil es um Farben geht)
  - die Punkte bei Labels und Filtern
  - das Symbol des Eingangs
  - Abschnitte ohne Symbol
- **Planer-Ablage, Ring statt Punkt:** Aufgabenzeilen zeigen die Priorität als Ring wie der
  Erledigt-Kreis der Listen: Rand in Prioritätsfarbe, Füllung dieselbe Farbe mit 15 %. Tippfläche
  40 px (Website) bzw. 48 dp (Android).
  - Der Ring ist ein Erledigt-Knopf auf demselben Weg wie in den Listen: Rückgängig-Meldung,
    Wiederholung über die nächste Fälligkeit, Unteraufgaben wie dort.
  - Häkchen beim Überfahren wie in den Listen.
  - Bildschirmleser wie in den Listen.
  - Drücken auf den Ring startet kein Ziehen.
- **Schrift in der Ablage:**
  - Ordner-Kopfzeile 16 halbfett.
  - Abschnitts-Kopfzeile 14 halbfett, gedämpft.
  - Aufgabentitel 14 (bisher 16), Nebenangaben 12.
  - Android entsprechend: `titleSmall`/SemiBold, `bodyMedium`, `bodySmall`.
- **Zieh-Griff in der Ablage:**
  - Website: nur sichtbar beim Überfahren der Zeile oder bei Fokus darin. Der Platz bleibt
    reserviert, nichts springt. Auf Geräten ohne Überfahren (`hover: none`) immer sichtbar.
  - Android: Griff in „Text gedämpft“ mit 60 % Deckkraft.
- **Tests:**
  - Ring als Knopf erledigt die Aufgabe, mit Rückgängig.
  - Drücken auf den Ring startet kein Ziehen.
  - An zwei Stellen je App: Ordner-Symbol statt Punkt.

**Board als Kacheln, senkrecht scrollend (W23, beide Apps):**
- **Kein waagerechtes Scrollen mehr**, auf keiner Breite. Jeder Abschnitt (und „Ohne Abschnitt“) ist
  eine Kachel: Kopfzeile wie bisher (Name, Anzahl, Menü), alle Karten in voller Höhe ohne inneres
  Scrollen, unten „+ Aufgabe hinzufügen“. „Abschnitt hinzufügen“ ist die letzte Kachel.
- **Breit** (Website ab `sm`, Android ab 600 dp):
  - Spaltenzahl n = max(1, ⌊(B + 12) / (288 + 12)⌋) bei Breite B (Website, px) bzw. Mindestbreite
    300 dp (Android).
  - Die Spalten teilen sich die volle Breite gleichmäßig, Abstand 12 px bzw. 12 dp.
  - Die Kacheln kommen in Abschnittsreihenfolge jeweils in die gerade kürzeste Spalte, bei
    Gleichstand in die linke (wie Google Keep).
  - Android darf dafür `LazyVerticalStaggeredGrid` mit `Adaptive(300.dp)` nutzen.
- **Schmal** (Handy): eine Spalte, Kacheln in voller Breite untereinander. Das Einrasten pro Spalte
  entfällt.
- **Reihenfolge für Tastatur und Bildschirmleser:** Die DOM- und Tab-Reihenfolge bleibt die
  Abschnittsreihenfolge, auch wenn die Kacheln versetzt stehen. Website also über Positionierung
  oder Grid mit festen Plätzen, nicht über CSS-Spalten. `j`/`k` laufen in Abschnittsreihenfolge.
- **Ziehen:**
  - Beim Ziehbeginn wird einmal neu verteilt, mit „Ohne Abschnitt“ als Ablageziel, falls diese
    Kachel neu erscheint.
  - Danach bleibt die Verteilung bis zum Ablegen fest; erst dann wird neu verteilt.
  - Mitscrollen jetzt senkrecht am oberen und unteren Rand. Ablageziel ist die Kachel unter dem
    Zeiger.
  - Sonst wie AP14 (Schwellen, `Esc`, „Verschieben nach …“, Ansage).
- **Neu verteilen** bei Größenänderung, Abhaken, Hinzufügen und Ein- und Ausklappen von
  Unteraufgaben (Website über `ResizeObserver`).
- **Ansicht am Handy getrennt** (nur Android, Fensterbreite unter 600 dp):
  - Der Umschalter Liste/Board schreibt nur lokal in `DevicePrefs` `board_view_mode_phone`, einen
    String-Set-Eintrag `<projectId>=list|board`. `project.viewMode` bleibt dabei unberührt.
  - Gibt es für das Projekt keinen lokalen Eintrag, gilt `project.viewMode`.
  - Ab 600 dp gilt und schreibt die App wie bisher `project.viewMode`.
  - Die Website bleibt unverändert und schreibt immer `project.viewMode`.
- **Tests:**
  - Spaltenzahl aus der Breite und Verteilung in die kürzeste Spalte als reine Funktion (Höhen
    rein, Spaltenzuordnung raus; Gleichstand links).
  - DOM-Reihenfolge = Abschnittsreihenfolge.
  - Die Verteilung bleibt während des Ziehens fest.
  - Am Handy ändert das Umschalten `project.viewMode` nicht, der lokale Eintrag hat Vorrang.

**Version:** Website 1.5.0, Android 1.6.0 (`versionCode` 10600).

## Festlegungen nach AP30 (2026-11-28) – ergänzen die Vorgaben oben

- **Ordner-Symbol:** 16 px / 18 dp; in Nebenangaben-Zeilen 14 px / 14 dp; im Projektkopf 20 px / 24 dp
  (so groß wie das Eingangssymbol). Die Projektauswahl im Web-Editor bleibt ein natives `<select>`
  mit dem Symbol daneben. Web-Board-Karten zeigen kein Projekt.
- **Anlegen im Planer:** Beim Ziehen wird der Beginn auf 15 min abgerundet und das Ende aufgerundet,
  damit beide berührten Felder dazugehören.
- **Kanäle:** Sind die App-Benachrichtigungen ganz aus, zeigen alle vier Kanalzeilen „Aus“.
  Erinnerungstexte auf Android folgen `formatOffset` der Website.
- **Android-Board:** Statt `LazyVerticalStaggeredGrid` ein eigenes `Layout` mit `TileArranger`,
  damit die Verteilung beim Ziehen fest bleibt und testbar ist. Die TalkBack-Reihenfolge läuft über
  `traversalIndex`.
- **Ablage Android:** Abschnittskopf `titleSmall` SemiBold, gedämpft.
- **Bekannt, offen (klein):**
  - 10080 min heißen in der Erinnerung „7 Tage vorher“, in der Auswahl „1 Woche vorher“.
  - Das Abschnittsmenü heißt weiter „Nach links/rechts“, obwohl Kacheln auch untereinander stehen.
  - Erscheint beim Ziehen „Ohne Abschnitt“, verteilen sich die Kacheln einmal neu (gewollt).
- **Ungeprüft:** echte Geräte, Release-Bau, Website per Touch.

## Vorgaben für AP31 (W24, W25 und zwei Nachbesserungen) – 2026-11-29, beide Apps

Vertrag: neues Feld `timeBlock.doneAt` für W25 (DATENMODELL, Schema, LOGIK Abschnitt 21, Testfälle
mit „(W25)“). Die Ablage samt „verpasst“ bleibt Planerlogik je App (wie AP27), keine LOGIK-Funktion.

**Verpasste Aufgaben zurück in die Ablage (W24, Nutzer):**
- **Verpasst** ist eine Aufgabe in der Ablage-Kandidatenmenge (sichtbar, gestartet, offen, Eingang oder
  nicht archiviertes Projekt), wenn
  - sie mindestens einen eigenen nicht gelöschten Block hat und
  - alle diese Blöcke vorbei sind (`endAt` ≤ jetzt) und
  - mindestens einer davon nicht abgehakt ist (`doneAt` = `null`, W25).

  Nur die eigenen Blöcke der Aufgabe zählen, auch bei Hauptaufgaben. Ein laufender Block (Beginn ≤
  jetzt < Ende) zählt nicht als vorbei.
- **Anzeige:**
  - Eine verpasste Aufgabe steht in der Ablage, auch wenn die bisherigen Regeln sie ausschließen
    würden: Restzeit 0, oder ohne wirksame Dauer schon ein Block an einem angezeigten Tag.
  - Sie steht wie jede andere in ihrem Ordner bzw. Abschnitt und in der gewählten Sortierung (Nutzer).
  - In der Nebenzeile steht vorne in Fehlerfarbe „verpasst: Mo., 14:00“, mit Datum und Beginn des
    zuletzt endenden nicht abgehakten Blocks im Format von „Datum und Zeit“ („Heute 14:00“, „Gestern 09:30“). Danach
    folgen Deadline und, falls größer als 0, „noch …“ wie bisher.
  - Bildschirmleser: „verpasst am Montag, 14:00“.
  - „Einplanen (n)“ zählt sie mit.
- **Neu einplanen:**
  - Der verpasste Block bleibt stehen (Nutzer). Ziehen aus der Ablage oder „Einplanen …“ legt einen
    **neuen** Block an.
  - Länge: die Restzeit, wenn sie größer als 0 ist; sonst die Länge des zuletzt endenden verpassten
    (nicht abgehakten) Blocks; höchstens 24 h.
  - Danach hat die Aufgabe einen künftigen Block und ist nicht mehr verpasst. Es gelten wieder die
    bisherigen Regeln, also verschwindet sie in der Regel aus der Ablage.
- **Aktualität:** Die Ablage rechnet „jetzt“ mindestens einmal pro Minute neu (wie die Jetzt-Linie).
  Eine Aufgabe erscheint also spätestens eine Minute nach Ende ihres letzten Blocks.
- **Unverändert:**
  - Erledigte Aufgaben erscheinen nie.
  - Vergangene Blöcke im Raster sehen aus wie bisher.
  - Die Suche in der Ablage zeigt den Hinweis ebenfalls.
- **Tests je App** (reine Funktion):
  - verpasst mit und ohne Dauer
  - Restzeit 0 und trotzdem verpasst
  - ein laufender Block zählt nicht
  - vergangener plus künftiger Block → nicht verpasst
  - gelöschter Block zählt nicht
  - Länge des neuen Blocks: Restzeit bzw. letzter verpasster Block
  - Text des Hinweises
  - Grenzfall `endAt` = jetzt → verpasst
  - alle vergangenen Blöcke abgehakt → nicht verpasst; einer von zweien abgehakt → verpasst, Hinweis
    nennt den nicht abgehakten

**Einzelnen Block abhaken (W25, Nutzer):** Ein Block lässt sich abhaken, ohne dass die Aufgabe
erledigt wird.
- **Kreis im Block** (Nutzer):
  - Links in der Kopfzeile jedes Blocks steht ein Kreis wie der Ring in der Ablage: Rand in
    Prioritätsfarbe, Füllung dieselbe Farbe mit 15 %. Website 14 px, Android 16 dp.
  - Die Tippfläche ist mindestens 24 px bzw. 40 dp groß und bleibt innerhalb des Blocks. Ist der
    Block dafür zu niedrig, entfällt der Kreis; dann bleibt das Menü.
  - Tippen setzt `doneAt` auf jetzt, erneutes Tippen setzt es auf `null`. Die Meldung lautet
    „Block abgehakt“ bzw. „Block wieder offen“, jeweils mit Rückgängig.
  - Drücken auf den Kreis startet kein Ziehen und öffnet nichts.
  - Abhakbar sind vergangene, laufende und künftige Blöcke.
  - Bei Blöcken erledigter Aufgaben entfällt der Kreis; sonst bleiben sie wie bisher.
- **Menü des Blocks:** neuer erster Eintrag „Block abhaken“ bzw. „Block wieder öffnen“ (Tastatur und
  Bildschirmleser ohne Kreis).
- **Aussehen** (Nutzer): Der Block bleibt stehen, mit 50 % Deckkraft, Häkchen im gefüllten Kreis und
  durchgestrichenem Titel. Verschieben, Größe ziehen, Aufteilen und Entfernen gehen weiter.
- **Bildschirmleser:**
  - Der Kreis ist ein Schalter „Block abhaken“, Zustand an oder aus.
  - Die Beschreibung des Blocks endet auf „, abgehakt“.
  - Auf der Website steht der Kreis als eigener Knopf in der Tab-Reihenfolge, vor dem Block.
- **Aufgabe unberührt:**
  - Abhaken erledigt die Aufgabe nie, auch nicht beim letzten Block.
  - Erledigen oder Wiedereröffnen der Aufgabe ändert `doneAt` nicht.
- **Wirkung:**
  - Verpasst (W24): Ein abgehakter Block ist nicht verpasst (siehe oben).
  - Restzeit: Abgehakte Blöcke zählen weiter mit (LOGIK 21).
  - Erinnerung „vor dem Block“ entfällt (LOGIK 21). Android sagt einen schon gestellten Wecker beim
    Abhaken ab und stellt ihn beim Wiederöffnen neu.
  - Filter „eingeplant“ nach LOGIK 21.
  - Raster, Tagesansicht, Heute und Tageslast bleiben unverändert.
- **Ältere App-Versionen** kennen das Feld nicht und geben es beim Zurückschreiben unverändert mit
  (DATENMODELL „Unbekannte Felder erhalten“). Sie zeigen den Block als offen.
- **Tests je App:**
  - Kreis hakt ab, mit Rückgängig; zweites Tippen öffnet wieder.
  - Die Aufgabe bleibt offen.
  - Drücken auf den Kreis startet kein Ziehen.
  - Menüeintrag in beiden Zuständen.
  - Zu niedriger Block zeigt keinen Kreis.
  - Android: Wecker wird beim Abhaken abgesagt.
  - Die neuen LOGIK-Testfälle mit „(W25)“.

**Nachbesserungen aus AP30:**
- Erinnerungstexte: Vielfache von 10080 min heißen „1 Woche vorher“ bzw. „n Wochen vorher“, wie in der
  Auswahl der Einstellungen. Das gilt in beiden Apps, wo eine Erinnerung beschrieben wird.
- Abschnittsmenü im Board: „Nach vorne“ und „Nach hinten“ statt „Nach links/rechts“, denn Kacheln
  stehen auch untereinander. Die Ansage nennt die Position wie bisher („Platz n von m“).

**Version:** Website 1.6.0, Android 1.7.0 (`versionCode` 10700), wegen des neuen Felds.
