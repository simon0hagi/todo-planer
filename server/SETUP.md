# Setting up the server (Google Apps Script)

The server is a small Apps Script program in a Google spreadsheet in your own
Google account. It stores all records in one sheet and distributes changes to
your devices. There are no costs. Duration: about 10 minutes.

## 1. Create a Google spreadsheet

1. Open <https://sheets.google.com> and create a **blank spreadsheet**.
2. Give it a name, e.g. „ToDo-Planer Server“.

## 2. Insert the script

1. In the spreadsheet: **Erweiterungen → Apps Script**. The script editor opens with a
   file `Code.gs`.
2. Delete the content of `Code.gs` completely and paste the content of
   **`server/src/SyncCore.js`**. Rename the file to `SyncCore` via the three-dot menu
   (optional, helps to find it again).
3. On the left under **Dateien**, click **+ → Script**, enter the name `Server` and paste the content of
   **`server/src/gas/Server.js`**.
4. Save (Ctrl + S).

Both files are pasted **unchanged**; no build step is needed. The
order of the files does not matter. Under **Projekteinstellungen**,
„Chrome V8-Laufzeit aktivieren“ must be switched on (default for new projects).

## 3. Run „Einrichten“

1. Switch back to the spreadsheet and **reload** the page. After a few seconds, the menu
   **ToDo-Planer** appears at the top.
2. Choose **ToDo-Planer → Einrichten**.
3. The first time, Google asks for permissions: choose account → „Erweitert“ →
   „Zu … wechseln (unsicher)“ → **Zulassen**. The script only requests access to **this one
   spreadsheet** (`@OnlyCurrentDoc`), to dialogs in the spreadsheet and to **managing triggers**
   („Ausführung, wenn Sie nicht anwesend sind“) – the daily purge trigger needs that.
   Then choose **Einrichten again** if nothing happened.
4. This creates the sheet **„Daten“**, a daily time-driven trigger for the purge (see
   “Purge” below), and a dialog shows your **sync key**.

## 4. Write down the key

The key is shown **only this one time**. The server stores only a
fingerprint (SHA-256) of it and cannot show it again. Copy it into your
password manager now. Lost it? Then **ToDo-Planer → Schlüssel neu erzeugen** (all devices must
be paired again afterwards; the data is kept).

## 5. Deploy as a web app

1. In the script editor, top right: **Bereitstellen → Neue Bereitstellung**.
2. Gear icon next to „Typ auswählen“ → **Web-App**.
3. Settings:
   - Beschreibung: e.g. „ToDo-Planer v1“
   - **Ausführen als: Ich** (your account)
   - **Zugriff: Jeder**
4. **Bereitstellen**, confirm permissions again if needed.
5. Copy the displayed **web app URL** (ends with `/exec`). This is the **server address**
   for the website and the Android app.

„Zugriff: Jeder“ is necessary because the apps do not sign in with your Google account. Access
is protected by the sync key: Without it, the server only answers with „auth“.

If you open the address in a browser, only a short notice text appears. That is correct.

## 6. Pair devices

On the website, enter the **address and key** (the website checks both with `ping`) and on the
phone, scan the website's QR code.

> **Important:** Address and key together give **full access** to all your tasks
> (read, change, delete). Enter them only on your own devices, do not send them via chat
> or email and do not store them in shared documents. If in doubt: **Schlüssel neu
> erzeugen**.

## Later: Update the script

1. Paste the new version of both files and save.
2. **Bereitstellen → Bereitstellungen verwalten → Bearbeiten (Stift) → Version: Neue Version →
   Bereitstellen**. This keeps the address the same. (A „Neue Bereitstellung“ would create a new
   address, and all devices would have to be paired again.)
3. Reload the spreadsheet and choose **ToDo-Planer → Einrichten**. On a server that is already set up,
   this changes nothing about key and data; it only creates the daily purge trigger
   if it is missing (server from before AP21), and reports that. Google asks once for the
   additional permission for triggers.

## Purge

Completed and deleted items do not stay in the spreadsheet forever. Once a day (around 3 a.m., time zone
of the script), the server permanently removes:

- deleted entries of every kind,
- completed one-time tasks together with their subtasks, reminders and time blocks,
- the history of recurring tasks,

in each case only once they are older than the **retention period**. You set the retention period in the apps under
**Einstellungen → Aufräumen** (1, 3, 6, 12 or 24 months, default 6; a month counts as
30 days here).
Whatever was changed after that stays. The devices purge the same
on the next sync; a device that was offline for a longer time fetches everything again and does not
upload removed items again.

- **Purge now:** **ToDo-Planer → Jetzt aufräumen** runs the same pass immediately and
  shows how many rows were removed and up to when the data is purged. Good for checking after
  setup; if the trigger is missing, it is created along the way.
- **Check the trigger:** In the script editor, on the left **Trigger** (alarm clock icon): There is exactly one
  entry `runDailyPurge`, time-driven, daily. Failed runs are listed under
  **Ausführungen**. If the server is busy during a run, the run is skipped until the
  next day.
- During the purge, the sheet is rewritten in one go and shrinks; the numbers in the
  column `nummer` are never assigned again.

## What you should not do in the spreadsheet

- Do not rename or delete the sheet **„Daten“** (otherwise the server answers with „server“).
- Do not change rows by hand. Reading, filtering and sorting are harmless; what counts is the
  column `json`, the other columns are only for overview.
