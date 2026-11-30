# Operations and release build (contract for AP23)

As of 2026-11-24. Applies to the finished apps on the user's devices. The sync server remains
Apps Script (`server/SETUP.md`).

## Version

- First release version: **1.0.0**.
- Single source per app, as since AP22: website `version` in `web/package.json`, Android
  `versionName` in `android/app/build.gradle.kts`.
- Android `versionCode` = Major × 10000 + Minor × 100 + Patch, so **10000** for 1.0.0. Every
  shipped APK has a larger `versionCode` than the previous one.

## Website on the laptop

The website runs on the user's laptop (Windows 11, Firefox, Node 24 available). No hosting.

### Fixed address

- **`http://localhost:4280`**, always exactly this (not `127.0.0.1`). Data, pairing and service
  worker are bound to the origin; a different port or host would be an empty app.
- If the port is in use, the server aborts with a clear message. No falling back to another
  port.

### Local server `web/scripts/serve.mjs`

- Only `node:` modules, no dependency. Invoked with `npm run serve` (default port 4280, `--port` only
  for tests).
- Listens only on the loopback interface: `127.0.0.1` and, if available, `::1` (Firefox can resolve
  `localhost` to either). Never on `0.0.0.0`.
- Serves only `web/dist`. Only `GET` and `HEAD`, otherwise 405. Paths are normalized; anything that
  ends up outside `dist`, dotfiles and directories result in 404. No directory listing.
- Paths without a file extension → `index.html` (app routes). If `dist` is missing, message „Erst `npm run build`
  ausführen“.
- Headers:
  - `Cache-Control: no-cache` for `index.html`, `sw.js` and the manifest; `public, max-age=31536000,
    immutable` for files with a hash in their name.
  - `Content-Security-Policy`: `default-src 'self'`; `connect-src 'self' https://script.google.com
    https://script.googleusercontent.com`; no `unsafe-eval`; `unsafe-inline` at most for
    `style-src`, if the app needs it (justify). `frame-ancestors 'none'`, `base-uri 'self'`,
    `object-src 'none'`.
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. No CORS headers.
- Logs only method, path and status, never request contents.

### Service worker and manifest

- Goal: After the first visit, the website also starts when the local server is **not** running. The
  server is only needed for setup and updates.
- `sw.js` is generated at build time (own small Vite plugin in `vite.config.ts`, no new
  dependency) with the list of all files of the build and a build ID in the cache name.
- Registered only in the production build (`import.meta.env.PROD`), never in the Vite dev server and
  never in tests.
- `install`: precache all files of the build. `activate`: delete caches of other build IDs.
- `fetch`: **same origin only and `GET` only.** The service worker does not touch requests to Apps
  Script or any other origins and methods.
  - Page loads: network first with a 3 s timeout, otherwise the stored `index.html`.
  - Files of the build: from the cache.
- **Updating:** A new service worker waits. The app then shows a bar „Neue Version
  verfügbar“ with „Neu laden“ (`skipWaiting`, then reload once). Without a click, the old
  version stays active until the next start. No automatic reload in the middle of work.
- `manifest.webmanifest`: name „ToDo-Planer“, `start_url` and `scope` `/`, `display: standalone`,
  colors from the table (UI-GUIDE “Colors”, Accent and Background light). Icon as SVG
  (accent color, plain check mark) plus favicon.

### Start

- `Website-starten.cmd` in the repo root folder, for double-clicking:
  1. checks that Node is available;
  2. runs `npm ci` in `web/` if `node_modules` is missing, otherwise not;
  3. builds (`npm run build`);
  4. starts the server in this window and opens `http://localhost:4280` in Firefox (if
     Firefox is missing, in the default browser);
  5. closing the window stops the server.
- If our own server is already running on 4280, the script only opens the browser.
- No autostart setup by scripts. The setup guide may describe it as an optional step.

## Android release

- Release build `./gradlew :app:assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk`.
- No shrinking (`isMinifyEnabled = false`, no R8): The app is private, so there are no
  errors from removed classes in serialization and Room.
- **Signing only from environment variables**, never from files in the repo:
  - `TODO_KEYSTORE_PATH` (keystore file outside the repo, suggestion
    `%USERPROFILE%\.todo-planer\release.jks`)
  - `TODO_KEYSTORE_PASSWORD`, `TODO_KEY_ALIAS`, `TODO_KEY_PASSWORD`
- If a variable or the file is missing, **only** a release build aborts with a clear message.
  `test`, `assembleDebug` and the IDE sync run without the variables.
- `android/release.ps1`: prompts for both passwords hidden (`Read-Host -AsSecureString`) if the
  variables are not already set; sets them only for the Gradle call, builds, verifies the signature
  with `apksigner verify` and prints path, version and SHA-256 of the certificate. Afterwards it
  removes the variables again. Passwords never appear in the output, in files or in the history.
- The user creates the key themselves with `keytool` (the command goes into the setup guide). If the
  keystore file is lost, updates can no longer be installed over the old app.

## Decisions after AP23 (2026-11-24)

- **CSP final** (`web/scripts/serve.mjs`): `default-src 'self'; connect-src 'self'
  https://script.google.com https://script.googleusercontent.com; frame-ancestors 'none'; base-uri
  'self'; object-src 'none'; form-action 'self'`. No `unsafe-inline`: React sets styles via the
  DOM. Zod runs without `new Function` (`z.config({ jitless: true })` in `web/src/app/csp.ts`, loaded
  as the first module). Not yet verified against real Apps Script → at commissioning.
- **Server:** listens separately on `127.0.0.1` and `::1`; without IPv6, `127.0.0.1` is enough. Backslashes
  count as path separators; path segments with a leading dot or `:`, targets outside `dist` (also via
  links) and existing directories without an extension result in 404. Files without a hash: `no-cache`.
  Additional options `--probe`, `--open`, `--open-only` for the start script; the browser is started
  without a shell.
- **Service worker:** template `web/sw/serviceWorker.js`, plugin `web/sw/plugin.ts`. Build ID =
  version + hash over the names and contents of all files; an unchanged rebuild produces no
  update bar. When returning to the tab, the page checks for a new version. The bar „Neue
  Version verfügbar“ sits above the Undo bar.
- **Start script:** rebuilds on every start (a few seconds). `.gitattributes` keeps `*.cmd` and
  `*.ps1` at CRLF.
- **Android:** task `checkReleaseSigning` hooks only before `packageRelease`, `packageReleaseBundle` and
  `signReleaseBundle`. `release.ps1` removes only variables it set itself, rejects a
  keystore file inside the repo, builds without a daemon (no process keeps the passwords) and prints path,
  version and SHA-256 of the certificate. Signing uses APK signature scheme v2 (minSdk 26).
- **Verified:** start without server and update bar in Firefox 160 (headless, throwaway profile); signed
  APK in the emulator with „Version 1.0.0 / Build 10000“. **Not verified:** `Website-starten.cmd` on 4280 with
  browser opening, Firefox with the real profile, the hidden password prompt of `release.ps1`,
  real devices.
