# Sync

Verbindlich für Server, Website und Android-App. Testfälle: `spec/vectors/sync-server.json`
(Server) und `spec/vectors/sync-client.json` (beide Apps).

## Grundidee

- Jede App arbeitet auf ihrer lokalen Datenbank. Der Server ist nur Ablage und Verteiler.
- Der Server kennt das Datenmodell nicht. Er speichert Datensätze als JSON und liest daraus nur
  `id`, `type`, `updatedAt`, `deleted`.
- Schlüssel für einen Datensatz ist allein die `id`.
- **Konfliktregel:** Es gewinnt die Fassung mit dem größeren `updatedAt` (Uhr des ändernden
  Geräts). Bei Gleichstand gewinnt die später angekommene.

## Aufruf

`POST` an die Server-Adresse, Rumpf ist JSON, gesendet mit
`Content-Type: text/plain;charset=utf-8` (so stellt der Browser keine Vorab-Anfrage).
Weiterleitungen folgen. Der Schlüssel steht nur im Rumpf, nie in der Adresse, nie in Protokollen.

### Anfrage

```json
{ "v": 1, "key": "…", "action": "sync", "deviceId": "…", "cursor": 0, "changes": [ … ] }
```

| Feld | Regeln |
|---|---|
| `v` | Protokollversion, derzeit 1 |
| `key` | Sync-Schlüssel |
| `action` | `ping` oder `sync` |
| `deviceId` | zufällige UUID je Installation (nur zur Diagnose) |
| `cursor` | bei `sync`: zuletzt erhaltene Stand-Nummer, anfangs 0 |
| `changes` | bei `sync`: 0–200 vollständige Datensätze |

### Antwort

Immer HTTP 200 (Apps Script kann keine Statuscodes setzen).

```json
{ "ok": true, "epoch": "…", "cursor": 42, "changes": [ … ], "more": false }
```
```json
{ "ok": false, "error": "auth" }
```

| `error` | Bedeutung | Reaktion der App |
|---|---|---|
| `auth` | Schlüssel falsch | Abgleich anhalten, Kopplung neu verlangen |
| `version` | `v` wird nicht unterstützt | Hinweis „App aktualisieren“ |
| `bad_request` | Anfrage ungültig oder zu groß | Fehler anzeigen, nicht endlos wiederholen |
| `busy` | Server gerade gesperrt | später erneut |
| `server` | interner Fehler | später erneut |
| `purge` | Server hat aufgeräumt, das Gerät noch nicht (AP21) | Aufräumstand nachholen, sofort erneut (Abschnitt „Aufräumen“) |

`ping` antwortet mit `{ "ok": true, "epoch": "…", "cursor": <aktueller Höchststand> }`.

## Verhalten des Servers bei `sync`

Unter einer Sperre (nur ein Abgleich gleichzeitig):

0. Reihenfolge der Prüfungen: Rumpf ist gültiges JSON (sonst `bad_request`) → Schlüssel (`auth`)
   → `v` (`version`) → alles Weitere (`bad_request`). Ohne gültigen Schlüssel verrät der Server
   nichts außer `auth`.
1. Schlüssel prüfen (Vergleich über SHA-256; in den Script-Eigenschaften liegt nur der Hash).
   Es gibt keine Sperre nach Fehlversuchen: Der Schlüssel hat 256 Bit Zufall, und eine Sperre
   würde nur ermöglichen, den Besitzer auszusperren.
2. Anfrage prüfen: Rumpf höchstens 8 MiB (UTF-8, wird schon vor dem Schlüssel geprüft), Rumpf muss
   ein JSON-Objekt sein (`[]`, `42`, `null` → `bad_request`); `deviceId` optional, sonst 1–128 Zeichen;
   `updatedAt` streng im Format `JJJJ-MM-TTThh:mm:ss.sssZ`; `changes` höchstens 200; je Datensatz `id` (1–64 Zeichen), `type`
   (1–32 Buchstaben), `updatedAt` (Zeitpunkt), `deleted` (Wahrheitswert), JSON höchstens 32 KB.
   Ein ungültiger Datensatz macht die ganze Anfrage zu `bad_request`.
