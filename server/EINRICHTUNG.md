# Server einrichten (Google Apps Script)

Der Server ist ein kleines Apps-Script-Programm in einer Google-Tabelle in deinem eigenen
Google-Konto. Er speichert alle Datensätze in einem Tabellenblatt und verteilt Änderungen an
deine Geräte. Kosten entstehen keine. Dauer: etwa 10 Minuten.

## 1. Google-Tabelle anlegen

1. <https://sheets.google.com> öffnen und eine **leere Tabelle** anlegen.
2. Einen Namen geben, z. B. „ToDo-Planer Server“.

## 2. Script einfügen

1. In der Tabelle: **Erweiterungen → Apps Script**. Es öffnet sich der Script-Editor mit einer
   Datei `Code.gs`.
2. Den Inhalt von `Code.gs` vollständig löschen und den Inhalt von
   **`server/src/SyncCore.js`** einfügen. Die Datei über das Drei-Punkte-Menü in `SyncCore`
   umbenennen (optional, hilft beim Wiederfinden).
3. Links bei **Dateien** auf **+ → Script** klicken, Namen `Server` eingeben und den Inhalt von
   **`server/src/gas/Server.js`** einfügen.
4. Speichern (Strg + S).

Beide Dateien werden **unverändert** eingefügt; ein Build-Schritt ist nicht nötig. Die
Reihenfolge der Dateien spielt keine Rolle. Unter **Projekteinstellungen** muss
„Chrome V8-Laufzeit aktivieren“ eingeschaltet sein (bei neuen Projekten Standard).

## 3. „Einrichten“ ausführen

1. Zurück zur Tabelle wechseln und die Seite **neu laden**. Nach ein paar Sekunden erscheint oben
   das Menü **ToDo-Planer**.
2. **ToDo-Planer → Einrichten** wählen.
3. Beim ersten Mal fragt Google nach Berechtigungen: Konto wählen → „Erweitert“ →
   „Zu … wechseln (unsicher)“ → **Zulassen**. Das Script verlangt nur Zugriff auf **diese eine
   Tabelle** (`@OnlyCurrentDoc`), auf Dialoge in der Tabelle und darauf, **Trigger zu verwalten**
   („Ausführung, wenn Sie nicht anwesend sind“) – das braucht der tägliche Aufräum-Auslöser.
   Danach **Einrichten noch einmal** wählen, falls nichts passiert ist.
4. Es entsteht das Blatt **„Daten“**, ein täglicher Zeitauslöser fürs Aufräumen (siehe
   „Aufräumen“ unten), und ein Dialog zeigt deinen **Sync-Schlüssel**.

## 4. Schlüssel notieren

Der Schlüssel wird **nur dieses eine Mal** angezeigt. Der Server speichert nur einen
Fingerabdruck (SHA-256) davon und kann ihn nicht wieder anzeigen. Kopiere ihn jetzt in deinen
Passwort-Manager. Verloren? Dann **ToDo-Planer → Schlüssel neu erzeugen** (alle Geräte müssen
danach neu gekoppelt werden; die Daten bleiben erhalten).

## 5. Als Web-App bereitstellen

1. Im Script-Editor oben rechts **Bereitstellen → Neue Bereitstellung**.
2. Zahnrad bei „Typ auswählen“ → **Web-App**.
3. Einstellungen:
   - Beschreibung: z. B. „ToDo-Planer v1“
   - **Ausführen als: Ich** (dein Konto)
   - **Zugriff: Jeder**
4. **Bereitstellen**, ggf. Berechtigungen erneut bestätigen.
5. Die angezeigte **Web-App-URL** (endet auf `/exec`) kopieren. Das ist die **Server-Adresse**
   für die Website und die Android-App.

„Zugriff: Jeder“ ist nötig, weil die Apps sich nicht mit deinem Google-Konto anmelden. Geschützt
wird der Zugang durch den Sync-Schlüssel: Ohne ihn antwortet der Server nur mit „auth“.

Ruft man die Adresse im Browser auf, erscheint nur ein kurzer Hinweistext. Das ist richtig.

## 6. Geräte koppeln

Auf der Website **Adresse und Schlüssel** eingeben (die Website prüft beides mit `ping`) und am
Handy den QR-Code der Website scannen.

> **Wichtig:** Adresse und Schlüssel zusammen geben **vollen Zugriff** auf alle deine Aufgaben
> (lesen, ändern, löschen). Gib beides nur auf eigenen Geräten ein, schicke es nicht per Chat
> oder Mail und lege es nicht in geteilten Dokumenten ab. Bei Verdacht: **Schlüssel neu
> erzeugen**.

## Später: Script aktualisieren

1. Neue Fassung der beiden Dateien einfügen und speichern.
2. **Bereitstellen → Bereitstellungen verwalten → Bearbeiten (Stift) → Version: Neue Version →
   Bereitstellen**. So bleibt die Adresse gleich. (Eine „Neue Bereitstellung“ würde eine neue
   Adresse erzeugen, und alle Geräte müssten neu gekoppelt werden.)
