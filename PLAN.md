# ToDo-Planer – Project plan

As of: 2026-11-15 (3rd version) · Working title „ToDo-Planer“ (name can be changed freely) ·
Status: **Phases 0–3 completed; Phase 4 (rollout) in progress, as of 2026-11-24**

Task management modeled on Todoist with a calendar planner, synchronized between
several Android devices and the browser. This document is also the basis for
commissioning subagents. The orchestrator (main session) keeps it up to date.

---

## 1. Architecture decisions

| Topic | Decision | Reason / consequence |
|---|---|---|
| Android | **Native app in Kotlin** (Jetpack Compose, Room, WorkManager, AlarmManager) | Chosen by the user: bad experience with web apps on the phone. Real app UI, offline with a local SQLite database. Distributed as an APK. |
| Browser | **Own website** (React + TypeScript + Vite, Tailwind, FullCalendar, offline-capable as a PWA) | Chosen by the user. Classic website, can be tested automatically in the browser. No Firefox extension. |
| Consequence: two codebases | Logic (recurrences, reminder times, views, filters, sync) is built twice, in Kotlin and TypeScript | Parity is enforced through **shared test cases** (`spec/vectors/`, language-neutral JSON): both implementations must pass the same cases. Roughly double the effort for UI and logic. |
| Server | **Google Apps Script** as a web app, data in a Google Sheet | Chosen by the user: no new account, free permanently, known from the Zeitkonto project. |
| Server stays “dumb” | The server stores records as JSON with a sequence number and does not know the data model | New fields/features need no new server deployment. The model lives only in `spec/` and the two apps. |
| Access | **Sync key** instead of login: server address + long random key, transferred to the phone from the website via QR code | Apps Script has no login of its own for third-party clients. The key lives only in the script properties and locally on the devices, never in code, never in an address. |
| Sync | Polling instead of live push: immediately after an own change, every 30 s in the foreground, Android in the background roughly every 15 min | Apps Script cannot notify on its own. Changes appear on other devices with up to ~30 s delay. |
| Notifications Android | Locally scheduled exact alarms from the local database | Works without network. |
| Notifications browser | Only while the website is open in a tab/window | Not possible otherwise without a push service; accepted by the user. |

Evaluated and rejected: Supabase (new account), Flutter and Capacitor (one codebase, but not
wanted), Kotlin Multiplatform for shared logic (tooling risk higher than the benefit).

### Open decisions

- ~~E2 Web hosting~~ – decided on 2026-11-24: The website runs **locally** on the Firefox laptop
  (fixed address `http://localhost:<Port>`, service worker for starting without a running server).
  Can be changed later (e.g. Cloudflare Pages). The sync server stays Apps Script.
- **E4 GitHub:** approved on 2026-11-24: `main` lives in a **private** GitHub repo. Pushing
  still happens only on explicit request.
- ~~E3 Git~~ – approved on 2026-11-15: local repo, one commit per accepted work package
  (subagents commit on their own branch, the orchestrator merges into `main` after acceptance). No push without explicit request.

---

## 2. Feature scope

Legend: **K** = core (fixed) · **S** = standard (included unless you object) ·
**O** = optional. Everything applies to Android **and** the website, unless noted otherwise.

### Core

| ID | Feature |
|---|---|
| K1 | Tasks with title, description, priority P1–P4 (colored) |
| K2 | Categories: projects (with color, a task belongs to exactly one) + labels (any number, across projects) |
| K3 | Deadline: date, optional time; overdue tasks highlighted |
| K4 | Reminders: several per task, fixed point in time or relative („30 min vor Deadline“ / „10 min vor geplantem Block“) |
| K5 | Planner: day and week calendar; schedule tasks as a time block via drag & drop, move them, drag the duration; a task can have several blocks |
| K6 | Sync between several Android devices and the website, usable offline |
| K7 | Pair a device via sync key (QR code or paste) |

Important for the model: **deadline** (by when must it be done) and **scheduled time block**
(when do I do it) are separate. „Heute“ shows both: due/overdue today or scheduled today.

### Standard

| ID | Feature |
|---|---|
| S1 | Views Inbox / Today / Upcoming / Project / Label |
| S2 | Subtasks and sections within projects |
| S3 | Recurring tasks (daily, weekdays, every Mon, every 2 weeks, monthly …) |
| S4 | Notification actions „Erledigt“ and „Später (1 h)“ directly in the Android notification |
| S5 | Search across all tasks |
| S6 | Light and dark mode |
| S7 | Undo after completing/deleting |
| S8 | Export/backup as a JSON file (in addition, the data is in your Google Sheet anyway) |
| S9 | Ordering via drag & drop, sorting by priority/deadline |

### Optional (selection from 2026-11-15)

| ID | Feature | Status |
|---|---|---|
| O2 | Duration estimate per task + daily capacity in the planner (warning on overbooking) | **confirmed** |
| O4 | Show external calendars (Proton Calendar) in the planner, read-only | deferred (see below) |
| O5 | Kanban board as an alternative project view | **confirmed** |
| O6 | Saved filters („P1 diese Woche“, „ohne Deadline“) | **confirmed** |
| O10 | Android “Share to”: create a task from text/link from other apps | **confirmed** |
| O15 | Templates for recurring projects/checklists | **confirmed** |
| O16 | Keyboard shortcuts + command palette (website only) | **confirmed** |
| O17 | View „Erledigt“: recently completed tasks, reopen; history of recurring tasks | **confirmed** (2026-11-23) |
| O18 | Trash: view and restore deleted tasks and projects | **confirmed** (2026-11-23) |
| O1 | Natural-language quick add | rejected |
| O3 | Automatic scheduling | rejected |
| O7 | Daily summary | rejected |
| O8 | Firefox extension | rejected |
| O9 | Home screen widget | rejected |
| O11 | Statistics | rejected |
| O12 | Import from Todoist | rejected |
| O13 | Share projects with others | rejected |
| O14 | Focus timer | rejected |

