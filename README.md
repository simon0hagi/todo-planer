# ToDo-Planer

Task management with a calendar planner: native Android app (Kotlin), website (React) and
Google Apps Script as the server. Status, scope and work packages are in [PLAN.md](PLAN.md).

## What is where

| Folder | Contents |
|---|---|
| `docs/` | Contracts: data model, logic, sync, UI guide |
| `spec/schema/` | Data model as JSON Schema |
| `spec/vectors/` | shared test cases that the website **and** the app must pass |
| `web/` | Website |
| `android/` | Android app (`core` pure logic, `data` database + sync, `app` UI) |
| `server/` | Apps Script server and local test server (from AP1 on) |

## Build and test the website

```bash
cd web
npm install
npm run typecheck
npm test
npm run lint
npm run build
npm run dev        # http://localhost:5173
```

## Build and test Android

Prerequisites on this machine: JDK from Android Studio, Android SDK under
`%LOCALAPPDATA%\Android\Sdk`. `android/local.properties` (not in the repo) contains `sdk.dir=…`.

In Git Bash:

```bash
cd android
export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"
./gradlew test                 # all unit tests (core reads ../spec/vectors)
./gradlew :app:assembleDebug   # APK under app/build/outputs/apk/debug/
```

Versions are only in `android/gradle/libs.versions.toml`.

## Build a release

Rules in [docs/OPERATIONS.md](docs/OPERATIONS.md). App version: website `version` in `web/package.json`,
Android `versionName`/`versionCode` in `android/app/build.gradle.kts` (1.0.0 → 10000).

- **Website:** double-click `Website-starten.cmd`. It builds, starts the local server
  (`npm run serve`, only `http://localhost:4280`) and opens Firefox. Closing the window stops the
  server; thanks to the service worker, the website starts afterwards even without a running server.
- **Android:** `powershell -NoProfile -File android\release.ps1`. The signing comes only from
  `TODO_KEYSTORE_PATH`, `TODO_KEYSTORE_PASSWORD`, `TODO_KEY_ALIAS`, `TODO_KEY_PASSWORD`; the script
  prompts for missing values, passwords hidden. The keystore file is outside the repo.
  Result: `android/app/build/outputs/apk/release/app-release.apk`, verified with `apksigner`.
  Without the variables, `assembleRelease` aborts; `test` and `assembleDebug` do not need them.

## Rules

- `docs/` and `spec/` are the contracts. Anyone who finds an error there reports it instead of changing it.
- No secrets in the repo. The sync key is only entered at runtime.

## License

MIT, see [LICENSE](LICENSE).