3. Je eingehendem Datensatz:
   - `updatedAt` liegt mehr als 5 min in der Zukunft (Serveruhr) → auf Serverzeit setzen.
   - Kein gespeicherter Datensatz mit dieser `id` **oder** eingehendes `updatedAt` ≥ gespeichertes
     → speichern und die nächste fortlaufende Nummer vergeben.
   - Sonst → nicht speichern; die gespeicherte Fassung als „Gewinner“ vormerken.
4. Antwort: `changes` = alle Datensätze mit Nummer > `cursor`, aufsteigend nach Nummer, höchstens
   500; dahinter die vorgemerkten Gewinner, soweit nicht schon enthalten. `cursor` = höchste
   gelieferte Nummer (ohne Gewinner), mindestens der gesendete `cursor`; ist `more` falsch, der Höchststand (seit AP21: sonst bliebe der schnelle Weg nach dem Entfernen der höchsten Zeilen zu). `more` = es gibt weitere
   Datensätze oberhalb des neuen `cursor`.

Die eigenen, gerade hochgeladenen Datensätze kommen in derselben Antwort zurück. Das ist gewollt.
Wird derselbe Datensatz erneut gesendet (gleiches `updatedAt`), bekommt er wegen „≥“ eine neue
Nummer; andere Geräte laden ihn dann noch einmal. Das ist harmlos.

Die Apps teilen große Uploads so auf, dass ein Rumpf unter 8 MiB bleibt.

`epoch` ist eine Zufallskennung, die bei der Einrichtung des Servers einmal erzeugt wird. Sie
ändert sich nur, wenn der Datenbestand des Servers neu aufgesetzt wurde.

Schneller Weg: Sind `changes` leer und `cursor` gleich dem Höchststand (der in den
Script-Eigenschaften mitgeführt wird), antwortet der Server, ohne die Tabelle zu öffnen.

### Ablage in der Google-Tabelle

Ein Blatt, eine Zeile je Datensatz, Spalten: `id`, `type`, `nummer`, `updatedAt`, `deleted`,
`json`. Zugriff nur über eine schmale Speicher-Schnittstelle, damit dieselbe Logik in Node mit
einem Speicher im Arbeitsspeicher läuft (Tests, lokaler Testserver unter `server/dev/`).

## Verhalten der Apps

Lokal gehört zu jedem Datensatz die Markierung **dirty** („noch nicht bestätigt hochgeladen“).
Dazu merkt sich die App `cursor`, `epoch` und `deviceId`.

**Lokale Änderung:** Datensatz speichern, `updatedAt` setzen (siehe `DATENMODELL.md`), `dirty = true`.

**Ein Abgleich:**

1. Bis zu 200 dirty-Datensätze auswählen; für jeden `id` und `updatedAt` als „gesendet“ merken.
2. `sync` aufrufen. Bei Netzfehler oder `ok: false`: nichts ändern (Reaktion siehe Fehlertabelle).
3. `epoch` anders als gemerkt (und schon eine gemerkt)? → neue `epoch` merken, `cursor = 0`, alle
   lokalen Datensätze `dirty = true`, diese Antwort verwerfen, Abgleich neu starten.
4. Für jeden gesendeten Datensatz: Ist sein lokales `updatedAt` noch das gesendete → `dirty = false`.
5. Für jeden Datensatz `R` aus `changes`, mit `L` = lokale Fassung:
   - kein `L` → `R` speichern
   - `L` nicht dirty → `R` speichern
   - `L` dirty und `R.updatedAt` > `L.updatedAt` → `R` speichern, `dirty = false`
   - sonst → `L` behalten
6. `cursor` aus der Antwort merken. Schritte 4–6 in **einer** Datenbank-Transaktion.
7. `more` ist `true` oder es gibt noch dirty-Datensätze → sofort nächster Abgleich.

Gespeichert wird immer die vollständige Fassung vom Server, einschließlich unbekannter Felder.
Ein Datensatz aus `changes` ohne gültigen Umschlag (`id`, `type`, `updatedAt`, `deleted`) wird
übergangen; der Rest der Antwort wird trotzdem angewendet.

