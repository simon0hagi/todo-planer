# ToDo-Planer – Setup and usage

Status: version 1.0.0, 2026-11-24. For developers: [README.md](README.md), rules for operations in
[docs/OPERATIONS.md](docs/OPERATIONS.md).

## Overview

| Part | Where | What for |
|---|---|---|
| **Server** | Google spreadsheet with Apps Script in your Google account | holds all data and distributes changes |
| **Website** | this laptop, Firefox, `http://localhost:4280` | tasks at the computer, keyboard, pairing via QR code |
| **Android app** | Pixel 8 and Galaxy Tab S8 | tasks on the go, reminders, sharing into the app |

Every device also has all data itself and works offline. As soon as it is online, it syncs
with the server. Only the **sync key** gives access to the server.

Both apps show German or English, following the system language; you can override it per device
under Settings → Language (since website 1.6.0 and app 1.7.0). This guide names the English
labels; with German they read e.g. Settings = Einstellungen, Pair = Koppeln, More = Mehr.

One-time setup, in this order, about one hour in total:

1. Deploy the server
2. Start the website and pair it
3. Create the signing key for Android
4. Build the Android app
5. Install the app on the Pixel 8 and Tab S8 and pair it
6. Go through the checklist ([CHECKLIST.md](CHECKLIST.md))

---

## 1. Deploy the server

Follow **[server/SETUP.md](server/SETUP.md), steps 1 to 5**. Afterwards you have:

- the **sync key**: straight into the password manager, as entry „ToDo-Planer Sync-Schlüssel“.
  It is shown only once.
- the **server address** (ends in `/exec`): into the same entry.

Finally, choose **ToDo-Planer → Jetzt aufräumen** once in the spreadsheet. A message appears like
„0 Zeilen entfernt. Aufgeräumt bis …“. In the script editor under **Triggers** there is then exactly one
entry `runDailyPurge`.

## 2. Start the website and pair it

### Start

1. In the folder `C:\ClaudeTesting\todo-planer`, double-click the file **`Website-starten.cmd`**.
2. A black window builds the website (a bit longer the first time) and opens Firefox with
   `http://localhost:4280`.
3. In Firefox, create a **bookmark** for exactly this address (or pin the tab).

You can close the window afterwards. The website also starts from the bookmark without a running
server. You only need the start script for updates.

> **Always use exactly `http://localhost:4280`**, not `127.0.0.1` and no other port.
> Under a different address the app is empty and not paired.

### Configure Firefox

- **Do not let it delete data:** If Firefox deletes cookies and site data on exit
  (Settings → Privacy & Security → „Cookies und Website-Daten beim Beenden von Firefox
  löschen“), then under **Manage Exceptions** add `http://localhost:4280` with „Erlauben“.
  Otherwise the website is unpaired after every restart.
- **Notifications:** When you create a reminder for the first time, the website asks. Click
  „Erlauben“. On the laptop, reminders only arrive while the tab is open (pinned is handy).

### Pair

1. Bottom left: **Settings**.
2. Under “Pair device”, paste the **server address** and **sync key** from the password manager,
   **Pair**.
3. The status changes to “Paired with …”, “Last sync” shows a time.

Do **not** click “Add demo data”. It creates sample tasks that are synced to all
devices.

## 3. Create the signing key for Android

Android only installs updates if they are signed with the **same key**. The key
is outside the project and only with you.

In PowerShell:

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.todo-planer"
```

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -keystore "$env:USERPROFILE\.todo-planer\release.jks" -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10000 -alias todo-planer -dname "CN=ToDo-Planer"
```

- keytool asks twice for a **password** (input invisible). Choose a long password
  and save it in the password manager as „ToDo-Planer Signaturschlüssel“.
- **Back up:** attach the file `%USERPROFILE%\.todo-planer\release.jks` to the same
  password manager entry or copy it to a USB stick. If it is lost, the app can only be
  updated by uninstalling and pairing again. The data is not lost then; it is on the
  server.
- Never put the file in the project folder, never send it.

## 4. Build the Android app

In PowerShell in the project folder:

```powershell
powershell -NoProfile -File C:\ClaudeTesting\todo-planer\android\release.ps1
```

- Keystore file and alias: just **Enter** (the defaults match step 3).
- Enter the keystore file password. For the key password, **Enter** (the same).
- The build takes a few minutes. At the end it shows the path, version `1.0.0 (Build 10000)` and the
  **SHA-256 of the certificate**. Copy the fingerprint into the password manager entry: it lets
  you recognize later that an APK comes from you.

The APK is at `C:\ClaudeTesting\todo-planer\android\app\build\outputs\apk\release\app-release.apk`.

## 5. App on the Pixel 8 and Tab S8

### Get the APK onto the device

