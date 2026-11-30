# Checklist for real devices (version 1.0.0)

After the setup from [SETUP.md](SETUP.md). Devices: **L** = laptop with Firefox,
**P** = Pixel 8, **T** = Galaxy Tab S8. After each item write „ok“ or briefly what happened
(screenshots welcome). No sync key on screenshots.

Before, these items could only be checked in the emulator, in Chromium or in headless Firefox,
or not at all.

## A. Server (Apps Script)

- [x] A1 „Einrichten“ asks for the permission for triggers; afterwards there is exactly one `runDailyPurge` under **Triggers**. → **ok (2026-11-24)**
- [x] A2 „Jetzt aufräumen“ reports „… Zeilen entfernt. Aufgeräumt bis …“, no error under **Executions**. → **ok: „0 Zeilen entfernt. Aufgeräumt bis 2026-05-28…“**
- [ ] A3 On the day after the setup: under **Executions** a successful run of `runDailyPurge` around 3 a.m.

## B. Website (L)

- [x] B1 `Website-starten.cmd` builds, opens Firefox at `http://localhost:4280`. → **ok**
- [x] B2 Pairing with address and key works. This verifies that the security policy lets the real server through. → **ok**
- [x] B3 Firefox console (`Strg+Umschalt+K`) shows no red „Content-Security-Policy“ messages. → **ok for the website; red messages only from extensions (content.js, autofill overlay) and one blob: message from Firefox; export works**
- [x] B4 Close the start script window, quit Firefox completely, restart it, open the bookmark: the website starts, data and pairing are there. → **ok (2026-11-24)**
- [x] B5 Second double-click on `Website-starten.cmd` while the first window is still running: it only opens the browser. → **ok (2026-11-24)**
- [x] B6 Checkboxes and radio buttons (e.g. Search → „Erledigte einbeziehen“, settings) look tidy, light and dark. → **ok (2026-11-24)**
- [x] B7 Dark theme (Windows dark or in the settings) in Today, Planner, Board, Editor, Settings: everything readable. → **ok (2026-11-24)**
- [x] B8 Create a reminder in 2 min, leave the tab in the background: the notification arrives, a click opens the task. → **ok (2026-11-24)**
- [x] B9 `Strg+K`, `?`, `q`, `g` then `p` work; in text fields, letters trigger no shortcuts. → **ok (2026-11-24)**

## C. Android app (P and T)

- [x] C1 Installation via the APK without errors; settings show „Version 1.0.0“ and „Build 10000“. (P, T) → **ok P and T**
- [x] C2 Pairing via QR code from the website. (P, T) → **ok P and T**
- [x] C3 Create a reminder in 5 min, swipe the app away, screen off: the notification arrives on time (±1 min). (P, T) → **ok (2026-11-24)**
- [x] C4 The same after a **restart** of the device. (P, T) → **ok (2026-11-24)**
- [x] C5 On the Tab S8 with the battery saving settings from SETUP step 5, leave the device for 30 min, reminder: arrives on time. Also try once **without** the exception and note how late. (T) → **ok (2026-11-24)**
- [x] C6 Notification „Erledigt“ checks off the task; shortly afterwards it is completed on L too. „Später (1 h)“ fires again after 1 h. (P) → **ok (2026-11-24)**
- [x] C7 In **Chrome**, open a page → Share → ToDo-Planer: quick add with title and link, saving creates the task. (P) → **ok (2026-11-24)**
- [x] C8 Planner on the phone: drag a task from „Einplanen“ into the grid; the Undo bar covers no row of the list. (P) → **ok (2026-11-24)**
- [x] C9 Planner on the tablet in landscape: week view, dragging works. (T) → **ok (2026-11-24)**
- [x] C10 Dark theme (system setting) in Today, Planner, Board, Editor, Settings: everything readable; scrim behind dialogs visible. (P) → **ok (2026-11-24)**
- [x] C11 **TalkBack** on (Settings → Accessibility): have the Today list read aloud, check off a task, open the editor and save. Note what is not read aloud or not reachable. (P) → **ok (2026-11-24)**

## D. Sync across all devices

- [x] D1 Create a task on L → appears on P and T (open the app or wait briefly). → **ok (2026-11-24)**
- [x] D2 Change on P, check off on T → the same state on all three. → **ok (2026-11-24)**
- [x] D3 P in airplane mode: create a task and change another one; airplane mode off → both arrive on L. → **ok (2026-11-24)**
- [x] D4 Change the same task offline on P and at the same time on L: afterwards all devices have the same version (the later one wins). → **ok (2026-11-24)**
- [x] D5 Delete a project with tasks on L, restore it from the Trash on T → complete again on all devices. → **ok (2026-11-24)**
- [x] D6 Look at something in the spreadsheet (do not change): the sheet „Daten“ grows with the tasks, column `json` filled. → **ok (2026-11-24)**

## E. Result

- Date of the check: 2026-11-24 (A3 follows on 2026-11-25)
- Errors found: none. Wishes for follow-up fixes are in PLAN.md, phase 4, “After the real test”.