`requestSync` bewirkt nach `auth` nichts; erst eine neue Kopplung startet den Abgleich wieder.
Fehler ohne eigenen Code (Adresse unbrauchbar, Antwort kein JSON, HTTP 4xx) gelten als `network`,
HTTP 5xx und Antworten mit unbrauchbarem Aufbau als `server`.

**Auslöser:** 2 s nach einer lokalen Änderung (gesammelt); App/Tab kommt in den Vordergrund; Netz
wieder da; alle 30 s, solange im Vordergrund; Android zusätzlich im Hintergrund etwa alle 15 min.
Nie zwei Abgleiche gleichzeitig. Nach Fehlern wachsende Wartezeit (5 s, 15 s, 60 s, dann 5 min).

**Nach jedem Abgleich mit Änderungen:** Erinnerungen neu planen (`computeNotifications`).

**Diagnose** (Einstellungsseite): Zeitpunkt des letzten erfolgreichen Abgleichs, Anzahl
dirty-Datensätze, letzter Fehler.

## Kopplung

- Die Server-Einrichtung erzeugt den Schlüssel (32 Zufallsbytes, base64url) und zeigt ihn einmal
  in einem Dialog der Google-Tabelle an.
- Website: Adresse und Schlüssel eingeben, `ping` prüft beides. Die Website kann beides als
  QR-Code anzeigen (Inhalt: JSON `{ "url": "…", "key": "…" }`).
- Android: QR-Code scannen oder einfügen; Ablage verschlüsselt über den Android-Keystore.
- Website: Ablage in der lokalen Datenbank des Browsers. Nur auf eigenen Geräten koppeln.

## Lokaler Testserver

`server/dev/` startet dieselbe Logik als HTTP-Server auf `localhost` (vom Emulator aus
`10.0.2.2`), Schlüssel aus der Umgebungsvariable `TODO_DEV_KEY`. Unverschlüsseltes HTTP ist in der
Android-App nur im Debug-Build und nur für diese Adresse erlaubt.

## Festlegungen nach AP3/AP6 (2026-11-16)

- **Sammeln:** „2 s nach einer lokalen Änderung“ = 2 s nach der ersten Änderung; weitere Änderungen
  in dieser Zeit gehen mit. Während einer Wartezeit nach Fehlern lösen Takt und lokale Änderungen
  nichts aus; „Netz wieder da“, `requestSync`, Neukopplung und Vordergrund gehen vor.
- **`version`/`bad_request`:** kein selbsttätiges Wiederholen; ein neuer Versuch nur auf
  ausdrücklichen Anlass (`requestSync`, Neukopplung, App-Start/Vordergrund, neue lokale Änderung).
- **Kopplung:** Schlüssel muss 1–512 Zeichen haben, sonst `auth` ohne Netzaufruf. `http:` nur für
  `localhost`, `127.0.0.1`, `[::1]` und (Android-Emulator) `10.0.2.2`; keine Zugangsdaten oder
  `#…` in der Adresse. Scheitert die lokale Ablage (Android Keystore), meldet `pair` vorerst
  `server` (eigener Fehlercode später).
- **Weiterleitung:** 301/302/303 werden per `GET` ohne Rumpf abgeholt (der Schlüssel geht nie an
  die zweite Adresse); nie von `https` zurück auf `http`; höchstens 5 Sprünge. Android lehnt
  307/308 ab, der Browser folgt ihnen selbst; Apps Script verwendet 302.
- **Abweichung behoben (AP4):** Auch die Website versucht nach `version`/`bad_request` bei einer
  neuen lokalen Änderung genau einmal erneut. Sichtbarwerden des Tabs ist dort *kein* Anlass
  (nur `requestSync`, Neukopplung, neue lokale Änderung, Neuladen der Seite).
- **Android:** Die App ruft `DataModule.get(context)` in `Application.onCreate` auf, sonst fehlen
  Vordergrund- und Netz-Auslöser. Unverschlüsseltes HTTP zu `10.0.2.2` nur im Debug-Build über die
  Netzwerk-Sicherheitskonfiguration der App.