On O4: The user uses Proton Calendar, not Google, and rates the feature as of low
importance. It will therefore only be decided after Phase 3. Possible approach then: Proton shares the
calendar as an ICS link (check availability in the plan), the server fetches it and converts it
once into events, so that the apps need no ICS parser of their own.

Not planned: iOS, Play Store release, end-to-end encryption, location-based reminders.

---

## 3. Project structure (responsibilities = folders)

```
todo-planer/
  PLAN.md               this document (orchestrator)
  docs/                 DATA-MODEL.md, LOGIC.md, SYNC.md, UI-GUIDE.md (orchestrator)
  spec/
    schema/             data model as JSON Schema (orchestrator)
    vectors/            shared test cases: input → expected output (orchestrator)
  server/
    src/                Apps Script sources (pure logic separated from Google services)
    dev/                local test server (Node) with the same logic
    tests/
  web/
    src/core/           logic in TypeScript, without UI and without network
    src/sync/           local database (Dexie), outbox, sync
    src/features/…      UI per area
  android/
    core/               pure Kotlin logic (JVM module without Android dependency)
    data/               Room, outbox, sync, key storage
    app/                Compose UI, alarms, sharing
```

Rule: Two subagents never write to the same folder at the same time. Only the orchestrator changes
`docs/` and `spec/`; whoever needs something there reports it.

---

## 4. Contracts (spelled out in Phase 0)

### Data model (short version)

Every record: `id` (UUID, generated by the client), `updatedAt`, `deleted` (delete = mark).
Both apps must preserve fields they do not know unchanged when writing back.

- `project` – name, color, sortOrder, archived, viewMode (list/board)
- `section` – projectId, name, sortOrder
- `task` – projectId, sectionId, parentId, title, description, priority (1–4), deadlineDate,
  deadlineTime (optional), durationMin, recurrence, completedAt, sortOrder, labelIds
- `label` – name, color
- `reminder` – taskId, kind (`absolute` | `beforeDeadline` | `beforeBlock`), at / offsetMin
- `timeBlock` – taskId, startAt, endAt (the assignment in the planner)
- `completion` – taskId, completedAt (history, also for recurring tasks)
- `filter` – name, criteria (O6) · `template` – name, content (O15) · `settings` – daily capacity,
  default block length, week start (O2)

Time: points in time as UTC (ISO 8601); deadlines as date + optional local time.

Recurrence: own small format instead of RRULE (`freq`, `interval`, `weekdays`, `monthDay`,
relative to deadline or completion) – this way the two implementations do not depend on two different
libraries, only on the shared test cases.

### Server interface

A single call via POST (key in the body, never in the address):

- `sync` – sends the cursor number + own changes, receives all changes since that number + new number
- `ping` – check connection and key

Storage: one sheet with columns `id`, `type`, `nummer`, `updatedAt`, `deleted`, `json` (`json` is authoritative). The server assigns
a sequential number on every change (under a lock). Wrong key → rejection. There is deliberately
no lockout after failed attempts (256-bit key; a lockout would only make it
possible to lock out the owner). Binding: `docs/SYNC.md`.

### Sync (the same in both apps)

1. Every change goes into the local database first; the record is marked as “not yet
   uploaded” (decided this way in Phase 0 instead of a separate outbox list).
2. One sync = one call: upload marked records, fetch changes since the remembered number.
3. Fetched records are applied, unless the local version is still marked and newer.
4. Conflict: The version with the more recent change time (device clock) wins, per record.
   If the server rejects an upload as older, it sends the winning version back right away.
5. Triggers: 2 s after an own change, app/tab comes to the foreground, every 30 s in the
   foreground, Android in the background roughly every 15 min.

### Notifications

One function `computeNotifications(daten, jetzt, horizont)` per language, backed by the
shared test cases. From it, Android reschedules the next ~60 alarms (30 days) as soon as
data changes, also after a reboot. The website shows notifications while it is open.

Known limitation: A reminder created on the laptop is only known to the phone after the next
sync (app start or background sync roughly every 15 min).

---

## 5. Phases and work packages

