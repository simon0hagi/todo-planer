# Betrieb und Release-Bau (Vertrag für AP23)

Stand 2026-11-24. Gilt für die fertigen Apps auf den Geräten des Nutzers. Der Sync-Server bleibt
Apps Script (`server/EINRICHTUNG.md`).

## Version

- Erste Release-Version: **1.0.0**.
- Einzige Quelle je App, wie seit AP22: Website `version` in `web/package.json`, Android
  `versionName` in `android/app/build.gradle.kts`.
- Android `versionCode` = Major × 10000 + Minor × 100 + Patch, also **10000** für 1.0.0. Jede
  ausgelieferte APK hat einen größeren `versionCode` als die vorige.

## Website auf dem Laptop

Die Website läuft auf dem Laptop des Nutzers (Windows 11, Firefox, Node 24 vorhanden). Kein Hosting.

### Feste Adresse

- **`http://localhost:4280`**, immer genau so (nicht `127.0.0.1`). Daten, Kopplung und Service
  Worker hängen am Ursprung; ein anderer Port oder Host wäre eine leere App.
- Ist der Port belegt, bricht der Server mit einer klaren Meldung ab. Kein Ausweichen auf einen
  anderen Port.

### Lokaler Server `web/scripts/serve.mjs`

- Nur `node:`-Module, keine Abhängigkeit. Aufruf `npm run serve` (Standardport 4280, `--port` nur für
  Tests).
- Lauscht nur auf der Loopback-Schnittstelle: `127.0.0.1` und, falls vorhanden, `::1` (Firefox kann
  `localhost` auf beide auflösen). Nie auf `0.0.0.0`.
- Liefert nur `web/dist` aus. Nur `GET` und `HEAD`, sonst 405. Pfade werden normalisiert; was
  außerhalb von `dist` landet, Punktdateien und Verzeichnisse ergeben 404. Kein Verzeichnislisting.
- Pfade ohne Dateiendung → `index.html` (App-Routen). Fehlt `dist`, Meldung „Erst `npm run build`
  ausführen“.
- Kopfzeilen:
  - `Cache-Control: no-cache` für `index.html`, `sw.js` und das Manifest; `public, max-age=31536000,
    immutable` für Dateien mit Hash im Namen.
  - `Content-Security-Policy`: `default-src 'self'`; `connect-src 'self' https://script.google.com
    https://script.googleusercontent.com`; kein `unsafe-eval`; `unsafe-inline` höchstens für
    `style-src`, wenn die App es braucht (begründen). `frame-ancestors 'none'`, `base-uri 'self'`,
    `object-src 'none'`.
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. Keine CORS-Kopfzeilen.
- Protokolliert nur Methode, Pfad und Status, nie Anfrageinhalte.

### Service Worker und Manifest

- Ziel: Nach dem ersten Aufruf startet die Website auch, wenn der lokale Server **nicht** läuft. Der
  Server ist nur zum Einrichten und Aktualisieren nötig.
- `sw.js` entsteht beim Bauen (eigenes kleines Vite-Plugin in `vite.config.ts`, keine neue
  Abhängigkeit) mit der Liste aller Dateien des Builds und einer Build-Kennung im Cache-Namen.
- Registriert nur im Produktionsbau (`import.meta.env.PROD`), nie im Vite-Entwicklungsserver und nie
  in Tests.
- `install`: alle Dateien des Builds vorab laden. `activate`: Caches anderer Build-Kennungen löschen.
- `fetch`: **nur gleicher Ursprung und nur `GET`.** Anfragen an Apps Script und alle anderen Ursprünge
  und Methoden fasst der Service Worker nicht an.
  - Seitenaufrufe: Netz zuerst mit 3 s Zeitlimit, sonst die gespeicherte `index.html`.
  - Dateien des Builds: aus dem Cache.
- **Aktualisieren:** Ein neuer Service Worker wartet. Die App zeigt dann eine Leiste „Neue Version
  verfügbar“ mit „Neu laden“ (`skipWaiting`, danach einmal neu laden). Ohne Klick bleibt die alte
  Version bis zum nächsten Start aktiv. Kein automatisches Neuladen mitten in der Arbeit.
- `manifest.webmanifest`: Name „ToDo-Planer“, `start_url` und `scope` `/`, `display: standalone`,
  Farben aus der Tabelle (UI-LEITFADEN „Farben“, Akzent und Hintergrund hell). Symbol als SVG
  (Akzentfarbe, schlichtes Häkchen) plus Favicon.

### Start

- `Website-starten.cmd` im Repo-Wurzelordner, zum Doppelklicken:
  1. prüft, dass Node vorhanden ist;
  2. führt in `web/` `npm ci` aus, wenn `node_modules` fehlt, sonst nicht;
  3. baut (`npm run build`);
  4. startet den Server in diesem Fenster und öffnet `http://localhost:4280` in Firefox (falls
     Firefox fehlt, im Standardbrowser);
  5. das Fenster schließen beendet den Server.
- Läuft auf 4280 schon der eigene Server, öffnet das Skript nur den Browser.
- Keine Autostart-Einrichtung durch Skripte. Die Anleitung kann sie als freiwilligen Schritt
  beschreiben.

## Android-Release

- Release-Build `./gradlew :app:assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk`.
- Keine Verkleinerung (`isMinifyEnabled = false`, kein R8): Die App ist privat, so gibt es keine
  Fehler durch entfernte Klassen bei Serialisierung und Room.
- **Signatur nur aus Umgebungsvariablen**, nie aus Dateien im Repo:
  - `TODO_KEYSTORE_PATH` (Schlüsseldatei außerhalb des Repos, Vorschlag
    `%USERPROFILE%\.todo-planer\release.jks`)
  - `TODO_KEYSTORE_PASSWORD`, `TODO_KEY_ALIAS`, `TODO_KEY_PASSWORD`
- Fehlt eine Variable oder die Datei, bricht **nur** ein Release-Build mit einer klaren Meldung ab.
  `test`, `assembleDebug` und die IDE-Synchronisierung laufen ohne die Variablen.
- `android/release.ps1`: fragt beide Passwörter verdeckt ab (`Read-Host -AsSecureString`), falls die
  Variablen nicht schon gesetzt sind; setzt sie nur für den Gradle-Aufruf, baut, prüft die Signatur
  mit `apksigner verify` und gibt Pfad, Version und SHA-256 des Zertifikats aus. Danach entfernt es
  die Variablen wieder. Passwörter erscheinen nie in der Ausgabe, in Dateien oder im Verlauf.
- Den Schlüssel erzeugt der Nutzer selbst mit `keytool` (Befehl kommt in die Anleitung). Geht die
  Schlüsseldatei verloren, lassen sich Updates nicht mehr über die alte App installieren.