## Festlegungen nach AP4 (2026-11-16)

- **Kopplung:** `pair` entfernt Leerraum am Anfang und Ende von Adresse und Schlüssel, bevor es
  prüft (beide Apps; eingefügte Schlüssel enthalten oft einen Zeilenumbruch).
- **Sichere Umgebung:** Die Website braucht `crypto.randomUUID` und `navigator.locks`, also HTTPS
  oder `localhost`. Hosting in Phase 4 nur über HTTPS.
- **Export (Website):** enthält den aktuellen Bestand (`getSnapshot`), keine gelöschten Datensätze
  und keine unbekannten Typen. Er ist eine Sicherung zum Lesen, kein Abgleichsformat.

## Aufräumen (AP21, 2026-11-24)

Ziel: Erledigtes und Gelöschtes verschwindet nach einer Frist endgültig aus der Tabelle. Kein Gerät
bringt es zurück, und keine neuere Änderung geht verloren. Welche Datensätze betroffen sind,
bestimmt `purgeSet` (LOGIK.md 15). Das ist die einzige Stelle, an der der Server Felder außerhalb
des Umschlags liest.

### Frist und Grenze

- **Frist:** `purgeMonths` aus dem Einstellungs-Datensatz (`id: "settings"`, nicht gelöscht).
  Erlaubt ist eine Ganzzahl von 1 bis 120, sonst und ohne Datensatz gilt 6.
- **Grenze C** = Serverzeit − `purgeMonths` × 30 × 24 h. Kalendermonate gibt es hier nicht.
- **Aufräumstand** in den Script-Eigenschaften:
  - `purgedBefore`: die letzte Grenze, anfangs keine
  - `purgedCursor`: die höchste Nummer, die je entfernt wurde, anfangs 0
  - Beide Werte wachsen nur.

### Aufräumlauf des Servers

Ein Zeitauslöser startet ihn täglich. „Einrichten“ legt den Auslöser an. Der Lauf hat diese
Schritte:

1. Sperre holen. Ist der Server belegt, entfällt der Lauf bis zum nächsten Tag.
2. C berechnen. Gibt es schon ein `purgedBefore` und ist C ≤ `purgedBefore`, endet der Lauf
   ohne Änderung, etwa weil die Frist verlängert wurde.
3. `purgeSet(alle gespeicherten Rohfassungen, C)` bestimmen und diese Zeilen entfernen. Das Blatt
   wird in einem Zug neu geschrieben, nicht Zeile für Zeile.
4. Die Grenze speichern:
   - `purgedBefore` = C, auch wenn nichts entfernt wurde.
   - `purgedCursor` = max(bisher, höchste Nummer der entfernten Zeilen).
   - Der Höchststand (`highWater`) bleibt, Nummern werden nie wieder vergeben.

### Abgleich mit Aufräumstand

- **Anfrage:** `sync` bekommt das optionale Feld `purgedBefore`, den Aufräumstand, den das Gerät
  schon angewendet hat: Zeitpunkt oder `null`. Fehlt es, gilt `null`. Ein anderer Wert ergibt
  `bad_request`.
- **Prüfung des Servers:** nach der Gültigkeitsprüfung, vor dem schnellen Weg und unter der Sperre
  noch einmal.
  - Fall: Der Server hat ein `purgedBefore`. Das Gerät meldet `null` oder einen kleineren Wert.
  - Antwort: `{ "ok": false, "error": "purge", "epoch": "…", "purgedBefore": "…", "purgedCursor": n }`.
  - Dabei speichert der Server **nichts** aus `changes`.
- **`ping`** bleibt unverändert.

**Reaktion der App auf `purge`**, alles in einer Transaktion:

1. **`epoch` anders als gemerkt** (und schon eine gemerkt): wie bei einer neuen `epoch`. Dann gilt
   `cursor = 0`, alle Datensätze werden dirty, das gemerkte `purgedBefore` wird `null`, und der
   Abgleich startet neu. Der Rest der Antwort wird nicht beachtet. Ist noch keine `epoch` gemerkt,
   wird die gelieferte gemerkt, und es geht weiter mit 2.