Model per package (raised by one level on request on 2026-11-15): **opus** for clearly defined
implementation, **fable** for tricky logic, **sonnet** for routine work. Haiku is not used.
**Since 2026-11-24 (user's wish): all subagents work with opus**, even where the tables
below still say “sonnet”.

### Phase 0 – Foundation (orchestrator itself)

- Folder structure, `docs/DATA-MODEL.md`, `docs/SYNC.md`, `docs/UI-GUIDE.md` (shared colors,
  priority colors, terms – so that both apps feel the same)
- `spec/schema/` and first `spec/vectors/` (recurrences, reminder times, views, sync merge)
- Empty web project and empty Android project, both of which build and run one test each
  (Android tooling as with Zeitkonto: JBR from Android Studio, SDK, Gradle wrapper)

Done when: contracts are in place; `npm test` and `gradlew test` run green.

**Completed on 2026-11-15.** Checked: web – type check, 8 tests, lint, build, display in the browser.
Android – `gradlew test :app:assembleDebug` successful (tests in all three modules, Room via
KSP, debug APK). Not checked: starting the APK in the emulator or on a device.
Pinned versions: AGP 9.5.1, Gradle 9.6.0, Kotlin 2.4.21, KSP 2.3.14, Compose BOM 2026.09.00,
Room 2.8.5, `compileSdk` 37 (required by the libraries), `targetSdk` 36, `minSdk` 26;
web: React 19, Vite 8, TypeScript 6, Vitest 5, Tailwind 4.

### Phase 1 – Skeleton (parallel)

| AP | Content | Folder | Model | Done when |
|---|---|---|---|---|
| AP1 Server | `sync`/`ping`, sheet storage behind an interface, number assignment under a lock, key check, setup with key dialog, local test server with the same logic | `server/` | opus | passes `spec/vectors/sync-server.json`; further Node tests green (paged fetching, repetition of the same upload, size limits); test server runs |
| AP2 Web logic | Recurrences, `computeNotifications`, view queries, sorting | `web/src/core/` | opus | passes all `spec/vectors` |
| AP3 Web sync | Dexie schema, outbox, sync, `Repository` interface for the UI | `web/src/sync/` | fable | test with two simulated devices against the test server: offline change, concurrent change, delete |
| AP4 Web UI | Shell, navigation, pairing (address + key, show QR), list views, task editor, projects/labels, S2/S5/S6/S7/S9 | `web/src/features/`, `web/src/app/` | opus | runs against in-memory `Repository`; checked in the browser narrow and wide |
| AP5 Android logic | the same as AP2 in Kotlin | `android/core/` | opus | passes all `spec/vectors` |
| AP6 Android data | Room schema, outbox, sync, background sync (WorkManager), key in the Android Keystore | `android/data/` | fable | the same sync scenarios as AP3 against the test server |
| AP7 Android UI | Compose: navigation, pairing via QR scan/paste, list views, editor, projects/labels, S2/S5/S6/S7/S9 | `android/app/` | opus | checked in the emulator (phone and tablet format) |

Order (adjusted on 2026-11-15; user: everything without Fable first):

1. **Wave 1:** AP1, AP2, AP5 at the same time (server and both logic modules).
2. **Wave 2:** AP4, AP7 at the same time (both UIs). They build on the finished logic,
   instead of provisionally rebuilding views and rules themselves.
3. **Wave 3:** AP3, AP6 (sync, Fable) – need the test server from AP1.

As of 2026-11-15 evening: Wave 1 and the web/Android parity check (296 shared test cases) are in
`main`. AP4 and AP7 (Opus) are **paused** at the user's request (intermediate state committed on
their worktree branches `worktree-agent-a99b99fc993c68916` and `worktree-agent-a2f6d51d6e794bd0a`,
continue there via SendMessage). AP3 and AP6 run with Fable, moved ahead.

As of 2026-11-16: AP3 (web sync, 437 web tests) and AP6 (Android data/sync, 397 Android tests)
are accepted and in `main`. Open in Phase 1: continue AP4 and AP7, then wiring
(UIs to `createSyncedStore` and `DataModule`) and end-to-end test browser ↔ emulator.

As of 2026-11-16 afternoon: AP4 (website UI, wired to sync, 484 web tests) is
accepted (checked in the browser narrow/wide, light/dark) and in `main`. AP7 (Android UI,
472 Android tests) is accepted and in `main`. End-to-end test succeeded: tasks from the browser
appear in the emulator and vice versa (local test server). **Phase 1 is thus done.**
Real test on the same day: The user set up the Apps Script server and successfully paired Firefox (website
via `localhost`) and the Pixel 8 (debug APK, installed by the user).

As of 2026-11-16 evening: AP9 (Android planner, started by Fable, finished by Opus; 550 Android tests)
is accepted and in `main`. AP12 additionally takes over the field `plannerStartHour` in the
Android settings.

As of 2026-11-23: AP8 (web planner, Opus; 579 web tests, planner logic identical to the Kotlin test
cases) is accepted and in `main`. Deliberate differences from Android: in wide layout, day/3 days/week
can be selected, the mouse drags without a long press.

As of 2026-11-23 afternoon: AP10 (Android reminders, Opus; 597 Android tests) is
accepted and in `main`. On time in the emulator (≤ 3 s) with the app swiped away, in Doze mode and
after a reboot; „Erledigt“ from the notification reaches the server. Rules in UI-GUIDE
“Decisions after AP10”.

As of 2026-11-23 evening: AP11 (web notifications, Opus; 630 web tests) is accepted and in
`main`. Checked in the built-in browser with a mocked Notification API (two tabs, click,
closing on completed/deleted); throttling and sleep state only in unit tests. Real test in
Firefox passed by the user (notification on time). Phase 2 is done.

As of 2026-11-23 (Phase 3): Contract for AP12 defined – `dayLoad` in LOGIC §10 with
`spec/vectors/dayLoad.json` (10 cases). AP12 (Sonnet; 645 web, 608 Android tests) is accepted and
in `main`: day load and overbooking warning in both planners, `plannerStartHour` in the
Android settings. Duration in the editor, default block length and capacity already existed.

As of 2026-11-23 evening: AP14 (Kanban, Opus; 665 web, 621 Android tests) is accepted and in
`main`. Sync probe website ↔ emulator passed in both directions. Rules in UI-GUIDE
“Decisions after AP14”.

Contract for AP15 defined: `filterView` in LOGIC §11 with `spec/vectors/filterView.json`
(18 cases). AP15 (filters, Opus; 699 web, 645 Android tests) is accepted and in `main`;
sync probe website ↔ emulator passed in both directions. Rules in UI-GUIDE
“Decisions after AP15”.