One way is enough:

- **Quick Share** (Windows → Android): right-click `app-release.apk` → Share → Quick Share → device.
- **USB cable:** connect the device, choose „Dateiübertragung“, copy the APK into the `Download` folder.
- **Google Drive:** upload, open it on the device in the Drive app.

### Install

1. On the device, tap the APK (from „Dateien“/„Eigene Dateien“, Drive or the Quick Share notification).
2. Android asks whether this source may **install apps** → Settings → allow → back.
3. **Install**. If Play Protect warns about an unknown app: you built it yourself.
   „Details“ → **Install anyway**. Decline uploading it for scanning, if asked.
4. Afterwards you can revoke the permission from step 2 again.

### Pair

1. On the laptop in the website: Settings → **Show QR code**.
2. In the app: **More → Settings → Scan QR code**, scan the QR code.
3. On the laptop, **Hide QR code**. It contains the key.

### Notifications and battery

- **Notifications:** When you create a reminder for the first time, the app asks. **Allow**.
  Later: settings in the app → Notifications → “Allow notifications”.
- **Pixel 8:** System settings → Apps → ToDo-Planer → **App battery usage → Unrestricted**.
- **Tab S8 (Samsung):** Settings → **Battery → Background usage limits → Never sleeping
  apps** → add ToDo-Planer. If the app is listed under „Apps im Standby“ or „Apps im
  Tiefschlaf“, remove it there. Without this, Samsung can delay reminders.

## 6. Checklist

Afterwards, go through **[CHECKLIST.md](CHECKLIST.md)** and write „ok“ for each item or what
happened. We will then fix errors together.

---

## Usage in brief

| What | Website | App |
|---|---|---|
| Create a task | “Add task” or key `q` | plus button |
| Views | sidebar: Inbox, Today, Upcoming, Planner, Search, Completed, Trash | bottom: Today, Inbox, Planner, More |
| Projects, labels, filters | sidebar, `+` for each | More |
| Board instead of list | project → toggle “List / Board” at the top | project → icon “Show as board” at the top |
| Schedule | planner: drag a task from “To schedule” into the grid or “Schedule …” | planner: long-press and drag, or tap |
| Reminder | in the editor under reminders | in the editor; notification with “Complete” and “Snooze (1 h)” |
| Link from the browser | – | in Chrome **Share → ToDo-Planer** |
| Commands and shortcuts | `Strg+K` command palette, `?` shortcut overview | – |
| Undo | bar at the bottom after every change | bar at the bottom |
| Restore deleted items | Trash (30 days) | More → Trash |
| View completed items | Completed | More → Completed |
| Back up data | Settings → **Export data** (JSON, without key) | – |

**Purge:** The server permanently removes completed and deleted items after a retention period
(Settings → Clean-up, default 6 months). Anyone who wants to keep older completed items sets 24
months or exports beforehand.

## Updating

- **Website:** double-click `Website-starten.cmd`. In open tabs, “New version
  available” appears → **Reload**. Without a click, the new version applies the next time it is opened.
- **App:** We build new versions together (version and build number are increased). Then
  run `release.ps1` as in step 4 and install the APK as in step 5, **over** the old app,
  without uninstalling. Data and pairing remain.
- **New fields** (e.g. “Visible from” from 1.1.0 on): update the website and both devices
  together if possible. An older version keeps the field, but shows such tasks right away.
- **Server:** only if `server/` changes, following [server/SETUP.md](server/SETUP.md)
  “Later: Update the script” (**New version**, not „Neue Bereitstellung“).

## Security

- The server address and sync key give full access to all tasks. Enter them only on your own
  devices, never send them via chat or email.
- Device lost or suspicion: in the spreadsheet **ToDo-Planer → Schlüssel neu erzeugen**, put the new
  key into the password manager, pair all devices again. The data remains.
- The local website server is only reachable from this laptop.

## If something does not work

| Problem | Solution |
|---|---|
| `Website-starten.cmd`: „Port 4280 ist belegt“ | Is the window already running? Otherwise restart the laptop. No other port. |
| „Port 4280 ist gesperrt“ | Windows has reserved the port. Report it, then we look for a solution together. |
| Website empty or “Not paired” | Check the address (exactly `http://localhost:4280`); Firefox data deleted → pair again, the data comes from the server. |
| “The sync key doesn’t match” | Paste the key from the password manager again; if it was regenerated, pair all devices again. |
| “The server is busy right now” | waits by itself and tries again. |
| Reminder on the Tab S8 arrives late | Check the battery settings from step 5. |
| App cannot be installed over the old one („Konflikt“) | different signing key. Use the correct `release.jks`. |

More server messages: [server/SETUP.md](server/SETUP.md), “Troubleshooting”.