3. Tabelle neu laden und **ToDo-Planer → Einrichten** wählen. Auf einem schon eingerichteten
   Server ändert das nichts an Schlüssel und Daten; es legt nur den täglichen Aufräum-Auslöser an,
   falls er fehlt (Server von vor AP21), und meldet das. Google fragt dabei einmal nach der
   zusätzlichen Berechtigung für Trigger.

## Aufräumen

Erledigtes und Gelöschtes bleibt nicht ewig in der Tabelle. Einmal täglich (gegen 3 Uhr, Zeitzone
des Scripts) entfernt der Server endgültig:

- gelöschte Einträge jeder Art,
- erledigte einmalige Aufgaben samt Unteraufgaben, Erinnerungen und Zeitblöcken,
- den Verlauf wiederkehrender Aufgaben,

jeweils erst, wenn sie älter als die **Frist** sind. Die Frist stellst du in den Apps unter
**Einstellungen → Aufräumen** ein (1, 3, 6, 12 oder 24 Monate, Vorgabe 6; ein Monat zählt hier
als 30 Tage).
Was danach noch geändert wurde, bleibt stehen. Die Geräte räumen beim nächsten Abgleich
dasselbe auf; ein Gerät, das länger offline war, holt dabei alles neu und lädt Entferntes nicht
wieder hoch.

- **Jetzt aufräumen:** **ToDo-Planer → Jetzt aufräumen** führt denselben Lauf sofort aus und
  zeigt, wie viele Zeilen entfernt wurden und bis wann aufgeräumt ist. Gut zum Prüfen nach der
  Einrichtung; fehlt der Auslöser, wird er dabei angelegt.
- **Auslöser prüfen:** Im Script-Editor links **Trigger** (Wecker-Symbol): Es gibt genau einen
  Eintrag `runDailyPurge`, zeitgesteuert, täglich. Fehlgeschlagene Läufe stehen unter
  **Ausführungen**. Ist der Server bei einem Lauf gerade beschäftigt, entfällt er bis zum
  nächsten Tag.
- Das Blatt wird beim Aufräumen in einem Zug neu geschrieben und schrumpft; die Nummern in der
  Spalte `nummer` werden nie wieder vergeben.

## Was du in der Tabelle nicht tun solltest

- Das Blatt **„Daten“** nicht umbenennen oder löschen (sonst antwortet der Server mit „server“).
- Keine Zeilen von Hand ändern. Lesen, filtern und sortieren ist unbedenklich; maßgeblich ist die
  Spalte `json`, die anderen Spalten dienen nur der Übersicht.
- Die Script-Eigenschaften (Projekteinstellungen) nicht von Hand ändern. Dort liegen nur
  `SYNC_KEY_HASH` (Fingerabdruck des Schlüssels), `SYNC_EPOCH`, `SYNC_HIGH_WATER` und nach dem
  ersten Aufräumen `SYNC_PURGED_BEFORE` und `SYNC_PURGED_CURSOR` (Aufräumstand).
- Den Trigger `runDailyPurge` nicht doppelt anlegen; „Einrichten“ legt ihn bei Bedarf an.

**Ganz von vorn anfangen:** Blatt „Daten“ löschen, in den Projekteinstellungen alle
Script-Eigenschaften löschen und **Einrichten** erneut ausführen. Es entsteht eine neue `epoch`;
die Apps laden dann ihre lokalen Daten neu hoch.

## Fehlersuche

| Meldung in der App | Ursache |
|---|---|
| Schlüssel falsch (`auth`) | Schlüssel falsch eingegeben, neu erzeugt, oder „Einrichten“ wurde nie ausgeführt |
| Server-Fehler (`server`) | Blatt „Daten“ fehlt oder ein Google-Dienst hatte einen Fehler; Details unter Apps Script → **Ausführungen** |
| Server beschäftigt (`busy`) | ein anderer Abgleich oder das Aufräumen lief gerade länger als 10 s; die App versucht es später erneut |
| Unter „Ausführungen“ Fehler bei `runDailyPurge` | Aufräumen fehlgeschlagen, z. B. Blatt „Daten“ fehlt; die Daten bleiben, der nächste Lauf versucht es erneut |

---

## Für Entwickler

### Aufbau

| Datei | Inhalt |
|---|---|
| `src/SyncCore.js` | reine Logik `handleRequest(rohRumpfText, deps)` nach `docs/SYNC.md`, dazu Aufräumlauf (`syncRunPurge_`) und `purgeSet` (LOGIC.md 15), ohne Google- oder Node-Zugriffe |
| `src/gas/Server.js` | Apps-Script-Anbindung: `doPost`, `doGet`, Menü, Einrichten, Aufräum-Auslöser, Tabellen-Speicher |
| `src/memory-store.js` | Speicher im Arbeitsspeicher (nur Node: Tests, Testserver) |
| `dev/server.js` | lokaler Testserver |
| `dev/purge.js` | Aufräumlauf auf der Datendatei des Testservers, nur für Tests |
| `tests/` | `node:test`, ohne Abhängigkeiten |