Contract for AP16 defined (user wants Opus instead of Sonnet): template structure version 1,
`templateFromProject` and `instantiateTemplate` in LOGIC §12 with shared test cases. Until
AP16 is merged, both test runners report „kein Läufer“ for these two.
AP16 (templates, Opus; 726 web, 663 Android tests) is accepted and in `main`. Sync probe
website → emulator passed: template saved on the website, a project created from it in Android,
same structure on both sides. Added to LOGIC §12: rules for tolerant
reading and forward references in `parentKey`, with a fourth test case. Rules in UI-GUIDE
“Decisions after AP16”.

Requirements for AP17 (shortcuts, command palette, overview, disabling per WCAG 2.1.4) in
UI-GUIDE. AP17 (keyboard, Sonnet, website only; 795 web tests) is accepted and in `main`.
Checked on `main` in the browser: `g d` and `Strg+K` → „pla“ → Enter. Rules in UI-GUIDE
“Decisions after AP17”.

AP18 (Share to, Opus, Android only; 694 Android tests) is accepted and in `main`. Bidi control characters
are additionally removed. Probe in the emulator with the share intent as Chrome sends it, via the
system chooser. Sharing directly from Chrome remained unchecked, because the Zeitkonto app blocks the browser in the AVD
→ catch up on a real device. Rules in UI-GUIDE “Decisions after AP18”.

AP19 (Completed view, Opus; 822 web, 713 Android tests) is accepted and in `main`. Contract in advance
in LOGIC §13 (`completedView`, 7 cases). Sync probe passed: completed on the website, reopened in Android under
„Erledigt“, afterwards open in both apps in „Uni“. Rules in UI-GUIDE “Decisions after AP19”.

AP20 (Trash, Opus; 871 web, 750 Android tests) is accepted and in `main`. Contract in advance: `deletedWith`,
tombstone (DATA-MODEL), LOGIC §14 (`deletionGroup`, `restoreCascade`, `trashView`, 20 new cases). Sync probe passed:
project with section, subtask and reminder deleted on the website, restored in Android → on the server
all records except `updatedAt` as before; a task deleted on its own beforehand stayed in the Trash; permanently deleted →
only the envelope left, gone on both sides. Rules in UI-GUIDE “Decisions after AP20”. Phase 3 is thus done.

AP21 (purge, Opus; server 88, web 896, Android 770 tests) is accepted and in `main`. Contract in advance:
SYNC.md “Purge” (boundary, purge state, error `purge`, devices catching up), LOGIC §15 (`purgeSet`),
setting `purgeMonths`; 16 new cases. Sync probe passed: data file 96 → 77 rows; Android was offline,
its record changed while offline arrived, removed data did not come back. Fixed afterwards: `cursor` = high-water mark when
nothing more follows. Incident: The agent once called `npx tsc` without installed dependencies and thereby downloaded and ran the
third-party package `tsc@2.0.4` – checked: official placeholder of the TypeScript team, only a
notice text, no install scripts. Real Apps Script (trigger, sheet) will be checked during rollout.

AP22 (polish, Opus; server 88, web 906, Android 778 tests) is accepted and in `main`. Requirements in advance in
UI-GUIDE “Requirements for AP22”. Search the same in both apps (switch „Erledigte einbeziehen“, open ones first),
Undo bar in the planner in the page flow instead of over the scheduling list, dark theme recalculated and
corrected, „Version 0.1.0“ in the settings. Documented with screenshots (emulator, browser narrow and wide, light
and dark). Reported contrast deficiencies in the light theme are in UI-GUIDE “Decisions after AP22”. The package
continued in the same agent after an abort due to a usage limit.

AP22b (contrasts in the light theme, Opus; server 88, web 939, Android 782 tests) is accepted and in `main`. In advance:
new table roles Field border and Scrim, orange light #C76A0A, rule “never use colors as text”. Both apps
now check their colors by test against the table in the UI-GUIDE. The website's custom-drawn checkboxes
only viewed in Chromium → Firefox in the real test. Rules in UI-GUIDE “Decisions after AP22b”.

AP23 (release build, Opus; server 88, web 984, Android 783 tests) is accepted and in `main`. Contract in advance in
`docs/OPERATIONS.md`. Website: `http://localhost:4280`, local server `web/scripts/serve.mjs` (loopback only, CSP),
service worker with update bar, `Website-starten.cmd`. Android: version 1.0.0 (build 10000), signing only from
environment variables, `android/release.ps1`. Probe in Firefox 160 headless: start without server and update bar
passed; signed APK checked in the emulator. We check the CSP against real Apps Script during rollout.
Rules in OPERATIONS.md “Decisions after AP23”.

`SETUP.md` (setup in six steps, usage, updating, troubleshooting) and `CHECKLIST.md`
(server, website, app, sync; 29 items) are in the repo root folder. Open thought for the follow-up fix:
The website does not request persistent storage (`navigator.storage.persist()`); when storage is low,
Firefox could discard its data. The data is then still on the server, only unsent changes and the pairing are missing.

Each subagent works in its own Git worktree on its own branch and commits
there. Only the orchestrator merges into `main`, after acceptance. This way parallel
packages do not get in each other's way with `package.json`, lock files and Gradle builds.

The orchestrator defined shared types and the interface to data storage in advance:
`web/src/core/model.ts`, `web/src/core/repository.ts`,
`android/core/…/model/Records.kt`, `android/core/…/repo/Repository.kt`.

Afterwards the orchestrator connects everything and checks the end-to-end path: create a task in the browser →
appears in the emulator and vice versa.