- Do not change the script properties (Projekteinstellungen) by hand. They only hold
  `SYNC_KEY_HASH` (fingerprint of the key), `SYNC_EPOCH`, `SYNC_HIGH_WATER` and, after the
  first purge, `SYNC_PURGED_BEFORE` and `SYNC_PURGED_CURSOR` (purge state).
- Do not create the trigger `runDailyPurge` twice; „Einrichten“ creates it when needed.

**Start completely from scratch:** Delete the sheet „Daten“, delete all
script properties in the Projekteinstellungen and run **Einrichten** again. A new `epoch` is created;
the apps then upload their local data again.

## Troubleshooting

| Message in the app | Cause |
|---|---|
| Wrong key (`auth`) | Key entered incorrectly, regenerated, or „Einrichten“ was never run |
| Server error (`server`) | Sheet „Daten“ is missing or a Google service had an error; details under Apps Script → **Ausführungen** |
| Server busy (`busy`) | another sync or the purge was running for longer than 10 s; the app tries again later |
| Errors for `runDailyPurge` under „Ausführungen“ | Purge failed, e.g. sheet „Daten“ is missing; the data stays, the next run tries again |

---

## For developers

### Structure

| File | Content |
|---|---|
| `src/SyncCore.js` | pure logic `handleRequest(rohRumpfText, deps)` according to `docs/SYNC.md`, plus the purge pass (`syncRunPurge_`) and `purgeSet` (LOGIC §15), without Google or Node access |
| `src/gas/Server.js` | Apps Script binding: `doPost`, `doGet`, menu, setup, purge trigger, spreadsheet storage |
| `src/memory-store.js` | in-memory storage (Node only: tests, test server) |
| `dev/server.js` | local test server |
| `dev/purge.js` | purge pass on the test server's data file, only for tests |
| `tests/` | `node:test`, without dependencies |

**Module format:** `SyncCore.js` is an ordinary script in the global scope
(`var`/`function`, helper functions with `_` at the end, so that Apps Script does not show them in the
„Ausführen“ menu) and exports only if `module` exists:
`if (typeof module !== 'undefined' && module.exports) module.exports = …`. This way the same
file runs without a build in Apps Script and in Node. The Apps Script test loads both files
unchanged via `node:vm` into a shared context with mocks of the Google services.

### Testing

```bash
npm --prefix server test
```

### Local test server

```bash
TODO_DEV_KEY=mein-testschluessel npm --prefix server run dev
TODO_DEV_KEY=mein-testschluessel npm --prefix server run dev -- --port 8790 --data dev-daten.json
```

- Binds only to `127.0.0.1`, default port 8787 (`--port` or `TODO_DEV_PORT`).
  From the Android emulator: `http://10.0.2.2:8787/`.
- Key only from `TODO_DEV_KEY` (if it is missing, the server aborts with a message); it is never
  printed or stored.
- Without `--data` (or `TODO_DEV_DATA`), the data lives only in memory, and every start
  creates a new random `epoch`. With `--data datei.json`, data and `epoch` survive a
  restart. `--epoch <text>` (or `TODO_DEV_EPOCH`) sets the `epoch`.
- Answers `POST` (body `text/plain`), `OPTIONS` (CORS preflight request) and, with a
  notice text, `GET`; sets `Access-Control-Allow-Origin: *`.
- The test server never purges by itself. With `--data`, it creates `<datei>.pid` while it is running.

### Purge in tests

```bash
# Stop the test server first (it keeps the data in memory).
node server/dev/purge.js --data dev-daten.json --before 2026-11-24T10:00:00.000Z
node server/dev/purge.js --data dev-daten.json --now 2027-06-01T00:00:00.000Z
```

- `--before`: boundary C directly; `--now`: server clock, C = clock − `purgeMonths` × 30 days as in the
  daily run; without either, the real clock applies.
- If a test server is still running with this file (`<datei>.pid` belongs to a living process),
  the tool aborts.
- Output: rows before and after, number of removed rows, `purgedBefore` and
  `purgedCursor`; no contents.
- Afterwards, restart the test server with the same file; it reports `purge` to devices with an older
  purge state.

### Limits

| Limit | Value | Result when exceeded |
|---|---|---|
| whole body | 8 MiB (UTF-8) | `bad_request`, even before the key check |
| changes per request | 200 | `bad_request` |
| one record (`JSON.stringify`) | 32 KiB = 32 768 bytes (UTF-8) | `bad_request` |
| `id` | 1–64 characters | `bad_request` |
| `type` | 1–32 letters A–Z/a–z | `bad_request` |
| `updatedAt` | exactly `JJJJ-MM-TTThh:mm:ss.sssZ`, valid date | `bad_request` |
| key | at most 512 characters | `auth` |
| `deviceId` | optional, 1–128 characters | `bad_request` |
| page when fetching | 500 records (+ winners) | `more: true` |
| waiting for the lock | 10 s (Apps Script) | `busy` |

The body limit is deliberately larger than 200 × 32 KiB (6.25 MiB), so that every request that
stays within the per-record limits is also accepted as a whole.

**Random source for the key:** Apps Script offers no direct access to
cryptographic random bytes. According to the documentation, `Utilities.getUuid()` corresponds to
`java.util.UUID.randomUUID()`, which uses `SecureRandom` (122 random bits per UUID). Three UUIDs
(366 bits) are condensed with SHA-256 to exactly 32 bytes and encoded as base64url without `=`
(43 characters). `Math.random()` is not used.
