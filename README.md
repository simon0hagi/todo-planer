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

## Regeln

- `docs/` und `spec/` sind die Verträge. Wer dort einen Fehler findet, meldet ihn, statt ihn zu ändern.
- Keine Geheimnisse im Repo. Der Sync-Schlüssel wird nur zur Laufzeit eingegeben.