**Early real test:** As soon as AP1 is done, you deploy the script once in your Google account
(instructions included). This shows early on whether the call from the browser and the
response times work in practice.

### Phase 2 – Planner and notifications

| AP | Content | Folder | Model | Done when |
|---|---|---|---|---|
| AP8 Web planner | Day/week view, task list to drag in from, move block/drag duration/remove, deadlines as markers | `web/src/features/planner/` | opus | checked with the mouse in the browser; blocks appear in the emulator |
| AP9 Android planner | Custom timeline in Compose (phone: day/3 days, tablet: week), drag a task in, move, drag duration | `android/app/…/planner/` | fable | checked by touch in the emulator; blocks appear in the browser |
| AP10 Android notifications | Exact alarms incl. permissions, actions S4, rescheduling after reboot and data change | `android/app/…/notify/` | opus | in the emulator: reminder fires on time with the app closed; „Erledigt“ works and syncs |
| AP11 Web notifications | Permission, firing while the page is open, settings | `web/src/features/notify/` | sonnet | reminder appears in Firefox with the tab open in the background |

### Phase 3 – confirmed optional features

Each package has a web part and an Android part, which go to two subagents in parallel.
(AP13 was the external calendar, O4 – deferred, the number stays unused.)

| AP | Content | Model | Done when |
|---|---|---|---|
| AP12 Duration + capacity (O2) | Duration in the editor, default block length, daily capacity, sum and warning per day in the planner | sonnet | sums in shared test cases; warning visible in both apps |
| AP14 Kanban (O5) | Board per project, columns = sections, drag cards | opus | dragging changes section and order and syncs |
| AP15 Filters (O6) | Evaluation in both logic modules, filter editor | opus | shared test cases for all criteria green |
| AP16 Templates (O15) | Save a project as a template and create a new one from it | sonnet | round trip yields the same structure, also across devices |
| AP17 Keyboard (O16, web only) | Shortcuts, command palette, shortcut overview | sonnet | shortcuts do not fire in text fields |
| AP18 Share to (O10, Android only) | Receive text/link, quick add prefilled | opus | a link from the emulator browser creates a task |
| AP19 Completed view (O17) | Completed tasks by `completedAt` descending, grouped (Today/Yesterday/This week/Older), filter by project, load more on scroll; checkmark = `reopenTask`. Recurring tasks: `completion` entries only as history, without restoring (after AP21 only within the purge retention period) | sonnet | reopened task appears in its list and on the other device |
| AP20 Trash (O18) | Deleted tasks and projects of the last 30 days; „Wiederherstellen“ brings back everything that was deleted along with the same deletion (subtasks, reminders, blocks, sections). „Endgültig löschen“ only empties the content, the deletion mark stays for sync. **Beforehand, the orchestrator defines `restoreCascade` in LOGIC.md with shared test cases.** | opus | restoring yields the same state in both apps as before the deletion, also after sync |

### Phase 4 – Rollout

Order (confirmed by the user on 2026-11-24):

1. **AP21 Purge** – first, because it changes the server and sync; this way the script is deployed
   only once. Beforehand, the orchestrator defines the rules (see table).
2. **AP22 Polish** – leftovers from Phases 1–3: Android search hides completed tasks like the website;
   Undo bar does not cover the planner tray on the phone; review the dark theme in both apps;
   version number in the settings.
3. **AP23 Release build** – website: service worker and manifest (start without a running server), fixed
   address, start script. Android: signing from environment variables (key file outside the
   repo), version 1.0.0, check the release build.
4. **`SETUP.md`** for setup and usage, plus a checklist for real devices
   (`CHECKLIST.md`). *Completed 2026-11-24.*
5. **Rollout by the user** (orchestrator guides): deploy the script in their Google account,
   sync key into the password manager; generate the signing key with `keytool`
   (password only from the user); get the APK onto Pixel 8 and Tab S8 (no USB access by Claude);
   start the website, pair the devices. *Completed 2026-11-24:* server deployed (one trigger
   `runDailyPurge`, „Jetzt aufräumen“ ok), website on `localhost:4280` paired (CSP with real
   Apps Script ok), APK 1.0.0 installed and paired on Pixel 8 and Tab S8. Fixed afterwards:
   `release.ps1` received an empty hidden password in the terminal of the Claude app → now
   a Windows dialog as a fallback and immediate abort without a password.
6. **Real test per checklist** (Pixel 8, Tab S8, Firefox laptop): Samsung battery saving, „Teilen an“
   directly from Chrome, TalkBack, dark theme, sync across all devices. Errors → follow-up fix.
   *Completed 2026-11-24:* all items in B, C and D ok, no errors. Check A3 (nightly purge run)
   on 2026-11-25.
7. **Afterwards O4 calendar:** check ICS sharing at Proton, then decide.

**After the real test – the user's wishes (2026-11-24), not yet commissioned:**

- **W1 Website, sync icon:** Clicking the sync icon at the bottom of the sidebar
  (`SyncIndicator` in `web/src/app/Shell.tsx`) leads to the settings. Wanted: the click
  syncs immediately (“refresh”). The way to the settings remains via „Einstellungen“.
- **W2 Android, switching between tabs:** On the Pixel 8 the app feels somewhat slow, because every
  switch of the bottom tabs is animated (default transition of `NavHost` in
  `android/app/.../ui/AppRoot.kt`). Wanted: tabs without or with a very short transition.
- ~~**W3 Website, persistent storage:**~~ `navigator.storage.persist()` – deferred by the user on
  2026-11-24 (little benefit, the data is on the server).