**Modulformat:** `SyncCore.js` ist ein gewöhnliches Skript im globalen Gültigkeitsbereich
(`var`/`function`, Hilfsfunktionen mit `_` am Ende, damit Apps Script sie im Menü „Ausführen“
nicht anzeigt) und exportiert nur, wenn `module` existiert:
`if (typeof module !== 'undefined' && module.exports) module.exports = …`. So läuft dieselbe
Datei ohne Build in Apps Script und in Node. Der Apps-Script-Test lädt beide Dateien
unverändert per `node:vm` in einen gemeinsamen Kontext mit Attrappen der Google-Dienste.

### Testen

```bash
npm --prefix server test
```

### Lokaler Testserver

```bash
TODO_DEV_KEY=mein-testschluessel npm --prefix server run dev
TODO_DEV_KEY=mein-testschluessel npm --prefix server run dev -- --port 8790 --data dev-daten.json
```

- Bindet nur an `127.0.0.1`, Vorgabe-Port 8787 (`--port` oder `TODO_DEV_PORT`).
  Vom Android-Emulator aus: `http://10.0.2.2:8787/`.
- Schlüssel nur aus `TODO_DEV_KEY` (fehlt er, bricht der Server mit Meldung ab); er wird nie
  ausgegeben oder gespeichert.
- Ohne `--data` (oder `TODO_DEV_DATA`) liegen die Daten nur im Arbeitsspeicher, und jeder Start
  erzeugt eine neue zufällige `epoch`. Mit `--data datei.json` überstehen Daten und `epoch` einen
  Neustart. `--epoch <text>` (oder `TODO_DEV_EPOCH`) legt die `epoch` fest.
- Beantwortet `POST` (Rumpf `text/plain`), `OPTIONS` (CORS-Vorab-Anfrage) und mit einem
  Hinweistext `GET`; setzt `Access-Control-Allow-Origin: *`.
- Der Testserver räumt nie selbst auf. Mit `--data` legt er `<datei>.pid` an, solange er läuft.

### Aufräumen im Test

```bash
# Testserver vorher beenden (er hält die Daten im Arbeitsspeicher).
node server/dev/purge.js --data dev-daten.json --before 2026-11-24T10:00:00.000Z
node server/dev/purge.js --data dev-daten.json --now 2027-06-01T00:00:00.000Z
```

- `--before`: Grenze C direkt; `--now`: Serveruhr, C = Uhr − `purgeMonths` × 30 Tage wie beim
  täglichen Lauf; ohne beides gilt die echte Uhr.
- Läuft noch ein Testserver mit dieser Datei (`<datei>.pid` gehört zu einem lebenden Prozess),
  bricht das Werkzeug ab.
- Ausgabe: Zeilen vorher und nachher, Anzahl entfernter Zeilen, `purgedBefore` und
  `purgedCursor`; keine Inhalte.
- Danach den Testserver mit derselben Datei neu starten; er meldet Geräten mit älterem
  Aufräumstand `purge`.

### Grenzen

| Grenze | Wert | Ergebnis bei Überschreitung |
|---|---|---|
| ganzer Rumpf | 8 MiB (UTF-8) | `bad_request`, noch vor der Schlüsselprüfung |
| Änderungen je Anfrage | 200 | `bad_request` |
| ein Datensatz (`JSON.stringify`) | 32 KiB = 32 768 Byte (UTF-8) | `bad_request` |
| `id` | 1–64 Zeichen | `bad_request` |
| `type` | 1–32 Buchstaben A–Z/a–z | `bad_request` |
| `updatedAt` | genau `JJJJ-MM-TTThh:mm:ss.sssZ`, gültiges Datum | `bad_request` |
| Schlüssel | höchstens 512 Zeichen | `auth` |
| `deviceId` | optional, 1–128 Zeichen | `bad_request` |
| Seite beim Abholen | 500 Datensätze (+ Gewinner) | `more: true` |
| Warten auf die Sperre | 10 s (Apps Script) | `busy` |

Das Rumpf-Limit ist bewusst größer als 200 × 32 KiB (6,25 MiB), damit jede Anfrage, die die
Grenzen je Datensatz einhält, auch als Ganzes angenommen wird.

**Zufallsquelle für den Schlüssel:** Apps Script bietet keinen direkten Zugriff auf
kryptografische Zufallsbytes. `Utilities.getUuid()` entspricht laut Dokumentation
`java.util.UUID.randomUUID()`, das `SecureRandom` nutzt (122 Zufallsbits je UUID). Drei UUIDs
(366 Bit) werden mit SHA-256 auf genau 32 Byte verdichtet und base64url ohne `=` kodiert
(43 Zeichen). `Math.random()` wird nicht verwendet.
