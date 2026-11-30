# ToDo-Planer

Aufgabenverwaltung mit Kalender-Planer: native Android-App (Kotlin), Website (React) und
Google Apps Script als Server. Stand, Umfang und Arbeitspakete stehen in [PLAN.md](PLAN.md).

## Wo steht was

| Ordner | Inhalt |
|---|---|
| `docs/` | Verträge: Datenmodell, Logik, Sync, UI-Leitfaden |
| `spec/schema/` | Datenmodell als JSON Schema |
| `spec/vectors/` | gemeinsame Testfälle, die Website **und** App bestehen müssen |
| `web/` | Website |
| `android/` | Android-App (`core` reine Logik, `data` Datenbank + Sync, `app` Oberfläche) |
| `server/` | Apps-Script-Server und lokaler Testserver (ab AP1) |

## Website bauen und testen

```bash
cd web
npm install
npm run typecheck
npm test
npm run lint
npm run build
npm run dev        # http://localhost:5173
```

## Android bauen und testen

Voraussetzungen auf diesem Rechner: JDK aus Android Studio, Android-SDK unter
`%LOCALAPPDATA%\Android\Sdk`. `android/local.properties` (nicht im Repo) enthält `sdk.dir=…`.

In Git Bash:

```bash
cd android
export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"
./gradlew test                 # alle Unit-Tests (core liest ../spec/vectors)
./gradlew :app:assembleDebug   # APK unter app/build/outputs/apk/debug/
```

Versionen stehen nur in `android/gradle/libs.versions.toml`.

## Release bauen

Regeln in [docs/OPERATIONS.md](docs/OPERATIONS.md). App-Version: Website `version` in `web/package.json`,
Android `versionName`/`versionCode` in `android/app/build.gradle.kts` (1.0.0 → 10000).

- **Website:** `Website-starten.cmd` doppelklicken. Es baut, startet den lokalen Server
  (`npm run serve`, nur `http://localhost:4280`) und öffnet Firefox. Fenster schließen beendet den
  Server; dank Service Worker startet die Website danach auch ohne laufenden Server.
- **Android:** `powershell -NoProfile -File android\release.ps1`. Die Signatur kommt nur aus
  `TODO_KEYSTORE_PATH`, `TODO_KEYSTORE_PASSWORD`, `TODO_KEY_ALIAS`, `TODO_KEY_PASSWORD`; fehlende
  Werte fragt das Skript ab, Passwörter verdeckt. Die Schlüsseldatei liegt außerhalb des Repos.
  Ergebnis: `android/app/build/outputs/apk/release/app-release.apk`, mit `apksigner` geprüft.
  Ohne die Variablen bricht `assembleRelease` ab; `test` und `assembleDebug` brauchen sie nicht.

## Regeln

- `docs/` und `spec/` sind die Verträge. Wer dort einen Fehler findet, meldet ihn, statt ihn zu ändern.
- Keine Geheimnisse im Repo. Der Sync-Schlüssel wird nur zur Laufzeit eingegeben.