- **W4 Android, app icon:** The app has no icon of its own (no `android:icon`, no
  `mipmap` resources), the launcher shows the Android default icon. Wanted: own icon,
  as an adaptive icon with foreground, background and monochrome version (Android 13
  “themed icons”). Motif confirmed by the user on 2026-11-24: like the website
  (`web/public/icon.svg`, white checkmark on petrol `#0F766E`).

W1, W2, W4 run as AP24 (requirements in UI-GUIDE “Requirements for AP24”, version 1.0.1).
**AP24 accepted (2026-11-25):** merge b806518; web 991 tests (+7), Android 799 (+16), server 88.
Sync icon syncs on click, Android tabs without transition, adaptive app icon, version 1.0.1.
Decisions in UI-GUIDE. Open: check on the Pixel 8 with the release build whether tab switching now
feels smooth (in the emulator, building the Today/Inbox list takes one frame of about 350–400 ms).

**New wishes (2026-11-25), not yet commissioned:**

- **W5 Start date:** Tasks appear only from a start date on, especially recurring ones.
  Example: weekly task, shows up on Mondays, deadline on Thursdays. Needs a new field
  (working name `startDate`) in DATA-MODEL, schema, LOGIC (views, recurrence shifts the
  start by the same interval as the deadline), shared test cases and sync. Before the start (decided by the
  user on 2026-11-25): hidden in Today, Inbox, Upcoming, planner tray and
  filters; in the project list and search faded with „ab <Tag>“.
  **Contract in place (2026-11-25):** DATA-MODEL `task.startDate`, LOGIC §16, schema,
  test cases; UI-GUIDE “Requirements for AP25”. Runs as **AP25** after AP24, version 1.1.0.
  **AP25 accepted (2026-11-25):** merge fe74e04; web 1016 tests, Android 821, server 88.
  Sync of `startDate` in both directions verified in the emulator. Decisions in UI-GUIDE.
- **W6 Tablet UI:** The Android app should make better use of the space on the Tab S8. Reference from the
  user (2026-11-25): two screenshots of Todoist on the Tab S8 in landscape, dark. What they show:
  - **Fixed sidebar on the left** (about a quarter of the width) instead of a bottom tab bar: at the top
    settings; search, Inbox, Today, Upcoming, Filters & Labels; below that „Meine Projekte“ with
    `+`, collapse and number of open tasks per entry; selected entry highlighted.
    On the right the content with its own header, plus button at the bottom right.
  - **Quick add** as a bar at the bottom of the content area (not over the sidebar), title and
    below it a row of chips: project, date, attachment, priority, reminders; send on the right.
  - Orchestrator's proposal: layout like the website in a wide window (the
    sidebar already exists there). From 840 dp width (Tab S8 landscape) fixed sidebar; 600–840 dp (Tab S8
    portrait) a navigation bar at the edge (Navigation Rail) with the same destinations; below that as before.
    After W2 (AP24), because both affect `ui/AppRoot.kt`. **Confirmed by the user on 2026-11-25.**
  - **Quick add as a bar on the phone too** (user, 2026-11-25, with a screenshot of Todoist on the
    Pixel 8): rounded bar directly above the keyboard, title field at the top, chips below (`+` for
    more fields, project, date; if there is room priority, reminder), send button on the right in the
    accent color. The rest of the view stays visible and dimmed.
  - **Requirements in place (2026-11-25):** UI-GUIDE “Requirements for AP26”; Android only, version 1.2.0.
    Runs as **AP26** after AP25.
  **AP26 accepted (2026-11-25):** merge 6d73b41; Android 843 tests (+22), server 88; web unchanged.
  Decisions in UI-GUIDE. Not yet checked on real devices and in the release build.

**More wishes (2026-11-25), the user's decisions, planned as AP27 after AP26:**

- **W7 Planner tray with all tasks, Inbox as a folder.** The user sees projects as folders;
  the Inbox is the folder for general items.
  - Tray: a list stacked vertically as before, but with all open, started tasks without a
    block in the visible period, also from projects and without a deadline. Sorting selectable: **deadline**
    (default) or **priority**.
  - Inbox “display only”: first, fixed folder at the top of the project list; page looks like a
    project page, without sections and board. No data change.
  - Bottom bar on the phone: **Heute · Projekte · Planer · Mehr**; „Projekte“ is the folder list with the
    Inbox first.
- **W8 Completed and Trash moved to the back.** Orchestrator's proposal (user: “consider where it
  fits”): website and tablet sidebar without these two entries; they are in the
  **settings** (section „Erledigt und Papierkorb“) and remain reachable via the command palette and shortcuts.
  Phone: under **Mehr** in the lower part above the settings.
- **W9 Copy:** „Duplizieren“ in the task menu, opens the editor of the copy (user). New
  LOGIC function `duplicateTask` (§17) with test cases.
- **W10 Splitting in the planner:** Remaining time (duration minus scheduled blocks) stays in the tray (user);
  „Aufteilen …“ on the block; subtasks can be scheduled individually. The tray shows all tasks, not only those
  of the deadline week.
- **W11 Bug:** Check off subtasks in the board (expandable via the counter „2/5“).
- **W12 Bug:** In the editor, `Strg+Enter` also saves from within the description.
- **W13 Description below the title:** Excerpt small and muted like in Todoist (list one line,
  board two lines); bulleted lists keep their lines (up to three and four, respectively).
- **W14 Indenting by dragging:** When reordering, dragging to the right makes a task a subtask
  of the one above, dragging to the left makes it a parent task again (like Todoist).
