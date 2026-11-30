# Sync

Binding for server, website and Android app. Test cases: `spec/vectors/sync-server.json`
(server) and `spec/vectors/sync-client.json` (both apps).

## Basic idea

- Each app works on its local database. The server is only storage and distributor.
- The server does not know the data model. It stores records as JSON and reads only
  `id`, `type`, `updatedAt`, `deleted` from them.
- The key of a record is the `id` alone.
- **Conflict rule:** The version with the greater `updatedAt` (clock of the changing
  device) wins. On a tie, the one that arrived later wins.

## Call

`POST` to the server URL, body is JSON, sent with
`Content-Type: text/plain;charset=utf-8` (this way the browser sends no preflight request).
Follow redirects. The key is only in the body, never in the URL, never in logs.

### Request

```json
{ "v": 1, "key": "…", "action": "sync", "deviceId": "…", "cursor": 0, "changes": [ … ] }
```

| Field | Rules |
|---|---|
| `v` | protocol version, currently 1 |
| `key` | sync key |
| `action` | `ping` or `sync` |
| `deviceId` | random UUID per installation (for diagnostics only) |
| `cursor` | for `sync`: last received sequence number, initially 0 |
| `changes` | for `sync`: 0–200 complete records |

### Response

Always HTTP 200 (Apps Script cannot set status codes).

```json
{ "ok": true, "epoch": "…", "cursor": 42, "changes": [ … ], "more": false }
```
```json
{ "ok": false, "error": "auth" }
```

| `error` | Meaning | App reaction |
|---|---|---|
| `auth` | wrong key | stop sync, require new pairing |
| `version` | `v` is not supported | notice „App aktualisieren“ |
| `bad_request` | request invalid or too large | show error, do not retry endlessly |
| `busy` | server currently locked | retry later |
| `server` | internal error | retry later |
| `purge` | server has purged, the device has not yet (AP21) | catch up on purge state, retry immediately (see “Purge”) |

`ping` responds with `{ "ok": true, "epoch": "…", "cursor": <current high-water mark> }`.

## Server behavior on `sync`

Under a lock (only one sync at a time):

0. Order of checks: body is valid JSON (else `bad_request`) → key (`auth`)
   → `v` (`version`) → everything else (`bad_request`). Without a valid key the server reveals
   nothing except `auth`.
1. Check the key (comparison via SHA-256; the script properties hold only the hash).
   There is no lockout after failed attempts: the key has 256 bits of randomness, and a lockout
   would only make it possible to lock out the owner.
2. Validate the request: body at most 8 MiB (UTF-8, checked even before the key), body must
   be a JSON object (`[]`, `42`, `null` → `bad_request`); `deviceId` optional, otherwise 1–128 characters;
   `updatedAt` strictly in the format `YYYY-MM-DDThh:mm:ss.sssZ`; `changes` at most 200; per record `id` (1–64 characters), `type`
   (1–32 letters), `updatedAt` (timestamp), `deleted` (boolean), JSON at most 32 KB.
   One invalid record turns the whole request into `bad_request`.
3. For each incoming record:
   - `updatedAt` is more than 5 min in the future (server clock) → set it to server time.
   - No stored record with this `id` **or** incoming `updatedAt` ≥ stored one
     → store it and assign the next sequential number.
   - Otherwise → do not store; mark the stored version as “winner”.
4. Response: `changes` = all records with number > `cursor`, ascending by number, at most
   500; after them the marked winners, unless already included. `cursor` = highest
   delivered number (excluding winners), at least the sent `cursor`; if `more` is false, the high-water mark (since AP21: otherwise the fast path would stay closed after the highest rows are removed). `more` = there are further
   records above the new `cursor`.

The device's own records just uploaded come back in the same response. This is intended.
If the same record is sent again (same `updatedAt`), it gets a new number because of “≥”;
other devices then download it once more. This is harmless.

The apps split large uploads so that a body stays below 8 MiB.

`epoch` is a random identifier generated once when the server is set up. It
changes only when the server's data store has been set up anew.

Fast path: If `changes` is empty and `cursor` equals the high-water mark (which is kept in the
script properties), the server responds without opening the spreadsheet.

### Storage in the Google spreadsheet

One sheet, one row per record, columns: `id`, `type`, `nummer`, `updatedAt`, `deleted`,
`json`. Access only through a narrow storage interface, so that the same logic runs in Node with
an in-memory store (tests, local test server under `server/dev/`).

## App behavior

Locally every record carries the flag **dirty** (“not yet confirmed as uploaded”).
In addition the app remembers `cursor`, `epoch` and `deviceId`.

**Local change:** store the record, set `updatedAt` (see `DATA-MODEL.md`), `dirty = true`.

**One sync:**

