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

## Festlegungen nach AP23 (2026-11-24)

- **CSP endgültig** (`web/scripts/serve.mjs`): `default-src 'self'; connect-src 'self'
  https://script.google.com https://script.googleusercontent.com; frame-ancestors 'none'; base-uri
  'self'; object-src 'none'; form-action 'self'`. Kein `unsafe-inline`: React setzt Stile über das
  DOM. Zod läuft ohne `new Function` (`z.config({ jitless: true })` in `web/src/app/csp.ts`, als
  erstes Modul geladen). Gegen echtes Apps Script noch ungeprüft → bei der Inbetriebnahme.
- **Server:** lauscht getrennt auf `127.0.0.1` und `::1`; ohne IPv6 reicht `127.0.0.1`. Rückstriche
  gelten als Pfadtrenner; Pfadteile mit führendem Punkt oder `:`, Ziele außerhalb von `dist` (auch über
  Verknüpfungen) und vorhandene Verzeichnisse ohne Endung ergeben 404. Dateien ohne Hash: `no-cache`.
  Zusatzoptionen `--probe`, `--open`, `--open-only` für das Startskript; der Browser wird ohne Shell
  gestartet.
- **Service Worker:** Vorlage `web/sw/serviceWorker.js`, Plugin `web/sw/plugin.ts`. Build-Kennung =
  Version + Hash über Namen und Inhalt aller Dateien; ein unveränderter Neubau ergibt keine
  Update-Leiste. Beim Zurückkehren in den Tab prüft die Seite auf eine neue Version. Die Leiste „Neue
  Version verfügbar“ sitzt über der Rückgängig-Leiste.
- **Startskript:** baut bei jedem Start neu (einige Sekunden). `.gitattributes` hält `*.cmd` und
  `*.ps1` auf CRLF.
- **Android:** Task `checkReleaseSigning` hängt nur vor `packageRelease`, `packageReleaseBundle` und
  `signReleaseBundle`. `release.ps1` entfernt nur Variablen, die es selbst gesetzt hat, lehnt eine
  Schlüsseldatei im Repo ab, baut ohne Daemon (kein Prozess behält die Passwörter) und gibt Pfad,
  Version und SHA-256 des Zertifikats aus. Signiert wird mit APK-Signatur v2 (minSdk 26).
- **Geprüft:** Start ohne Server und Update-Leiste in Firefox 160 (headless, Wegwerf-Profil); signierte
  APK im Emulator mit „Version 1.0.0 / Build 10000“. **Ungeprüft:** `Website-starten.cmd` auf 4280 mit
  Browseröffnung, Firefox mit dem echten Profil, die verdeckte Passwortabfrage von `release.ps1`,
  echte Geräte.