- Requirements: UI-GUIDE “Requirements for AP27” (W7–W14). Both apps; website 1.2.0, Android 1.3.0.
- **AP27 accepted (2026-11-25):** merge 795c007; web 1070 tests, Android 881, server 88.
  Decisions in UI-GUIDE. Unchecked: real devices, release build, indenting by dragging in the Android emulator.
- **W15 Tray by folders (2026-11-25):** Planner tray in expandable groups by folder and
  section (user). Requirements: UI-GUIDE “Requirements for AP28”.
  **AP28 accepted (2026-11-25):** merge 8c315d4; web 1078, Android 889, server 88; website 1.3.0,
  Android 1.4.0. Decisions in UI-GUIDE.

**More wishes (2026-11-26), planned, not yet commissioned:**

- **W16 Duration in hours and as a sum:** Input also in hours („2h“, „1,5 h“, „1h30“, „1:30“,
  „90“ = minutes). If a task has no `durationMin` of its own, the sum of the durations of its
  **open** subtasks applies (user). An own value overrides the sum; clearing it restores
  the sum. No new field. New LOGIC functions `parseDuration`, `formatDuration`,
  `effectiveDuration` with test cases. The remaining time in the planner (W10) uses the effective duration and
  also subtracts the blocks of the subtasks; the orchestrator defines the exact rule in LOGIC.
- **W17 Default reminder:** Deadline without time → 1 day before (i.e. at `defaultReminderTime`
  on the previous day), with time → 1 h before. Without a deadline none. Two new fields in `settings`
  (default 1440 and 60 minutes respectively, „aus“ possible), adjustable in the settings. Applies only from now on
  (user): A task gets the reminder when it gets a deadline and has no
  reminder yet. In the editor it is visible in advance and can be removed. As long as it is unchanged,
  its offset follows adding or removing the time. No backfill for existing
  tasks. New function `defaultReminderOffset` with test cases; schema and `parseRecord` extended.
- **W18 Android, sounds per priority:** Four notification channels P1–P4 instead of one. Initially
  P1 and P2 ring with a pop-up, P3 and P4 arrive silently in the status bar (user). Finer adjustment
  is possible in the Android settings; the app links from its settings to each
  channel. The old channel is removed, and the permission notice checks all four.
- **W19 Counters on projects:** Like the Inbox, every project shows the number of open, already
  started parent tasks. This applies to the website sidebar, the tablet sidebar and
  the „Projekte“ tab on the phone. A 0 is not shown. Counting rule in LOGIC §4 with test cases.
- **W20 Website, creating in the planner:** Drag a time range with the mouse on free space, with a
  15 min grid and preview. On release, the editor of a new task in the Inbox opens
  with this time block. Saving creates the task and block, `Esc` cancels. A single click
  uses `defaultBlockMin`. Website only (user); existing dragging of blocks and from the tray
  stays unchanged.
- **W21 Clearly distinguish folders from tasks (2026-11-27):** Project and priority colors are
  the same hues, hence easy to confuse. Projects get a folder icon in their color **everywhere**
  instead of the color dot (user): planner tray, sidebars, „Projekte“ tab, project indication in
  task rows, project picker; both apps. Labels and filters keep their dots, the Inbox its
  icon. In the planner tray, tasks show the priority as a ring like the completion circle (border in
  priority color, light fill) instead of a filled dot. As in the lists, the ring is a
  completion button (user). Completing goes through the same path as in the lists, with Undo, and
  for recurring tasks via the next due date. A click on the ring does not start a
  drag. In addition, the folders there stand out too
  little (user): task rows in a smaller font than the folder header, folder name
  semibold. The website shows the drag handle only on hover or focus, Android shows it
  muted. Sections remain without an icon.
- **W22 Planner, 3-day view:** Paging forward (arrows, shortcuts, swiping) jumps only one day instead of
  three (user). Day and week view stay. Both apps, in AP29.
- **W23 Board like Google Keep (2026-11-28):** Horizontal scrolling in the board is annoying (user).
  Website and Android tablet (from 600 dp) show the sections as tiles in several columns across
  the full width, without horizontal scrolling. Tile width as before (web `sm:basis-72`, Android
  300 dp). The number of columns follows from the width. Each tile goes, in order, into the currently
  shortest column, on a tie the left one. Tiles show all cards at full height, the page
  scrolls vertically (user). Dragging, auto-scroll at the edge (now vertical), „Ohne Abschnitt“ and
  `j`/`k` in section order stay. On the phone too (website below `sm`, Android below 600 dp)
  the board scrolls vertically instead of horizontally (user, 2026-11-28): there the tiles are stacked in one
  column at full width; swiping per column is dropped.
  **View on the phone separate (user):** The phone remembers list/board per project locally and
  does not sync it. As long as it was never switched on the phone, `project.viewMode` applies. This way
  the project can stay in the list on the phone while it appears as a board on the website and tablet.
  Website and tablet continue to write `project.viewMode`. In AP30.
- **W24 Missed tasks back into the tray (2026-11-29):** If a task is still open although
  all its blocks are over, it appears in the planner tray again, so that it can be
  rescheduled (user). It is in its folder with the note „verpasst: Mo., 14:00“ (user).
  The missed block stays in place when rescheduling (user). Both apps.
  Requirements: UI-GUIDE “Requirements for AP32”. In addition, the two small follow-up fixes from
  AP30 („1 Woche“ and „Nach vorne/hinten“).