1. Select up to 200 dirty records; for each, remember `id` and `updatedAt` as “sent”.
2. Call `sync`. On network error or `ok: false`: change nothing (reaction see error table).
3. `epoch` differs from the remembered one (and one was already remembered)? → remember the new
   `epoch`, `cursor = 0`, all local records `dirty = true`, discard this response, restart sync.
4. For each sent record: if its local `updatedAt` is still the sent one → `dirty = false`.
5. For each record `R` from `changes`, with `L` = local version:
   - no `L` → store `R`
   - `L` not dirty → store `R`
   - `L` dirty and `R.updatedAt` > `L.updatedAt` → store `R`, `dirty = false`
   - otherwise → keep `L`
6. Remember `cursor` from the response. Steps 4–6 in **one** database transaction.
7. `more` is `true` or there are still dirty records → next sync immediately.

What is stored is always the complete version from the server, including unknown fields.
A record from `changes` without a valid envelope (`id`, `type`, `updatedAt`, `deleted`) is
skipped; the rest of the response is applied anyway.

`requestSync` has no effect after `auth`; only a new pairing starts sync again.
Errors without their own code (unusable URL, response not JSON, HTTP 4xx) count as `network`,
HTTP 5xx and responses with an unusable structure as `server`.

**Triggers:** 2 s after a local change (batched); app/tab comes to the foreground; network
back; every 30 s while in the foreground; Android additionally in the background about every 15 min.
Never two syncs at the same time. After errors, growing wait time (5 s, 15 s, 60 s, then 5 min).

**After every sync with changes:** reschedule reminders (`computeNotifications`).

**Diagnostics** (settings page): time of the last successful sync, number of
dirty records, last error.

## Pairing

- Server setup generates the key (32 random bytes, base64url) and shows it once
  in a dialog of the Google spreadsheet.
- Website: enter URL and key, `ping` checks both. The website can show both as a
  QR code (content: JSON `{ "url": "…", "key": "…" }`).
- Android: scan or paste the QR code; stored encrypted via the Android Keystore.
- Website: stored in the browser's local database. Pair only on your own devices.

## Local test server

`server/dev/` starts the same logic as an HTTP server on `localhost` (from the emulator
`10.0.2.2`), key from the environment variable `TODO_DEV_KEY`. Unencrypted HTTP is allowed in the
Android app only in the debug build and only for this address.

## Decisions after AP3/AP6 (2026-11-16)

- **Batching:** “2 s after a local change” = 2 s after the first change; further changes
  during this time go along. During a wait time after errors, the timer and local changes trigger
  nothing; “network back”, `requestSync`, re-pairing and foreground take precedence.
- **`version`/`bad_request`:** no automatic retry; a new attempt only on an
  explicit occasion (`requestSync`, re-pairing, app start/foreground, new local change).
- **Pairing:** the key must have 1–512 characters, otherwise `auth` without a network call. `http:` only for
  `localhost`, `127.0.0.1`, `[::1]` and (Android emulator) `10.0.2.2`; no credentials or
  `#…` in the URL. If local storage fails (Android Keystore), `pair` reports
  `server` for now (own error code later).
- **Redirect:** 301/302/303 are fetched via `GET` without a body (the key never goes to
  the second URL); never from `https` back to `http`; at most 5 hops. Android rejects
  307/308, the browser follows them itself; Apps Script uses 302.
- **Deviation fixed (AP4):** The website, too, retries exactly once after `version`/`bad_request` on a
  new local change. The tab becoming visible is *not* an occasion there
  (only `requestSync`, re-pairing, new local change, page reload).
- **Android:** The app calls `DataModule.get(context)` in `Application.onCreate`, otherwise the
  foreground and network triggers are missing. Unencrypted HTTP to `10.0.2.2` only in the debug build via the
  app's network security configuration.

## Decisions after AP4 (2026-11-16)

- **Pairing:** `pair` strips leading and trailing whitespace from URL and key before it
  validates (both apps; pasted keys often contain a line break).
- **Secure context:** The website needs `crypto.randomUUID` and `navigator.locks`, so HTTPS
  or `localhost`. Hosting in phase 4 only via HTTPS.
- **Export (website):** contains the current data (`getSnapshot`), no deleted records
  and no unknown types. It is a backup for reading, not a sync format.

## Purge (AP21, 2026-11-24)

Goal: completed and deleted items disappear permanently from the spreadsheet after a retention period. No device
brings them back, and no newer change is lost. Which records are affected is
determined by `purgeSet` (LOGIC §15). This is the only place where the server reads fields outside
the envelope.

### Retention period and cutoff

- **Retention period:** `purgeMonths` from the settings record (`id: "settings"`, not deleted).
  Allowed is an integer from 1 to 120; otherwise, and without the record, 6 applies.