2. **Gemerkter `cursor` < `purgedCursor`:** Das Gerät könnte eine inzwischen entfernte Löschung
   nie gesehen haben. Darum gibt es einen Neuabgleich: Alle **nicht** dirty Datensätze werden
   lokal entfernt, und `cursor = 0`.
3. **`purgeSet(alle lokalen Rohfassungen, purgedBefore)` entfernen**, auch dirty Datensätze. Sie
   sind nach Regel 1–3 älter als die Grenze.
4. **`purgedBefore` merken** und den Abgleich sofort neu starten, ohne Wartezeit und ohne Zählung
   als Fehler.

Danach werden die Erinnerungen neu geplant, wie nach jedem Abgleich mit Änderungen.

**Weitere Pflichten der App:**
- Sie schickt bei jedem `sync` ihr gemerktes `purgedBefore` mit.
- Eine neue `epoch` aus einer normalen Antwort (Schritt 3 oben) setzt das gemerkte `purgedBefore`
  ebenfalls auf `null`.

**Warum das genügt:**
- Ein Gerät mit `cursor` ≥ `purgedCursor` hat die letzte Fassung jeder entfernten Zeile schon
  bekommen. Sein lokales `purgeSet` entfernt dieselben Datensätze. Eine neuere lokale Fassung hat
  ein jüngeres `updatedAt` und bleibt deshalb nach den Regeln stehen. Sie wird hochgeladen und
  setzt sich wie jede Änderung durch.
- Ein Gerät mit kleinerem `cursor` holt alles neu.
- Ältere Fassungen kommen nicht zurück, denn das Gerät räumt auf, bevor der Server etwas annimmt.

**Testfälle:**
- `sync-server.json`: Ein Schritt mit `"purge": true` statt `request` startet einen Aufräumlauf
  zur `serverNow`. Erwartet wird `{ purgedBefore, purgedCursor, removed }`, dabei ist `removed`
  die Liste der entfernten ids, sortiert.
- `sync-client.json`:
  - Der Zustand hat zusätzlich `purgedBefore`. Fehlt es in der Eingabe, gilt `null`.
  - Es steht im Ergebnis immer.
  - `restart` heißt jetzt: Abgleich sofort neu starten, wegen neuer `epoch` oder wegen `purge`.

## Festlegungen nach AP21 (2026-11-24)

- **`purgeSet`** liegt im Server in `SyncCore.js`. In Apps Script bleiben es zwei Dateien.
- **Aufräumlauf:**
  - Der Aufräumstand wird **vor** dem Entfernen der Zeilen gespeichert. Scheitert das Schreiben
    des Blatts, bleiben die Zeilen einen Tag länger. Zurück kommt dadurch nichts.
  - Das Blatt wird mit einem `setValues` neu geschrieben, die überzähligen Zeilen werden gelöscht.
  - Doppelte Zeilen einer entfernten id gehen mit weg. Zeilen mit kaputtem JSON bleiben stehen.
- **Auslöser:** täglich gegen 3 Uhr. „Einrichten“ legt ihn höchstens einmal an. Im Menü gibt es
  „Jetzt aufräumen“.
- **Lokaler Testserver:** `node server/dev/purge.js --data <datei> --before <Zeitpunkt>` oder
  `--now <Zeitpunkt>`. Das Werkzeug arbeitet nur bei gestopptem Server und nur zum Testen. Eine
  frei wählbare Grenze gibt es nur hier, nicht über die Server-Adresse.
- **`cursor` nach dem Aufräumen:** Ist `more` falsch, meldet der Server den Höchststand (Server
  Schritt 4). Sonst bliebe der schnelle Weg geschlossen, wenn die höchsten Zeilen entfernt wurden.
- **Ungeprüft:** Das Folgende lässt sich nur in echtem Apps Script prüfen.
  - das Anlegen des Auslösers und die Abfrage der Berechtigung
  - `deleteRows` und `clearContent` auf dem echten Blatt
  - die Sperre bei echter Gleichzeitigkeit
  - die Laufzeit auf großen Blättern

  Das kommt bei der Inbetriebnahme dran.