- **W25 Check off a single block (2026-11-29):** A time block can be checked off without the
  task being completed (user). Circle in the block (user), checked off faded with a checkmark and
  struck through (user). A checked-off block does not count as missed (W24). New field
  `timeBlock.doneAt` (contract in DATA-MODEL, schema, LOGIC §21, test cases). Both apps, in AP32
  (user). Requirements: UI-GUIDE “Requirements for AP32”.
- **W26 English (2026-11-30):** The repository becomes public under the MIT license (user). Project
  language English: docs translated, new code comments in English, existing comments stay (user).
  The apps get an English UI next to German: follows the system language, can be overridden per
  device in the settings (user). No contract change. In AP31, before W24/W25 (user).
  Requirements: UI-GUIDE “Requirements for AP31”.
- **W27 Origin in the planner block (2026-12-03):** A block in the planner grid shows which project
  and section its task comes from, as its own muted line with the folder icon (user). In AP32
  (user). No contract change. Requirements: UI-GUIDE “Requirements for AP32”.
- Proposed packages, one after another:
  - **AP29** covers W16, W17, W19 and W22 in both apps, with contract (LOGIC, DATA-MODEL, schema,
    test cases) and requirements in the UI-GUIDE in advance; website 1.4.0, Android 1.5.0.
  - **AP30** covers W18 (Android only), W20 (website only), W21 and W23 (both apps), without
    contract change; website 1.5.0, Android 1.6.0. Plus, on Android, the
    reminder text in days („2 Tage vorher“ instead of „48 h vor der Deadline“), see Decisions after AP29.
  - **AP29 accepted (2026-11-27):** merge f7fb526; web 1203, Android 994, server 88; website 1.4.0,
    Android 1.5.0. Decisions in UI-GUIDE. Unchecked: real devices, release build.
  - **AP30 accepted (2026-11-28):** merge 6a2fa61; web 1234, Android 1016, server 88; website 1.5.0,
    Android 1.6.0. Decisions in UI-GUIDE. Unchecked: real devices, release build.
  - **AP31** covers W26 (English UI) in both apps, without contract change; website 1.6.0,
    Android 1.7.0.
  - **AP31 accepted (2026-12-03):** merge 2f7d9b8; web 1275, Android 1054, server 88; website 1.6.0,
    Android 1.7.0. Each app fails only the 8 (W25) vector cases, which AP32 implements. SETUP.md
    names the English labels. Decisions in UI-GUIDE. Unchecked: real devices, release build.
  - **AP32** covers W24, W25, W27 and the follow-up fixes from AP30, both apps, with contract for
    W25 (`timeBlock.doneAt`); website 1.7.0, Android 1.8.0. Starts only after the user's go
    (2026-11-30: wait with AP32).
  - **AP32 accepted (2026-12-04):** merge 6bc9621; web 1312, Android 1084, server 88; website 1.7.0,
    Android 1.8.0. All shared test cases green, including the 8 (W25) cases; one older web test is flaky (UI-GUIDE). Upgrade 1.7.0 → 1.8.0
    checked on the emulator (data and blocks stay). Decisions in UI-GUIDE. Unchecked: real devices,
    TalkBack, release build.

| AP | Content | Model | Done when |
|---|---|---|---|
| AP21 Purge (2026-11-23) | Permanent removal from the sheet after a retention period (default 6 months, changeable in the settings): deleted records, completed one-time tasks together with their reminders, blocks and subtasks, `completion` entries. The server purges via a time trigger and reports a boundary `purgedBefore` in the sync; devices remove the same records locally and never upload older ones again. **Beforehand, the orchestrator defines the rules in SYNC.md and LOGIC.md with shared test cases.** After AP20. | opus | the sheet shrinks; a device that was offline longer than the retention period does not bring back removed data; its own new changes are not lost |

---

## 6. Rules for every subagent assignment

Every assignment contains: goal, own folder, contracts to read (`docs/…`, `spec/…`),
acceptance criterion, required tests – and these fixed rules:

- Write only in your own folder; do not make contract changes yourself, report them instead.
- No secrets in files or output. The sync key is only entered at runtime, never logged and never written into an address.
- Validate input (web: Zod, Android: when reading in, server: every request); database access only parameterized (Room/Dexie); never insert user text as HTML.
- No `rm -rf`, no `sudo`, no `--no-verify`, no new MCP servers or hooks.
- UI texts in German, code and identifiers in English.
- Do not add a dependency without naming it in the report (name, purpose, license).
- Final report: changed files, tests run with results, **what was not tested**, open questions.

The orchestrator accepts every package itself: tests, a look in the browser or emulator,
security review. Only then does it count as done.

---

## 7. Risks

- **The two apps drift apart:** Countermeasures are `spec/vectors`, the UI guide and the rule that every feature is built in both apps in the same package.
- **Apps Script from the browser:** The call via redirect and without a preflight request must work in real Firefox → early real test after AP1. *Completed 2026-11-16: pairing from Firefox works.*
- **Response time and quotas of Apps Script:** Polling only in the foreground and sparingly; “nothing new” is answered without opening the sheet.
- **Planner in Compose (AP9):** no ready-made component, custom build – largest single package.
- **Exact alarms on Android:** Manufacturer battery saving (especially Samsung) can delay alarms → test on the Tab S8.
- **Sync key in the browser:** lives in the browser storage of the respective computer; pair only on your own devices. The key can be regenerated on the server.
- **The sheet grows:** Deleted items stay as a mark, completed items remain. The hard limit (10 million cells ≈ 1.6 million rows) is far away; a sync with changes only becomes noticeably slower from about 30,000 rows → AP21 Purge.