- **Cutoff C** = server time − `purgeMonths` × 30 × 24 h. There are no calendar months here.
- **Purge state** in the script properties:
  - `purgedBefore`: the last cutoff, initially none
  - `purgedCursor`: the highest number ever removed, initially 0
  - Both values only grow.

### Server purge run

A time-driven trigger starts it daily. „Einrichten“ creates the trigger. The run has these
steps:

1. Acquire the lock. If the server is busy, the run is skipped until the next day.
2. Compute C. If there is already a `purgedBefore` and C ≤ `purgedBefore`, the run ends
   without change, e.g. because the retention period was extended.
3. Determine `purgeSet(all stored raw versions, C)` and remove these rows. The sheet
   is rewritten in one go, not row by row.
4. Store the cutoff:
   - `purgedBefore` = C, even if nothing was removed.
   - `purgedCursor` = max(previous, highest number of the removed rows).
   - The high-water mark (`highWater`) stays; numbers are never assigned again.

### Sync with purge state

- **Request:** `sync` gets the optional field `purgedBefore`, the purge state the device
  has already applied: timestamp or `null`. If it is missing, `null` applies. Any other value yields
  `bad_request`.
- **Server check:** after validation, before the fast path, and once more under the
  lock.
  - Case: the server has a `purgedBefore`. The device reports `null` or a smaller value.
  - Response: `{ "ok": false, "error": "purge", "epoch": "…", "purgedBefore": "…", "purgedCursor": n }`.
  - In this case the server stores **nothing** from `changes`.
- **`ping`** stays unchanged.

**App reaction to `purge`**, all in one transaction:

1. **`epoch` differs from the remembered one** (and one was already remembered): as with a new `epoch`. Then
   `cursor = 0`, all records become dirty, the remembered `purgedBefore` becomes `null`, and
   sync restarts. The rest of the response is ignored. If no `epoch` is remembered yet,
   the delivered one is remembered, and processing continues with 2.
2. **Remembered `cursor` < `purgedCursor`:** The device might never have seen a deletion that has
   since been removed. Therefore there is a full resync: all records that are **not** dirty are
   removed locally, and `cursor = 0`.
3. **Remove `purgeSet(all local raw versions, purgedBefore)`**, dirty records included. By
   rules 1–3 they are older than the cutoff.
4. **Remember `purgedBefore`** and restart sync immediately, without wait time and without counting
   as an error.

Afterwards the reminders are rescheduled, as after every sync with changes.

**Further app obligations:**
- It sends its remembered `purgedBefore` with every `sync`.
- A new `epoch` from a normal response (step 3 above) also sets the remembered `purgedBefore`
  to `null`.

**Why this is sufficient:**
- A device with `cursor` ≥ `purgedCursor` has already received the last version of every removed row.
  Its local `purgeSet` removes the same records. A newer local version has
  a more recent `updatedAt` and therefore stays according to the rules. It is uploaded and
  prevails like any change.
- A device with a smaller `cursor` fetches everything anew.
- Older versions do not come back, because the device purges before the server accepts anything.

**Test cases:**
- `sync-server.json`: A step with `"purge": true` instead of `request` starts a purge run
  at `serverNow`. Expected is `{ purgedBefore, purgedCursor, removed }`, where `removed` is
  the list of removed ids, sorted.
- `sync-client.json`:
  - The state additionally has `purgedBefore`. If it is missing in the input, `null` applies.
  - It is always in the result.
  - `restart` now means: restart sync immediately, because of a new `epoch` or because of `purge`.

## Decisions after AP21 (2026-11-24)

- **`purgeSet`** lives in the server in `SyncCore.js`. In Apps Script it stays two files.
- **Purge run:**
  - The purge state is stored **before** the rows are removed. If writing
    the sheet fails, the rows stay one day longer. Nothing comes back because of this.
  - The sheet is rewritten with one `setValues`; the surplus rows are deleted.
  - Duplicate rows of a removed id go too. Rows with broken JSON stay.
- **Trigger:** daily around 3 a.m. „Einrichten“ creates it at most once. The menu has
  „Jetzt aufräumen“.
- **Local test server:** `node server/dev/purge.js --data <datei> --before <Zeitpunkt>` or
  `--now <Zeitpunkt>`. The tool works only while the server is stopped and only for testing. A
  freely chosen cutoff exists only here, not via the server URL.
- **`cursor` after purging:** If `more` is false, the server reports the high-water mark (server
  step 4). Otherwise the fast path would stay closed when the highest rows were removed.
- **Unverified:** The following can only be verified in real Apps Script.
  - creating the trigger and the permission prompt
  - `deleteRows` and `clearContent` on the real sheet
  - the lock under real concurrency
  - the run time on large sheets

  This is covered during commissioning.
