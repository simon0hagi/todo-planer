# UI Guide

Applies to the website and the Android app, so that both feel like the same program. The website
implements the values as CSS variables, the app as a Compose theme (Material 3). Own look and feel:
Todoist is the model for the interaction, not for the look, names, or logo.

## Terms (UI texts, German)

| Term | Meaning |
|---|---|
| Eingang | tasks without a project |
| Heute | overdue + due today or scheduled |
| Demnächst | the coming days |
| Planer | calendar with time blocks |
| Projekt, Abschnitt | category and its subdivision |
| Label | tag across projects |
| Filter | saved view |
| Aufgabe, Unteraufgabe | |
| Priorität 1–4 | 1 = highest |
| Deadline | when it must be done |
| Zeitblock | when to do it (planner) |
| Erinnerung | notification |
| Wiederholung | recurring task |
| Erledigt, Rückgängig | |
| Gerät koppeln, Sync-Schlüssel | connection to the server |

Form of address: informal du. Short sentences, no exclamation marks. Error messages say what
happened and what you can do.

## Colors

Accent color (buttons, selection, „Heute“ marker): teal.

| Role | Light | Dark |
|---|---|---|
| Accent | `#0F766E` | `#2DD4BF` |
| Text on accent | `#FFFFFF` | `#042F2E` |
| Background | `#FAFAF9` | `#161615` |
| Surface (cards, bars) | `#FFFFFF` | `#1F1F1E` |
| Raised surface (dialogs) | `#FFFFFF` | `#292928` |
| Divider | `#E7E5E4` | `#3A3A38` |
| Field border (inputs, selects, checkboxes) | `#8A8580` | `#8A8580` |
| Scrim behind dialogs | `#000000` at 40 % | `#000000` at 60 % |
| Text | `#1C1917` | `#F5F5F4` |
| Muted text | `#6B6661` | `#A8A29E` |
| Error / overdue | `#C62828` | `#EF9A9A` |

Priorities (border and fill of the completion circle, flag):

| Priority | Light | Dark |
|---|---|---|
| 1 | `#D93025` | `#F28B82` |
| 2 | `#C76A0A` | `#FBBC6A` |
| 3 | `#2F6FDE` | `#8AB4F8` |
| 4 | `#8A8F98` | `#9AA0A6` |

Color keys for projects, labels, filters (`color` field):

| Key | Light | Dark |
|---|---|---|
| `red` | `#D93025` | `#F28B82` |
| `orange` | `#C76A0A` | `#FBBC6A` |
| `yellow` | `#B58900` | `#FDD663` |
| `green` | `#2E8B57` | `#81C995` |
| `teal` | `#0F766E` | `#2DD4BF` |
| `blue` | `#2F6FDE` | `#8AB4F8` |
| `violet` | `#7C4DFF` | `#C5A8FF` |
| `pink` | `#D6336C` | `#F4A6C0` |
| `gray` | `#6B6661` | `#A8A29E` |

Unknown color key → `gray`. Color never carries the meaning alone: priority also as
text („P1“) for screen readers, overdue also as a word or icon.

## Sizes and type

- Grid of 4: spacing 4, 8, 12, 16, 24, 32.
- Corner radius: 8 (fields, cards), 16 (dialogs, bottom sheets), round for the completion circle
  and chips.
- Touch target at least 48 × 48 (Android) or 40 × 40 (website with mouse).
- Font: system font. Sizes 12 (hint), 14 (secondary text), 16 (task title, body text),
  20 (page title), 24 (large heading).
- Task row: completion circle on the left, title, below it one line of secondary info (deadline,
  time block, project, labels, recurrence icon, subtask counter „2/5“).

## Layout

**Website wide (from 900 px):** left sidebar (Inbox, Today, Upcoming, Planner, Filters,
Projects, Labels, at the bottom Settings + sync status), content on the right, task editor as a
side panel on the right.

**Website narrow and Android phone:** bottom bar with **Today · Inbox · Planner · More**
(„Mehr“ = Upcoming, Projects, Labels, Filters, Search, Settings). Floating button „+“
for a new task. Editor as a bottom sheet or full page.

**Android tablet:** navigation rail on the left instead of at the bottom, list and editor side by
side.

## Behavior

- **New task:** title field focused immediately; below it chips for deadline, priority, project,
  labels, reminder, duration. Prefilled from the current view (in a project → that project;
  in „Heute“ → deadline today).
- **Complete:** tap the circle. Then a bar „Erledigt · Rückgängig“ for 5 s.
- **Delete:** never without a way to undo; projects with content also ask for confirmation.
- **Android swipe gestures:** right = complete, left = pick deadline.
- **Deadline picker:** quick picks Today / Tomorrow / Next week / None, below them a calendar,
  time optional.
- **Creating a recurrence:** for monthly/yearly always set `monthDay` (day of the deadline).
- **Empty views** show a short hint instead of nothing („Nichts für heute geplant“).
- **Sync status:** unobtrusive (icon); only errors and „nicht gekoppelt“ are shown as text.
- **Loading:** The UI reads only from the local database; there are no loading screens for
  network calls.

## Date and time

- 24-hour time: `14:30`.
- Relative where possible: „Heute“, „Morgen“, „Gestern“; within the next 6 days the weekday
  („Mittwoch“); otherwise `Mi., 18. Nov.`; another year `18. Nov. 2027`.
- With time: `Morgen 14:30`.
- Week starts on Monday (configurable).
- Duration: `45 min`, `1 h 30 min`.

## Planner

- Grid 15 min; dragging snaps to 15 min.
- New block from a task: length = the task's `durationMin`, otherwise `defaultBlockMin`.
- A block shows the title and the priority color as its left border; completed tasks paler.
- Deadlines appear as a marker in the day header (without time) or as a line at the time.
- „Jetzt“ line on today; on opening, the view scrolls to the current time.
- Android: a long press lifts a task/a block, then drag.

## Accessibility

- Text/background contrast at least 4.5 : 1.
- Everything operable by keyboard (website) or TalkBack (Android); every button has a
  label.
- Dragging always has an alternative without dragging (e.g. „Einplanen …“ in the task's menu).

## Decisions after AP4 (2026-11-16)

- **Size limit in the editor:** What counts is the JSON form in UTF-8. Warning from 80 % of 32 KiB
  (26 214 bytes); saving blocked above 32 KiB − 512 bytes (32 256 bytes). The reserve covers fields
  that the editor does not know (newer versions). If `write` still rejects, the editor stays
  open and shows a message.
- **Imports (website):** UI code may import logic modules directly
  (`core/time`, `core/views` …), not only via `core/index.ts`.

## Decisions after AP7 (2026-11-16)

- **Language:** The Android app runs with a fixed German locale, so that the date and
  time pickers match the texts.
- **Week start:** affects „Nächste Woche“ and the planner; the grid of the Material date picker
  stays on Monday (known limitation).
- **Label view and search:** without a chosen sort, by `sortOrder`, then `id`, across
  projects. Aligned in both apps with AP15; the default there is „Eigene Reihenfolge“.
- **Reminder dialog:** The hint „Benachrichtigungen werden in dieser Version noch nicht
  ausgelöst“ was dropped with AP10/AP11.

## Decisions after AP9 (2026-11-16) – apply to both planners

- **First hour:** The grid starts at `plannerStartHour`, but earlier if a block in the displayed
  period lies earlier (including the after-midnight part of a block from the previous day). If
  the first hour changes, the same time stays in view (no jumping).
- **Daylight saving time:** grid in local wall-clock time; the rule is in the header of
  `android/app/.../domain/planner/PlannerLogic.kt` and applies to the website in the same way.
- **Across midnight:** A block appears on its start day until 24:00 and on the next day from 0:00.
  Whether a task is “already scheduled on this day” (scheduling list) is decided by the start day
  only.
- **Snapping:** The start always snaps to 15 min. The length is `durationMin` or
  `defaultBlockMin` and need not be a multiple of 15; the end then lies between the lines.
  Dragging the duration snaps the end to 15 min, minimum length 15 min.
- **Without dragging:** „Einplanen …“ (date, start, duration) on every task, „Verschieben …“ and
  „Block entfernen“ on the block, each with Undo.
- ~~**Open:** On the phone, the undo bar covers the bottom rows of the scheduling list.~~
  Done with AP22 (see Decisions after AP22).

## Decisions after AP10 (2026-11-23) – apply accordingly to AP11 as well

- **Check on firing:** A due reminder is recomputed from the current data
  (LOGIC §3). It is shown only if it still applies, at most 1 min early and at most
  12 h late (e.g. the device was off). Anything older is silently discarded.
- **„Später (1 h)“:** stored only locally on the device, survives a restart. A new
  „Später“ replaces an older one of the same reminder (`key`). It expires when the task is
  completed or deleted (for recurrences: completed since the „Später“), when the reminder is
  deleted, or when its time is more than 12 h in the past.
- **„Erledigt“:** like checking off (LOGIC §2, so recurrences too), without the undo bar;
  triggers a sync immediately.
- **Cleanup:** Notifications of completed or deleted tasks disappear after every
  data change, including after a sync. At most one notification per reminder (`key`).
- **Permission:** ask once when the first reminder is created, after that only via „Erlauben“
  in the editor or in the settings.
- **Android only:** alarms with `setExactAndAllowWhileIdle` (not `setAlarmClock`, which displaces
  the real alarm clock on the lock screen). Permission `USE_EXACT_ALARM` from Android 13,
  `SCHEDULE_EXACT_ALARM` only up to Android 12; without it, inexact alarms. Rescheduling happens on
  data change, app start, reboot, time/time zone change, app update, and daily.
- **Unverified:** real devices (Samsung battery saving, Tab S8), Android ≤ 12, time/time zone
  change on the device → phase 4.
- **Website only (AP11):** notifications only while the tab is open, without action buttons and
  without a service worker. What had already passed when the page was opened is not caught up;
  reminders missed while the tab is open (sleep, throttling) up to 12 h. Checked by timer, every
  30 s and on visibility/focus. Multiple tabs: display under `navigator.locks` with a device-local
  list of shown reminders (`key` + time, 24 h), plus `tag = key`. A click opens the task in the
  editor.
- **Chrome on Android** cannot do `new Notification()` (only with a service worker); the page
  catches this. On the phone, the app is responsible, not the website.

## Decisions after AP12 (2026-11-23) – apply to both planners

- **Day load** (`dayLoad`, LOGIC §10) in the header of every displayed day, even at 0:
  „2 h 30 / 8 h“. Duration format: „45 min“, „2 h“, „2 h 30“ (minutes two-digit, „1 h 05“).
  Screen reader: „2 h 30 min von 8 h verplant“. Line break only at „ / “, never inside a duration.
- **Overbooked:** warning color, warning triangle, and suffix „+1 h 30“; announcement „…, überbucht
  um 1 h 30 min“.
- **Capacity 0:** only the sum, no warning.
- The display follows dragging, scheduling, removing, and Undo immediately.
- Android settings now have „Planer beginnt um“ (`plannerStartHour`, 0–23).

## Decisions after AP14 (2026-11-23) – board, apply to both apps

- **Toggle** list/board in the project header, stored in `project.viewMode` (synced).
- **Column „Ohne Abschnitt“** comes first and appears when it has tasks, when the project
  has no sections, or as a drop target while dragging.
- **Cards:** open tasks without a parent task, like `projectView`; subtasks as „erledigt/alle“.
- **Moving without a target position** („Verschieben nach …“): to the end of the open cards of the
  target column. When changing columns, all subtasks move along, including completed ones; within
  the column only `sortOrder` changes.
- **Announcement** when moving is the undo snackbar message: „Verschoben nach „X“, Platz n von m“.
- **Dragging:** web mouse from 4 px, touch after a 350 ms long press, Esc cancels; Android long
  press; both auto-scroll at the edge. Without dragging: card menu „Verschieben nach …“,
  „Nach oben/unten“ (no arrow keys on cards).
- **Layout:** phone one column at 85 % width with snapping; from web `sm` or Android 600 dp
  several columns (Android 300 dp), free scrolling.
- **Archived projects** (decided this way by the user on 2026-11-23): project page in list and
  board read-only – no checking off, dragging, swiping, adding, no section actions or
  modifying row actions. Tapping opens the editor; expand/collapse and display sorting
  remain. Project menu: Edit, Save as template (since AP16), Restore, Delete; notice banner with
  „Wiederherstellen“. The check circle remains as a status display („Offen, nur lesbar“). Other
  views (Today, Search, Planner …) remain editable.

## Decisions after AP15 (2026-11-23) – filters, apply to both apps

- **Filter view** like the label view: sort choice with default „Eigene Reihenfolge“
  (`sortOrder`, `id`), menu Edit/Delete; delete without confirmation, with Undo.
- **Editor:** name (1–60 code points), color, priorities, projects incl. „Eingang“ (archived ones
  with „(archiviert)“), labels with „irgendeins/alle“ (only from two labels on), deadline,
  scheduled; „Keine Auswahl = alle“. Deleted entries appear as „(gelöscht)“ and can be
  deselected. Live preview „n Aufgaben“.
- **New task from a filter:** project only if exactly one is selected, exists, and is not
  archived (`inbox` → Inbox); label only if exactly one exists; priority only if
  exactly one is selected.
- **Navigation:** website sidebar „Filter“, Android under „Mehr“; order via
  Move up/down.
- ~~**Open:** Search on Android always shows completed tasks as well.~~ Done with AP22
  (see Decisions after AP22).

## Decisions after AP16 (2026-11-23) – templates, apply to both apps

- **Save as template** in the project menu, also for archived projects (it does not change the
  project). The dialog shows the name (prefilled with the project name), „Enthält n
  Abschnitte · m Aufgaben“, and what is not carried over. The content is captured when the dialog
  opens. Size: warning from 80 %, above 32 KiB − 512 bytes it is not saved (as in the
  editor). Then the snackbar message „Vorlage gespeichert“ with Undo.
- **Create from template:** website via the button „Aus Vorlage“ on the Projects page, „Aus
  Vorlage …“ in the dialog „Neues Projekt“ and in the template menu; Android via the header of the
  section „Vorlagen“ in project management, „Aus Vorlage …“ in the dialog „Projekt hinzufügen“ and
  in the template menu. Choice of the template plus project name; the new project goes to the end
  of the list and opens. Undo removes everything in one step. Template from another version: „Diese
  Vorlage kann diese Version nicht lesen.“
- **Template management** below the projects (website: Projects page, Android:
  project management), sorted by name, each row „n Abschnitte · m Aufgaben“; menu „Projekt
  daraus anlegen“, Rename, Delete (without confirmation, with Undo). You do not edit the content
  of a template directly; instead you save the project as a template again.


## Requirements for AP17 (2026-11-23) – keyboard, website only

**Shortcuts**

| Key | Effect |
|---|---|
| `q` or `n` | New task – with the same defaults as „Aufgabe hinzufügen“ of the current view (project, label, filter, Today …); in archived projects without a project default |
| `/` | Jump to search and focus the search field |
| `Strg+K` (Mac `⌘K`) | Open/close the command palette |
| `?` | Shortcut overview |
| `g` then `h` / `e` / `d` / `p` / `s` / `f` / `l` / `o` | Today / Inbox / Upcoming / Planner / Search / Filters / Labels / Projects (second key within 1.5 s) |
| `j` / `k` | Focus the next / previous task row of the view (also across sections and board columns, in reading order) |
| `e` | Complete or reopen the focused task, with Undo; not in read-only views |
| `Enter` | Open the focused task (like a click) |

**When shortcuts do not apply**
- Focus in an input field, text area, select list, or `contenteditable`, also with an open menu.
- A dialog or the command palette is open (only their own keys apply there; `Esc` closes).
- With the `Strg`, `Alt`, or `Meta` key held down (except `Strg/⌘+K`), with `isComposing`, and
  with a key held down (`repeat`).
- `Strg/⌘+K` also works in text fields, but not in an open dialog; the
  browser behavior (Firefox: search bar) is suppressed.
- `event.key` is read, not `code`. That way `?` also matches on a German keyboard (`Umschalt+ß`).

**Turning off (WCAG 2.1.4):** Settings → „Tastatur“ → „Einzeltasten-Kürzel“ (default on). The
setting applies only to this browser (`localStorage`, not synced). Off means: all
shortcuts without `Strg`/`⌘` are off. `Strg/⌘+K` stays.

**Command palette:** dialog with a search field at the top, below it a result list (combobox with
listbox pattern).
- Without input:
  - **Actions:** New task, New project, New label, New filter, Settings,
    Show keyboard shortcuts
  - **Views:** Today, Inbox, Upcoming, Planner, Search, Projects, Labels, Filters
- With input, projects (not archived, not deleted), labels, and filters are added.
- Matches: substring, case-insensitive. Order: first matches at a word start, then the
  rest, each group in the order above. At most 50 entries.
- Operation: arrow up/down moves the selection, `Enter` executes, `Esc` closes. Afterwards
  focus returns to its previous place.
- No match: „Nichts gefunden“.
- Each row shows the shortcut, if there is one.

**Shortcut overview:** dialog „Tastenkürzel“ with the table above and the note about the
setting. Reachable via `?`, the command palette, and a link in the settings.

## Decisions after AP17 (2026-11-24) – supplement the requirements above

- **“Also with an open menu”:** No shortcut applies while focus is in an element with the role
  `menu`, `listbox`, `textbox`, or `combobox`. On checkboxes, radio buttons, and
  buttons, shortcuts apply.
- **Dialog open** means: there is a `[role=dialog][aria-modal=true]` or an `alertdialog`. This
  also applies to the task editor. In the open palette, `Strg/⌘+K` closes it again.
- **`q`/`n`** use the same defaults as the shell's floating „+“ (`prefillFor`). In the planner
  there are no defaults.
- **`j`/`k`** go over all rows with `data-task-id` in the main area (including subtasks and
  board cards) and stop at the ends. Without focus, `j` jumps to the first, `k` to the last
  row. If a row disappears after `e`, focus goes to the neighboring row.
- **`Enter`** is not intercepted: the focused title button opens the task. This also works
  with single-key shortcuts turned off.
- **Palette:** All matches are in one list. On the right, each row shows the kind (action,
  view, project, label, filter) and the shortcut. The arrows wrap around.
- **New dialogs (project, from template, label, filter)** are opened centrally by the shell, so
  that the palette can use them.

## Decisions after AP18 (2026-11-24) – „Teilen an“, Android only

- **Receiving:** only `ACTION_SEND` with `text/plain`; only `EXTRA_TEXT` and
  `EXTRA_SUBJECT` are read. Input is treated as untrusted:
  - Line breaks are normalized.
  - Removed: control characters (except line break and tab), bidi control characters
    (U+202A–202E, U+2066–2069), and lone surrogates.
  - Truncation is by code points.
- **Prefill:**
  - The title is the subject, otherwise the first non-empty line, always single-line.
  - Links (`http(s)`) and the remaining text go into the description, without duplicates.
  - If the title is truncated, the full line comes first in the description.
  - A subject alone is enough. If subject and text are empty: „Nichts zum Übernehmen“.
- **Flow:**
  - Its own quick entry in its own Android task. The target is the Inbox, without a deadline.
  - „Speichern“ shows „Aufgabe gespeichert“ and returns to the sharing app.
  - A second share while the draft has changed asks „Neuen geteilten Text übernehmen?“.
  - An open editor in the app itself stays untouched.
  - Editor drafts survive rotation and process restart (applies to all editors).

## Requirements for AP19 (2026-11-24) – Completed view, both apps

- **Content:** `completedView` (LOGIC §13). `weekStart` comes from the settings, `heute` and
  the zone as in the other views. The list updates on data changes, including
  after a sync.
- **Navigation:**
  - Website: sidebar „Erledigt“ after „Suche“ (see Decisions after AP19), command palette (views),
    and shortcut `g` then `c`. The shortcut overview is extended.
  - Android and narrow website: under „Mehr“.
- **Header:** title „Erledigt“ and the selector „Projekt“ with these entries:
  - „Alle Projekte“ (default)
  - „Eingang“
  - the projects in their order, archived ones at the end with „(archiviert)“; deleted ones are
    missing
  
  The choice applies only to the current session. It is not stored and not synced.
- **Groups:** headings „Heute“, „Gestern“, „Diese Woche“, and „Älter“. Empty groups are omitted.
- **Pages:**
  - Initially 50 entries are shown. Shortly before the end, the next 50 are added.
  - Website additionally: button „Mehr laden“ at the end, also for keyboard and screen reader.
  - The group headings also fit across page boundaries.
- **Row “Task”:**
  - Checked completion circle, then the title in the style of completed tasks.
  - Secondary info: project (or „Eingang“), for subtasks „in: <Titel der Elternaufgabe>“, and
    the completion time. For „Heute“ and „Gestern“ only the time, otherwise date and time as in
    “Date and time”.
- **Tapping the check** means reopening with `reopenTask`:
  - If the parent task is also completed, it is reopened too; otherwise the
    subtask would sit invisibly under a completed one.
  - Undo is one step for everything: bar „Wieder geöffnet · Rückgängig“.
  - The entry disappears from the list.
  - This also applies in archived projects, because other views remain editable (after AP14).
- **Row “History”** (recurring task):
  - Instead of the circle there is the recurrence icon, without a button and without restoring.
  - Title of the task.
  - Secondary info: „Fällig war <Datum>“ (if `deadlineDate` is set), then project and
    completion time.
  - Accessible name, e.g. „<Titel>, wiederkehrend, erledigt <Zeit>“.
- **Tapping the title** opens the task's editor, for both kinds.
- **Empty:**
  - „Noch nichts erledigt“
  - with a project selected: „In diesem Projekt ist nichts erledigt“
- **Keyboard (website):**
  - `j`/`k` go over all rows.
  - `e` reopens task rows and has no effect on history rows.
  - `Enter` opens the editor.

## Decisions after AP19 (2026-11-24) – supplement the requirements above

- **Reopening with the parent task** applies everywhere a task is reopened (check,
  `e`, search), not only in the Completed view. A completed, non-deleted parent task
  is reopened along with it, and Undo is one step.
- **Sidebar:** „Erledigt“ is among the views after „Suche“, not under „Filter“. There it
  looked like a saved filter.
- **Project selection:** If the selected project is deleted, the selection falls back to „Alle
  Projekte“.
- **Loading more:**
  - Website: `IntersectionObserver` with 600 px lead, plus the button „Mehr laden“ with the
    addition „x von y angezeigt“ for screen readers.
  - Android: load more when 10 entries are left.
- **History rows** carry `data-task-readonly` on the website. `e` has no effect there.
- **Unverified:**
  - real devices, TalkBack, and screen readers
  - narrow website in a real browser
  - loading more with many real entries (only jsdom or ViewModel)
  - the reverse sync direction Android → website

## Requirements for AP20 (2026-11-24) – Trash, both apps

- **Content:** `trashView` (LOGIC §14), newest first. Above it is the hint
  „Gelöschtes bleibt 30 Tage im Papierkorb.“ The list updates on data changes.
- **Navigation:**
  - Website: sidebar „Papierkorb“ after „Erledigt“ and in the command palette (views).
    There is no shortcut.
  - Android and narrow website: under „Mehr“.
- **Row:**
  - Icon for the kind: task (circle) or project (color dot).
  - Title or name, struck through.
  - Secondary info for a task: project or „Eingang“, for a subtask
    „in: <Elternaufgabe>“, and „mit n Unteraufgaben“ if the group contains any.
  - Secondary info for a project: „n Aufgaben“ (tasks of the group).
  - Plus „Gelöscht <Zeit>“: today and yesterday with the time, otherwise with the date.
  - The row opens no editor; deleted items are read-only.
- **„Wiederherstellen“:**
  - Button in the row, acts with `restoreCascade` as one step.
  - The bar „Wiederhergestellt · Rückgängig“ appears. Undo writes back the previous
    versions, i.e. deleted again with `deletedWith`.
  - If the parent task comes back too, the snackbar message is „Wiederhergestellt, mit
    „<Elternaufgabe>““.
- **„Endgültig löschen“:**
  - In the row menu or as a second button.
  - Before that, a dialog asks: „„<Titel>“ endgültig löschen? Das lässt sich nicht rückgängig
    machen.“ The buttons are „Endgültig löschen“ (danger) and „Abbrechen“ (default focus).
  - Afterwards all records from `deletionGroup` become tombstones. There is no Undo.
- **„Papierkorb leeren“:**
  - In the header, only when there are entries.
  - Confirmation: „Alle n Einträge endgültig löschen? Das lässt sich nicht rückgängig machen.“
  - Affected are all entries from `trashView`. Older deletions outside the 30 days are left
    for AP21.
- **Pages:** as in the Completed view, 50 entries each with loading more and, on the website,
  with „Mehr laden“.
- **Empty:** „Der Papierkorb ist leer“.
- **Deleting elsewhere:** The snackbar message after deleting stays as before. But deleted items
  can now still be restored for 30 days after the undo bar has expired.

## Decisions after AP20 (2026-11-24) – supplement the requirements above

- **Writing tombstones:** Both repository interfaces have `writeTombstones`.
  - All tombstones go in one write. The raw version is replaced, not merged via
    `mergeRecord`.
  - `updatedAt` is now, but at least the old value + 1 ms. The record is marked as
    unsent.
  - A non-deleted record is rejected.
- **„Endgültig löschen“:** website as a second button in the row, Android in the row menu (⋮).
  Afterwards comes „Endgültig gelöscht“ or „Papierkorb geleert“, without Undo.
- **Confirmation for exactly one entry:** „Den einen Eintrag endgültig löschen? …“.
- **Deleted project:** If a task is in a deleted project, its row shows
  „Eingang“. That is also where it ends up after restoring.
- **Focus in the dialog:**
  - Android: „Abbrechen“ gets focus only with keyboard operation. In touch mode,
    Compose assigns no focus.
  - Android list: Tab skips the rows, the arrow keys reach them.
- **Unverified:**
  - TalkBack
  - real devices
  - Firefox

## Requirements for AP21 (2026-11-24) – purge, both apps

- **Settings**, card „Aufräumen“, in the synced part:
  - Selector „Endgültig entfernen nach“ with 1, 3, 6 (default), 12, and 24 months.
  - Stores `purgeMonths`. Another valid value, e.g. from another device, appears
    as an additional entry „n Monate“.
  - Hint below it: „Erledigte Aufgaben, gelöschte Einträge und der Verlauf wiederkehrender
    Aufgaben werden nach dieser Frist endgültig vom Server entfernt. Der Server räumt einmal
    täglich auf. Neuere Änderungen bleiben erhalten.“
- **Diagnostics** (sync area of the settings): „Aufgeräumt bis: <Datum>“, as soon as a
  `purgedBefore` is remembered.
- **Completed view and Trash:** no change. What is removed simply disappears.
  The hint „Gelöschtes bleibt 30 Tage im Papierkorb.“ stays.
- **Resync after `purge`:** no snackbar message of its own. The views update as after
  any sync.

## Requirements for AP22 (2026-11-24) – polish, both apps

- **Search (Android like website):** switch „Erledigte einbeziehen“ below the search field,
  default off. Off: only open tasks. On: open ones first, then completed ones, as on the website.
  The state applies only to the current search and is not stored. This resolves the open point in
  “Decisions after AP15”.
- **Undo bar in the planner (phone):** As long as the bar is visible, all rows of the
  scheduling list stay reachable. The list gets as much extra space at the bottom as the bar is
  tall, or the bar sits above the tray. The bar covers no button. Applies accordingly
  to the website with a narrow window. This resolves the open point in “Decisions after AP9”.
- **Dark theme:** Review both apps in dark mode in all views: list, Today, Upcoming,
  Planner, board, filters, search, Completed, Trash, settings, editor, dialogs, command palette
  (website), notification (Android). Only colors from the table “Colors”. Hard-coded light
  colors, text below 4.5:1 (large text and controls below 3:1), and invisible focus rings
  are fixed. The table itself stays; if a value there does not fit, this is reported.
- **Version:** At the very bottom of the settings, not synced: „Version 0.1.0“. The number comes
  from exactly one source per app: website `web/package.json`, Android `versionName` in
  `android/app/build.gradle.kts`. AP23 then changes only this place to 1.0.0. On Android below
  it, in muted text, the `versionCode`: „Build 1“.

## Decisions after AP22 (2026-11-24) – supplement the requirements above

- **Search, the same in both apps** (`searchTasks`, 5 identical test cases each):
  - Without „Erledigte einbeziehen“ only visible tasks (open, parent task present and open).
  - With the switch, the remaining non-deleted matches follow, whose parent task (if
    any) is present and not deleted. Each part by the chosen sort.
  - The website previously mixed completed and open matches; it has been aligned.
- **Undo bar in the planner:** sits in the page flow below the grid. Narrow, it sits between
  grid and scheduling list; wide, below the grid next to the list. Website: `NoticeSlot` in
  `web/src/app/undo.tsx`; pages without a slot keep the floating bar. Android: its own
  `SnackbarHost` in the planner column. If you change the page while it is showing, its timer
  restarts.
- **Dark theme:**
  - Website: field borders via the token `--field-border`, dark = “Muted text” (#A8A29E, 6.5:1),
    light still the divider. Checkboxes and radio buttons in the accent color
    (`accent-color`).
  - Time in the planner block in both apps in text color instead of muted (previously below 4.5:1
    at P2).
  - Android dark uses only colors from the table: container = accent with “Text on accent”,
    border = muted. FAB and navigation indicator thus in the accent, as on the website.
    Notification accent dark #2DD4BF. System bar background = Background from the table.
  - The Android undo bar stays Material default (in dark as a light surface).
- **Version:** website `__APP_VERSION__` via Vite `define` from `web/package.json` (form 1.2.3 is
  checked at build time). Android `BuildConfig.VERSION_NAME`/`VERSION_CODE` (`buildConfig = true`).
- **Open (light theme, reported by AP22) – fixed with AP22b**, see Decisions after AP22b:
  - Field borders use the divider, only 1.26:1 (controls need 3:1).
  - Orange (P2, `orange`) as an icon color 2.73:1.
  - Priority text in the board chip below 4.5:1 (P1 3.87, P2 2.40, P3 3.93, P4 2.83).
  - Android light still uses colors outside the table (#CCFBF1, #F0EFEE, border #8A8580).
  - Scrim behind dialogs is missing from the table; barely visible in dark.

## Requirements for AP22b (2026-11-24) – contrast in the light theme, both apps

The table “Colors” has been changed for this: new roles **Field border** and **Scrim**, orange (P2
and `orange`) light now `#C76A0A` (3.66:1 on background). Recomputed per WCAG 2.1.

- **Field border** `#8A8580` in both modes for borders of input fields, select fields,
  checkboxes, and radio buttons (light ≥ 3.5:1, dark ≥ 3.9:1 on all surfaces). Replaces on
  the website the token `--field-border` from AP22 (dark previously “Muted text”). Dividers
  between rows remain “Divider”.
- **Priority and project colors are never text colors.** Text in chips, tags, and badges
  (e.g. priority chip in the board) is in “Text” or “Muted text”; the color appears as
  border, dot, flag, or fill of the completion circle. The accent color remains the exception.
- **Scrim** behind dialogs, menus as sheets, and the command palette: light black at 40 %,
  dark black at 60 %.
- **Android light**, like dark, uses only table colors: container = accent with “Text on accent”,
  `surfaceVariant`/`surfaceContainer*` = Surface or Raised surface, `outline` = Field border,
  `outlineVariant` = Divider.
- Then check all views in both modes for contrast as in the requirements for AP22.

## Decisions after AP22b (2026-11-24) – supplement the requirements above

- **Color table is tested:** `web/src/app/theme.test.ts` reads the table “Colors” from this file
  and compares it with `theme.css`; `ThemeColorsTest.kt` checks the Android roles and that the
  Material schemes contain only table colors. Whoever changes the table changes both apps too.
- **Checkboxes and radio buttons on the website** are custom-drawn (`appearance: none`
  in `theme.css`): border Field border, selected accent with “Text on accent”. In Windows contrast
  mode (`forced-colors`) the system rendering remains. Only viewed in Chromium → Firefox in the
  real-world test.
- **Android:** Checkbox and RadioButton via `ui/theme/FieldColors.kt` with Field border. Label
  names in task row and board muted, only the icon in color. Scrim via
  `android:backgroundDimAmount`; `AppActivity` sets the overlay according to the app theme, not
  only according to the system.
- **Known, not a defect:**
  - In light, “Surface” and “Raised surface” are the same (#FFFFFF). The Android banner „Projekt
    archiviert“ barely stands out in light; text and button remain readable.
  - Choice chips (filter editor, weekdays, priority in the editor) have the border
    “Divider” when unselected; the state is recognizable by fill, check mark, or text.
  - P4 and `yellow` are just above 3:1 in light – use only as an icon color.
  - “Muted text” on the tinted planner surface would be below 4.5:1; therefore “Text” is used
    there.
- **Flaky test:** `Shortcuts.test.tsx` „arbeiten im Board über die Spalten hinweg“ fails
  about every fifth run, already before AP22b too. Not fixed yet.

## Requirements for AP24 (2026-11-24) – rework after the real-world test, both apps

- **Sync icon (W1, same in both apps):** `SyncIndicator` (website `web/src/app/Shell.tsx`,
  Android `ui/AppRoot.kt`) is a button instead of a link.
  - Paired (synced or error): click or tap starts a sync immediately via the same
    path as the automatic sync (never two at once; if one is already running, nothing else
    happens). The icon spins as before while it runs.
  - Not paired: leads to the settings, as before.
  - Accessible name: „Jetzt abgleichen. Status: <Status>“ or „Nicht gekoppelt. Einstellungen
    öffnen“; plus a tooltip (website `title`) „Jetzt abgleichen“.
  - The way into the settings remains via the entry „Einstellungen“.
- **Tab switching (W2, Android only):** switching between the bottom tabs (Today, Inbox, Planner,
  More) without a transition animation. Other transitions (into subpages and back) at most a
  150 ms crossfade. The system setting „Animationen entfernen“ still applies.
- **App icon (W4, Android only):** adaptive icon based on `web/public/icon.svg`:
  - Background teal `#0F766E`, foreground the white check mark as a vector, entirely within the
    safe zone (middle 66 dp of 108 dp).
  - Monochrome version (`<monochrome>`, Android 13 „Designsymbole“) = check mark.
  - `android:icon` and `android:roundIcon` in the manifest; minSdk 26, therefore no PNG versions.
  - The notification icon stays.
- **Version 1.0.1:** website `web/package.json` (and lock file), Android `versionName` 1.0.1,
  `versionCode` 10001 (formula in OPERATIONS.md).

## Decisions after AP24 (2026-11-25) – supplement the requirements above

- **Sync icon:** If a sync is already running, a click does nothing (check in the UI, because
  `requestSync` would otherwise queue exactly one more sync). Android reads the state only on tap,
  so that a double tap does not trigger a second sync. Website: `title` „Jetzt abgleichen“ only
  when paired. Android: hint „Jetzt abgleichen“ on long press, only when paired. The Android icon
  does not spin (it never did).
- **Android transitions:** target is a main tab or a restored subpage → no
  transition; opening a subpage and going back to it → 150 ms crossfade (`NAV_FADE_MS`); back
  to a main tab without a transition. Logic in `navTransition()` (tested).
- **App icon:** check mark converted from the website's 512 grid by a factor of 9/64; a test
  checks the 66 dp zone. Folder `mipmap-anydpi`.
- **Observation (open):** In the emulator with a debug build, switching to Today/Inbox takes a
  single frame of about 350–400 ms (list build), Planner/More 65–81 ms. Unverified on the Pixel 8
  with the release build; if the app still feels sluggish there, a separate work package for list
  performance.

## Requirements for AP25 (2026-11-25) – Start date (W5), both apps

Rules: DATA-MODEL `task.startDate`, LOGIC §16. Decided by the user: before the start date, the
task is missing from Today, Inbox, Upcoming, filters, labels and the planner's scheduling tray; in
the project (list and board) and in search it appears faded with „ab <Tag>“.

- **Editor:** new field **„Sichtbar ab“** directly below the deadline, with the same date picker
  (quick picks Today, Tomorrow, Next week, Pick date) and „Entfernen“. Only for tasks without a
  parent task; a subtask follows its parent task. Empty = visible immediately.
- **Check on save:** If „Sichtbar ab“ is after the deadline, the field shows „Liegt nach der
  Deadline“ in the error color, and saving is blocked. If the deadline is removed, the start date
  stays.
- **Recurrence:** Hint below the field for recurring tasks: „Rückt bei jeder Wiederholung
  mit“. `completeTask` does the shift.
- **Display before the start date** (project list, board, search, detail): row with the same fading
  as completed tasks, but without strikethrough, and a hint „ab Mo., 30.11.“ (date format like the
  deadline in the row, clock icon not needed). Checking off stays possible. Screen reader:
  „Sichtbar ab Montag, 30. November“.
- **Planner's scheduling tray** (`PlannerTray` or its Android counterpart): only tasks started as of
  today. Existing time blocks stay visible in the grid.
- **Counters** (sidebar, badges, tabs) count like the corresponding view.
- **Day change:** The views compute with the current `heute`; anyone who has the app open over
  midnight sees newly started tasks at the latest on the next redraw of the view (like overdue items).
- **Data:** Exception to LOGIC §7: AP25 adds `startDate` in `web/src/core/model.ts`
  (`string | null`) and `android/core/…/model/Records.kt` (`LocalDate?`) next to `deadlineTime`.
  Both apps store records as JSON (Android `RecordEntity.json`), so no database
  migration: stored tasks without the field count as `null` when read (`parseRecord`).
  Sync and server stay unchanged (the server only checks the envelope).
- **Version 1.1.0:** website `web/package.json` (and lock file), Android `versionName` 1.1.0,
  `versionCode` 10100.
- **Older app versions** keep the field as an unknown field and show the task immediately. So
  update both devices and the website together.

## Decisions after AP25 (2026-11-25) – supplement the requirements above

- **Saving:** Both apps always write `startDate`, also as `null`. If the start date is after the
  deadline, the error appears at the field immediately, and save/create is blocked.
- **Hint in the row:** Date format like the deadline in the row („ab Montag“, „ab Morgen“,
  „ab Do., 3. Dez.“); the example „ab Mo., 30.11.“ in the requirements does not apply. For a subtask,
  the later start date of task and parent task counts. Website faded with `opacity-60`, Android with
  a muted title.
- **Android editor:** „Sichtbar ab“ is a chip (eye icon) directly after the deadline chip.
  Subtasks have no field; an existing value is kept on save.
- **Counters:** Inbox, Today and labels count only started tasks; project counters count all
  open ones, because the project shows them faded.
- **Planner tray:** The search in the tray also omits tasks that have not started.

## Requirements for AP26 (2026-11-25) – Tablet layout and quick add (W6), Android only

Confirmed by the user (PLAN.md, W6), model: Todoist on the Tab S8 and on the Pixel 8. The website
stays unchanged. Replaces, for Android, the paragraph “Android tablet” under “Layout”.

**Layout by window width** (`screenWidthDp`, breakpoints as before in `AppRoot.kt`):

| Width | Navigation | Editor |
|---|---|---|
| below 600 dp (phone) | bottom bar as before | full page |
| 600–839 dp (Tab S8 portrait) | navigation bar at the edge (rail) as before | full page |
| from 840 dp (Tab S8 landscape) | **fixed sidebar** on the left | side panel on the right as before |

- **Sidebar** (from 840 dp), width 280 dp, background like the website's sidebar in the
  respective theme. Content and order like the website (“Layout” and decisions
  after AP19/AP20): app name at the top; Inbox, Today, Upcoming, Planner, Search, Completed, Trash;
  then sections **Filters**, **Projects**, **Labels**, each with a heading and „+“ (creates like the
  previous paths under „Mehr“); at the bottom, separated, Settings and the sync icon (behavior
  per AP24). Counters at Inbox and Today like on the website (count like the view, so without
  tasks that have not started). Projects and labels with a color dot; archived projects are missing.
  The selected entry is highlighted (Accent color for icon and text, surface like on the
  website). The bar scrolls on its own if it does not fit. „Mehr“ does not exist in this layout;
  every page is directly reachable.
- Switching between sidebar entries without a transition (like tabs per AP24). When rotating the
  tablet, the open page and an open editor are kept.
- Screen reader: sidebar as navigation, entries with counter „Heute, 4 Aufgaben“.

**Quick add as a bar** (all widths):

- Every „+“ that so far opens the editor for a new task (floating button in lists,
  project, board) opens quick add instead. Prefill from the view as before (in the
  project this project and, if applicable, section; in Today deadline today). The planner and
  „Teilen an“ stay unchanged.
- **Shape:** bar with top corners rounded (16 dp), directly above the keyboard (`imePadding`),
  background like dialogs. Phone and rail: full width. With sidebar: only over the content area,
  not over the sidebar. Behind it the scrim from the color table; tapping it or Back
  closes (an already typed title is then lost, as in Todoist; no confirmation).
- **Animation** (user's wish, 2026-11-25, like Todoist): The bar grows out of the „+“.
  The „+“ morphs into the bar (container transform: shape, size and position flow smoothly from the
  round button into the bar, the content fades in), the scrim fades in at the same time.
  Closing runs in reverse back into the „+“. Duration 200 ms, easing „emphasized“ from Material 3.
  Exception to the 150 ms limit from AP24, only for this bar. The keyboard opens in parallel without
  the bar jumping. With „Animationen entfernen“ it appears immediately. After sending, the bar
  stays in place (no animation). If the bar is opened without a visible „+“, it only fades in.
- **Content:** title field at the top with focus and keyboard open immediately, hint text „Aufgabe“.
  Below it a horizontally scrollable row of chips: **„+“** (more fields), **Project**, **Date**,
  **Priority**, **Reminder**. On the right the **send button**: round button in the Accent color with
  an arrow, disabled (faded) as long as the title is empty. No voice button and no attachment button.
- **Chips:** show the selected value („Eingang“, „Heute“, „P1“ …) or their name, when selected in
  the Accent color. Project: picker like in the editor (Inbox, projects, sections). Date: quick picks
  like in the editor (Today, Tomorrow, Next week, Pick date, Remove), sets the deadline. Priority:
  P1–P4. Reminder: picker like in the editor; without a date only the absolute reminder is possible.
  The pickers open as a menu or dialog above the bar; the keyboard may close for this and comes back
  afterwards.
- **„+“** opens the full editor for a new, not yet saved task with the title and the
  selected values; the bar closes.
- **Send** (button or Enter key): creates the task (same path as the editor, so sync and
  notifications as before). The bar stays open, the title field clears, the chips go back to
  the view's prefill, so several tasks can be added in a row. Short announcement for the
  screen reader „Aufgabe hinzugefügt“.
- The title is not parsed (no natural language input, rejected by the user).
- Screen reader: bar as dialog „Neue Aufgabe“; chips with name and value („Datum: Heute“);
  send button „Aufgabe hinzufügen“.

**Other:**
- Version Android **1.2.0**, `versionCode` 10200. The website keeps its version.
- Tests: layout per width (pure logic like `navTransition`), sidebar content, prefill and
  reset of quick add, send disabled with an empty title, „+“ passes the values to the editor.

## Decisions after AP26 (2026-11-25) – supplement the requirements above

- **Creating:** Editor and quick add use the same path (`buildTaskRecords` in
  `ui/editor/TaskDraftLogic.kt`); „+“ passes title and values via `EditorRoute.quickDraft`.
- **Other „+“:** „Neue Aufgabe“ in the section menu and the „+“ of a board column also open
  quick add (with the section prefilled), without container transform. „Unteraufgabe hinzufügen“
  stays in the editor.
- **With sidebar:** no back arrows in the headers, no sync icon at the top in Today/Inbox
  (it is at the bottom of the sidebar). The headings Filters, Projects, Labels open the
  management pages. Editor panel 45 % of the space next to the sidebar, 320–560 dp.
- **Quick add:** exactly one reminder; if the date is removed, a relative reminder is
  dropped. The chip „Eingang“ is not in the Accent color (no selected value). With the keyboard open,
  the sidebar scrolls in the remaining space.

## Requirements for AP27 (2026-11-25) – Folders, planner tray, splitting, copy, board, keyboard, description, indenting, Completed/Trash (W7–W14), both apps

Decided by the user (PLAN.md, W7–W11). No change to the data model and sync; the only addition to
LOGIC is `duplicateTask` (§17, test cases `spec/vectors/duplicateTask.json`).

**Inbox as a folder (“display only”):**
- Navigation (website sidebar, Android sidebar from 840 dp, folder list): The Inbox is no longer at
  the top with the views, but the **first entry in the „Projekte“ section**, with the
  Inbox icon instead of a color dot and the counter as before. It cannot be renamed, deleted,
  archived, recolored or moved; its menu is missing or contains only what makes sense for it.
- The Inbox page takes over the header and look of the project page (title with icon, sort picker as
  in the project, „Aufgabe hinzufügen“), without sections, without the board toggle and without the
  project menu.
- „Projekt“ pickers (editor, quick add, move, filter) show the Inbox as before
  as the first entry; the label stays „Eingang“.
- Top-level views afterwards: **Today, Upcoming, Planner, Search** (website and Android sidebar).

**Android phone and rail:** bottom bar or rail **Today · Projects · Planner · More**. „Projekte“
opens the folder list (Inbox first, then the projects in their order, archived ones collapsed as
before). „Mehr“ contains Upcoming, labels, filters, Search and, separated in the lower part,
Completed, Trash, Settings. Projects are no longer under „Mehr“. Share-to and
notifications that so far open the Inbox keep opening it (under the „Projekte“ tab).

**Planner tray („Einplanen“):**
- Candidates without search text (user: “always shown, not only in the week of the deadline”): all
  visible open tasks **and subtasks** started as of the day `heute` from all folders
  (Inbox and non-archived projects), with or without a deadline, no matter when due. Excluded:
  - tasks **with** `durationMin` whose non-deleted blocks (all, including past ones) together are
    at least `durationMin` long (see “Splitting” below);
  - tasks **without** `durationMin` that already have a block in the displayed range (as before).
  Search stays as before.
- Subtasks are directly below their parent task, indented; if the parent task is missing from the
  list, the subtask appears with the parent task's title as a prefix („Umzug › Kartons“) at its
  sort position. This way individual subtasks can be scheduled on different days.
- One list, one below the other, without group headings by origin. **Sort order selectable** via a
  small picker in the tray header: **„Deadline“** (default): overdue first, then by
  `deadlineDate`, tasks without a deadline at the end; on a tie `priority`, folder (Inbox, then
  project order), `sortOrder`, `id`. **„Priorität“**: `priority`, then like „Deadline“. The device
  remembers the choice (like the other sort pickers).
- Each row shows the deadline as before (overdue in red) and additionally the folder (color dot and
  name, for the Inbox „Eingang“). The counter „Einplanen (n)“ counts the whole list.
- The logic stays a pure function per app (`planningCandidates` or its Android counterpart) with tests
  for both sort orders, excluded archived projects, tasks that have not started and tasks that are
  already scheduled.

**Splitting in the planner (W10, user: “remaining time stays in the tray”):**
- **Remaining time** of a task with `durationMin` = `durationMin` minus the sum of the lengths of its
  non-deleted blocks (all, including past ones), not below 0. As long as it is greater than 0, the
  task stays in the tray, with „noch 3 h“ or „noch 1 h 30 min“ in the row (instead of the duration).
- A new block from the tray gets the **remaining time** as its length (instead of `durationMin`), at
  most as before. The length can be dragged on the block as before; whatever is missing is back in
  the tray.
- New on the block: **„Aufteilen …“** (block menu, website and Android; keyboard/TalkBack without
  dragging): dialog with the length of the first part (15 min steps, 15 min to block length − 15 min,
  default half, rounded to 15 min). The block is shortened to this length; the rest goes into the tray
  (for tasks with `durationMin` via the remaining time). If the task has no `durationMin`,
  „Aufteilen“ sets `durationMin` to the previous block length so that the rest appears as remaining
  time. With Undo.
- The remaining time is pure display and planner logic per app (tests in both apps), not a LOGIC
  function.

**Copy of a task (W9, user: “open the editor of the copy”):**
- New menu item **„Duplizieren“** in the menu of every task (lists, board, search, editor menu),
  website also shortcut `c` (focused task, like `e`; not `Strg+D`, which creates a bookmark in
  Firefox), and add it to the shortcut overview.
- Creates the copy per LOGIC §17 (`duplicateTask`, shared test cases) in one write
  and immediately opens the editor of the copy; the title is selected so it can be overwritten.
- Undo (snackbar as when deleting) deletes the copy again, together with the copied subtasks and
  reminders.

**Checking off subtasks in the board (W11, bug):**
- Board cards so far only show „2/5“. New: tapping/clicking this counter expands the
  subtasks below the card (indented, with a completion circle like in the list, tapping the title
  opens the editor); tapping again collapses. Checking off works like in the list (with Undo).
  Completed subtasks stay visible with strikethrough as long as the card is expanded.
- A card stays expanded until it is collapsed or the page is left. Screen reader: counter as
  button „Unteraufgaben anzeigen, 2 von 5 erledigt“.

**Saving via keyboard in the editor (W12, bug):**
- Website: `Strg+Enter` (Mac `⌘+Enter`) saves or creates, no matter which field has focus,
  also in the description and in the subtask field (subtask text typed there is
  taken over first). If saving is blocked (error, start date after the deadline), nothing happens
  except the error display. `Enter` in the description stays a line break. Add to the shortcut
  overview and as a hint (`title`) on the save button.
- Applies the same way in the dialog „Neue Aufgabe“ and in other dialogs with a multi-line field
  (e.g. project with description, if present).
- Android with a hardware keyboard (tablet): `Strg+Enter` in the editor saves as well.

**Description in the task row (W13, model: Todoist):**
- If a task has a description, an excerpt appears small and muted (color `muted`, one step
  smaller than the title) directly below the title and above the secondary line.
- Excerpt: at most the first 200 characters. Ordinary text: line breaks and multiple
  spaces become one space. **Lists keep their lines** (user): A line
  that starts (after whitespace) with `- `, `* `, `• ` or a number with a period (`1. `) appears in
  the excerpt on its own line, as typed; text before it forms a line of its own. Empty lines are
  dropped.
- Height: lists and search show **up to three lines**, board cards **up to four**; each line is
  truncated separately with „…“. If there are more lines, the last shown line ends with „…“. Without
  a list, the excerpt is one line in lists and up to two in the board (website `truncate`/`line-clamp`,
  Android `maxLines` + `Ellipsis`). Splitting into lines is a pure function per app with tests.
- Applies to all task lists (Today, Inbox, Upcoming, project, labels, filters, search, Completed)
  and the board, also for subtasks. Not in the planner tray and not in planner blocks.
- Completed tasks and tasks that have not started: excerpt in the same fading as the row, not
  struck through. The screen reader reads the excerpt after the title.

**Making a subtask by dragging (W14, model: Todoist):**
- Applies when reordering by dragging in lists with a custom order (project list, Inbox; sort order
  „Eigene Reihenfolge“), website and Android. Not in the board and not in Today/filters.
- While dragging, the insertion line shows the level: dragged **to the right** (at least one indent,
  about 32 px or 32 dp, beyond the start position), the line indents, and the task becomes a
  **subtask** of the task directly above it (or of that task's parent task if a subtask is
  above), at the position of the line. Dragged **to the left**, a subtask becomes a parent task again
  at the position of the line. The line visibly jumps between the two levels.
- Only one level (DATA-MODEL): A task that itself has subtasks cannot be indented
  (the line stays at the top level). Above a parent task at the very top there is no indenting.
- When indenting, the task takes over `projectId` and `sectionId` of the new parent task;
  `sortOrder` per §6 between the new neighbors. All other fields (deadline,
  recurrence, reminders, blocks, start date) stay. When outdenting, project and section of the
  previous parent task stay. With Undo.
- **Without dragging** (accessibility): task menu „Unteraufgabe von …“ (picker of a parent task
  of the same project or of the Inbox, excluding those blocked by having their own subtasks as
  above) and for subtasks „Zur Hauptaufgabe machen“. Website additionally shortcuts `Tab`/`Umschalt+Tab`
  on the focused row in lists with a custom order, if that is compatible with focus management;
  otherwise leave it out and report it.
- Logic (target level from pointer position, allowed parent task, new fields) as a pure function per
  app with tests.

**Completed and Trash (W8):**
- Website and Android sidebar (from 840 dp): the entries „Erledigt“ and „Papierkorb“ are dropped.
- **Settings** get a section „Erledigt und Papierkorb“ at the top with two rows that open the
  pages (website and Android, all widths). Back from these pages leads to Settings or to where
  one came from.
- Website: command palette (views) and shortcuts stay. Android phone: additionally under „Mehr“ (see
  above).
- Hints in the app that refer to „Erledigt“ or „Papierkorb“ in the sidebar (texts,
  Undo snackbars, empty states) are adapted to the new location.

**Version:** website **1.2.0**, Android **1.3.0**, `versionCode` 10300.

## Decisions after AP27 (2026-11-25) – supplement the requirements above

- **Narrow website:** The website's bottom bar stays „Heute · Eingang · Planer · Mehr“; the
  website's „Mehr“ keeps Completed and Trash. The sidebar highlights „Einstellungen“ also on the
  Completed and Trash pages.
- **Android:** The sync hint sits in the „Projekte“ folder list, no longer in the Inbox.
- **Tray:** Sort choice website `localStorage` `sort.planTray`, Android `DevicePrefs.traySort`.
  The website's tray is `w-80` wide.
- **Duplicate in the editor** first saves the draft, then copies.
- **Splitting:** Menu item only from a block length of 30 min. Website picker, Android „Kürzer“/„Länger“.
  If the task already has `durationMin`, it stays; a rest appears only as long as the blocks together
  are shorter.
- **Indenting:** The indented task goes to the end of the new parent task's subtasks (not
  to the position of the line); outdenting puts it directly after the former parent task. Display
  while dragging: offset ±40 px/dp with an accent border. Menu only in lists with a custom order.
  `Tab`/`Umschalt+Tab` is dropped (focus management).

## Requirements for AP28 (2026-11-25) – Planner tray by folders and sections (W15), both apps

Decided by the user: The tray („Einplanen“) shows its tasks in **collapsible groups**
by folder and within that by section (subfolder). Replaces the “one list, one below the other” from
the requirements for AP27; candidates, remaining time, sort choice and subtask rules from AP27 stay.

- **Groups:** Inbox first, then the non-archived projects in their order. Within
  a project, first the tasks without a section (without their own heading, directly below the
  project), then one indented subgroup per section in section order. Groups and
  subgroups without candidates are missing.
- **Header row** per group: arrow (expanded/collapsed), color dot or Inbox icon for the folder, name,
  number of entries in parentheses or muted on the right. Clicking/tapping the whole header row
  toggles. Screen reader: button „Arbeit, 12 Aufgaben, ausgeklappt“ (`aria-expanded`).
- **Expanded/collapsed:** Default expanded. The state is remembered per device (website
  `localStorage`, Android `DevicePrefs`), key = project or section id (Inbox: `inbox`). A collapsed
  folder also hides its sections.
- **Within a group** the selected sort order (deadline/priority) applies as in AP27, without the
  folder criterion. Subtasks are indented below their parent task; if the parent
  task is missing from the tray, the subtask appears with the prefix „Eltern › Kind“ in the group of
  its parent task.
- **Rows:** The folder information in the row (AP27) is dropped because the group shows it.
  Deadline, „noch …“, priority stay.
- **Search** in the tray: a flat list without groups as before.
- „Einplanen (n)“ still counts all entries, also in collapsed groups.
- Dragging into the grid and „Einplanen …“ as before, from any group.
- Grouping as a pure function per app with tests (order of the groups, empty groups are missing,
  subtask assignment, sorting within the group, archived projects are missing).
- **Version:** website 1.3.0, Android 1.4.0 (`versionCode` 10400).

## Decisions after AP28 (2026-11-25) – supplement the requirements above

- The search in the tray still shows the folder in the row (there is no group there).
- The count at the folder counts all entries including its sections. Section header rows have neither
  a color dot nor an icon and are indented.
- Subtasks are in the group of their parent task; deleted or foreign sections count as
  “without section”.
- What is remembered are the collapsed keys: website `localStorage`
  `todo-planer.pref.planner.trayCollapsed` (JSON list), Android `DevicePrefs`
  `planner_tray_collapsed` (string set). Keys of deleted projects/sections are dropped on the next
  toggle.

## Requirements for AP29 (W16, W17, W19) – 2026-11-27

Contract: LOGIC §18–20, DATA-MODEL `settings`, schema and test cases. Both apps.

**Duration (W16):**
- **Editor:** The field „Dauer“ becomes a text field (Android: text keyboard, not digits only). It
  reads with `parseDuration`. A stored value appears with `formatDuration` („1 h 30 min“). The chips
  stay (15 min, 30 min, 1 h, 1 h 30 min), as does „Keine“. With an empty field and an existing sum of
  the subtasks, the placeholder is „Summe: 2 h 30 min“ and below it, muted, „aus den
  Unteraufgaben, eigener Wert ersetzt die Summe“. Otherwise the placeholder is „z. B. 90, 1,5 h, 1:30“.
- **Errors** on save like for the other fields: „Dauer nicht erkannt, z. B. 90, 1,5 h oder 1:30“
  or, for a value outside the range, „Dauer zwischen 5 min und 24 h“. The check does not have to run
  live while typing.
- **Display:** Wherever the duration appeared so far (rows, board, planner), the effective duration
  (`effectiveDuration`) applies. It looks like a task's own duration, without a special marker. All
  duration texts come from `formatDuration`; the apps' own formatters are dropped.
- **Planner:** The remaining time is `remainingDuration` and replaces the remaining-time rule from the
  requirements for AP27. In the tray, a task with an effective duration and remaining time 0 is
  excluded. A task without an effective duration is excluded if it has a block in the displayed
  range (as before). A new block gets the remaining time as its length, otherwise `defaultBlockMin`.
  „Aufteilen“ sets `durationMin` only if the task has no effective duration. That a parent task and
  its subtasks are in the tray at the same time is intended (W10).
- `dayLoad` stays (counts blocks).

**Default reminder (W17, user: “only from now on”):**
- **Settings**, section with the reference time `defaultReminderTime`, two pickers:
  - „Standard-Erinnerung ohne Uhrzeit“: Off, On the day of the deadline (0), 1 day before (default),
    2 days before, 1 week before.
  - „Standard-Erinnerung mit Uhrzeit“: Off, At the deadline (0), 15 min, 30 min, 1 h before (default),
    2 h, 1 day before.
  - A value that is not in the list (from another device) is shown additionally.
  - Off = −1.
- **When:** A task (also a subtask) gets a reminder `beforeDeadline` with `offsetMin` =
  `defaultReminderOffset(…)` on save if all three conditions hold:
  1. It has a deadline after saving.
  2. Before, it had none, or it is new.
  3. It has no non-deleted reminder.

  This applies to every path that sets a deadline: editor, quick add, Share to, date
  quick pick in menus, planner and board.
- **No backfill:** Existing tasks without a reminder do not get one. Not affected are
  changing an existing deadline, copy, template, completing with recurrence, and sync.
- **Editor:** The default reminder appears immediately in the list of reminders when the deadline is
  set, as a normal entry, and can be changed or removed. If the user removes it,
  it does not come back during this edit. As long as it is unchanged:
  - Adding or removing the time of day switches its offset to the other value or removes
    it if the other value is „aus“.
  - Removing the deadline removes it too.
- **Quick add:** If a date is chosen and no reminder is chosen yet, the chip
  „Erinnerung“ shows the default reminder as the selected value. The user can change or
  remove it there; otherwise the same rules as in the editor apply.
- Permission for notifications is requested as before when the first reminder is created,
  even if it is the default reminder.
- The “when” rule is a pure function per app with tests: new with a deadline, deadline set
  later, deadline changed, a reminder already exists, setting off, with and without a time of day.

**Counters at projects (W19):**
- The website sidebar, the tablet sidebar and the folder list in the „Projekte“ tab on the phone show
  for the Inbox and every project, muted on the right, the number from `folderCounts`. The Inbox uses
  the same function. 0 is not shown.
- Screen reader: „Uni, 4 offene Aufgaben“.
- The counters of the planner tray (AP28, entries of the tray) stay as they are.

**3-day view in the planner (W22, user):** Forward and back (arrows, shortcuts, swiping) move
the range by **one day**, not by three. „Heute“ sets today as the first day as before. Day and
week views stay unchanged (1 or 7 days). Tests for the step per view in both apps.

**Version:** website 1.4.0, Android 1.5.0 (`versionCode` 10500).

## Decisions after AP29 (2026-11-27) – supplement the requirements above

- **Counters:** The project counter in the folder list and in project management (Android) also uses
  `folderCounts`, so it counts only started parent tasks. This replaces the earlier count “all
  open tasks” at the project.
- **Paths of the “when” rule:** Website only the editor (also with prefill from „Heute“ and
  „Demnächst“), because other paths there do not set a deadline. Android: editor, quick add (also from
  „Teilen an“) and date quick pick in the list menu. In the list menu, the action writes the reminder
  in the same write.
- On Android, the state of the default reminder in the editor (suggested or removed) also
  survives a process restart.
- **Notification permission:** is requested as soon as a default reminder is suggested;
  on the website additionally on save.
- **New block from the tray with remaining time 0** (only reachable via search): length = effective
  duration, otherwise `defaultBlockMin`.
- **Android duration dialog:** The field is focused on opening so that the placeholder
  „Summe: …“ is visible.
- **Open for AP30:** Android shows reminders in the format „48 h vor der Deadline“. From whole
  days on, it should say „2 Tage vorher“ there, as in the settings and on the website.
- Unverified: real devices, release build, system permission dialog, effects of the time of day in the
  Android UI (unit tests only), triggering of notifications.

## Requirements for AP30 (W18, W20, W21, W23) – 2026-11-28

No contract change (LOGIC, schema and test cases stay). Background and user decisions:
PLAN.md „Weitere Wünsche (2026-11-26)“.

**Sounds per priority (W18, Android only):**
- **Four channels** in a channel group „Erinnerungen“:

  | id | Name | Initial value |
  |---|---|---|
  | `reminders_p1` | „Priorität 1“ | `IMPORTANCE_HIGH`: sound and pop-up |
  | `reminders_p2` | „Priorität 2“ | `IMPORTANCE_HIGH` |
  | `reminders_p3` | „Priorität 3“ | `IMPORTANCE_LOW`: silent, only in the shade |
  | `reminders_p4` | „Priorität 4“ | `IMPORTANCE_LOW` |

  After that the user decides in the Android settings; the app never overwrites the user's choice.
  The old channel `reminders` is deleted on startup.
- The notification takes the channel for the task's priority at display time. If the priority is
  unknown or invalid, P4 applies.
- **Settings**, section „Benachrichtigungen“:
  - Four rows „Priorität 1“ … „Priorität 4“ with the current state of the channel: „Ton“, „Stumm“
    or „Aus“.
  - Tapping opens the system page of this channel (`ACTION_CHANNEL_NOTIFICATION_SETTINGS`).
- **Permission hint:** as before when the app permission is missing; additionally when all four
  channels are off. A single channel turned off is the user's decision and shows
  only „Aus“ in its row.
- **Reminder text:** Android describes offsets like the website and the settings,
  e.g. „2 Tage vorher“ instead of „48 h vor der Deadline“. The wording follows the website function.
  This applies wherever Android describes a reminder: editor, quick add chip, detail.
- **Tests:** channel choice per priority as a pure function, state text per importance,
  reminder texts (min, h, days, week).

**Creating in the planner (W20, website only):**
- **Dragging:** Press the mouse or pen on a free area of a day column and drag from 4 px on. This
  shows a preview:
  - Rectangle with a dashed border in the Accent color and the text „09:00–10:30“.
  - Grid 15 min, at least 15 min.
  - Can also be dragged upward, only within this day.
  - At the edge, the grid scrolls along.
  - Free area means: not on a block and not on its handle.
- **Single click** (below 4 px): start at the clicked time, rounded down to 15 min, length
  `defaultBlockMin`, capped at the end of the day.
- **Releasing** opens the editor „Neue Aufgabe“:
  - Project Inbox, duration empty. The block does not set the duration, as with „Einplanen …“.
  - At the top a row „Zeitblock: Fr., 28. Nov., 09:00–10:30“ with „×“ to remove it.
  - The preview stays in the grid until the editor closes.
- **Saving** creates task and block in one write; the snackbar message reads „Eingeplant“
  with Undo.
- **Cancel:** „Abbrechen“, `Esc` in the editor or `Esc` while dragging creates nothing, the
  preview disappears.
- **Unchanged:** dragging blocks and from the tray, clicking blocks. Touch creates nothing,
  because swiping scrolls. The alternative without dragging stays „+“ and then „Einplanen …“.
- **Tests:** snapping as a pure function (dragging down and up, click with
  `defaultBlockMin`, capping at the end of the day, minimum length); editor saves task and block; `Esc`
  in both phases; a click on a block creates nothing.

**Clearly distinguishing folders from tasks (W21, both apps):**
- **Folder icon instead of a color dot** for projects, everywhere in the project color, filled. Website
  16 px, Android 18 dp, Android icon `Icons.Filled.Folder`. It applies in:
  - sidebars and tablet sidebar, „Projekte“ tab, project header
  - project management, archive
  - project picker in the editor, quick add, „Verschieben nach …“ and the filter editor
  - project information in task rows and board cards
  - planner tray (groups and search rows)
  - Completed and Trash

  Unchanged stay:
  - the color picker in the project dialog (circles, because it is about colors)
  - the dots for labels and filters
  - the Inbox icon
  - sections without an icon
- **Planner tray, ring instead of dot:** Task rows show the priority as a ring like the
  completion circle of the lists: border in the priority color, fill the same color at 15 %. Touch
  target 40 px (website) or 48 dp (Android).
  - The ring is a completion button on the same path as in the lists: Undo snackbar message,
    recurrence via the next due date, subtasks as there.
  - Checkmark on hover as in the lists.
  - Screen reader as in the lists.
  - Pressing the ring does not start a drag.
- **Type in the tray:**
  - Folder header row 16 semibold.
  - Section header row 14 semibold, muted.
  - Task title 14 (previously 16), secondary details 12.
  - Android accordingly: `titleSmall`/SemiBold, `bodyMedium`, `bodySmall`.
- **Drag handle in the tray:**
  - Website: only visible when hovering the row or with focus inside it. The space stays
    reserved, nothing jumps. On devices without hover (`hover: none`) always visible.
  - Android: handle in “Muted text” at 60 % opacity.
- **Tests:**
  - The ring as a button completes the task, with Undo.
  - Pressing the ring does not start a drag.
  - In two places per app: folder icon instead of dot.

**Board as tiles, scrolling vertically (W23, both apps):**
- **No more horizontal scrolling**, at any width. Every section (and „Ohne Abschnitt“) is
  a tile: header row as before (name, count, menu), all cards at full height without inner
  scrolling, at the bottom „+ Aufgabe hinzufügen“. „Abschnitt hinzufügen“ is the last tile.
- **Wide** (website from `sm`, Android from 600 dp):
  - Column count n = max(1, ⌊(B + 12) / (288 + 12)⌋) at width B (website, px) or minimum width
    300 dp (Android).
  - The columns share the full width evenly, gap 12 px or 12 dp.
  - The tiles go, in section order, each into the currently shortest column, on a
    tie into the left one (like Google Keep).
  - Android may use `LazyVerticalStaggeredGrid` with `Adaptive(300.dp)` for this.
- **Narrow** (phone): one column, tiles at full width one below the other. Snapping per column
  is dropped.
- **Order for keyboard and screen reader:** The DOM and tab order stays the
  section order, even if the tiles are staggered. So the website uses positioning
  or a grid with fixed slots, not CSS columns. `j`/`k` run in section order.
- **Dragging:**
  - At drag start the tiles are redistributed once, with „Ohne Abschnitt“ as a drop target if this
    tile newly appears.
  - After that the distribution stays fixed until the drop; only then is it redistributed.
  - Auto-scrolling is now vertical at the top and bottom edge. The drop target is the tile under the
    pointer.
  - Otherwise like AP14 (thresholds, `Esc`, „Verschieben nach …“, announcement).
- **Redistribute** on resize, checking off, adding, and expanding and collapsing
  subtasks (website via `ResizeObserver`).
- **Separate view on the phone** (Android only, window width below 600 dp):
  - The list/board toggle writes only locally to `DevicePrefs` `board_view_mode_phone`, a
    string set entry `<projectId>=list|board`. `project.viewMode` stays untouched.
  - If there is no local entry for the project, `project.viewMode` applies.
  - From 600 dp the app reads and writes `project.viewMode` as before.
  - The website stays unchanged and always writes `project.viewMode`.
- **Tests:**
  - Column count from the width and distribution into the shortest column as a pure function (heights
    in, column assignment out; tie goes left).
  - DOM order = section order.
  - The distribution stays fixed while dragging.
  - On the phone, toggling does not change `project.viewMode`; the local entry takes precedence.

**Version:** website 1.5.0, Android 1.6.0 (`versionCode` 10600).

## Decisions after AP30 (2026-11-28) – supplement the requirements above

- **Folder icon:** 16 px / 18 dp; in secondary lines 14 px / 14 dp; in the project header 20 px / 24 dp
  (as large as the Inbox icon). The project picker in the web editor stays a native `<select>`
  with the icon next to it. Web board cards show no project.
- **Creating in the planner:** While dragging, the start is rounded down to 15 min and the end rounded up,
  so that both touched slots are included.
- **Channels:** If the app notifications are fully off, all four channel rows show „Aus“.
  Reminder texts on Android follow the website's `formatOffset`.
- **Android board:** Instead of `LazyVerticalStaggeredGrid` a custom `Layout` with `TileArranger`,
  so that the distribution stays fixed while dragging and is testable. The TalkBack order runs via
  `traversalIndex`.
- **Tray Android:** section header `titleSmall` SemiBold, muted.
- **Known, open (minor):**
  - 10080 min is called „7 Tage vorher“ in the reminder, „1 Woche vorher“ in the picker.
  - The section menu is still called „Nach links/rechts“, although tiles also stand one below the
    other.
  - If „Ohne Abschnitt“ appears while dragging, the tiles redistribute once (intended).
- **Unverified:** real devices, release build, website via touch.

## Requirements for AP32 (W24, W25, W27 and two follow-up fixes) – 2026-11-29, both apps

Contract: new field `timeBlock.doneAt` for W25 (DATA-MODEL, schema, LOGIC §21, test cases
with „(W25)“). The tray including “missed” stays planner logic per app (like AP27), not a LOGIC
function.

**Missed tasks back into the tray (W24, user):**
- **Missed** is a task in the tray candidate set (visible, started, open, Inbox or
  non-archived project) if
  - it has at least one own non-deleted block and
  - all these blocks are over (`endAt` ≤ now) and
  - at least one of them is not checked off (`doneAt` = `null`, W25).

  Only the task's own blocks count, also for parent tasks. A running block (start ≤
  now < end) does not count as over.
- **Display:**
  - A missed task is in the tray even if the previous rules would exclude it: remaining time 0,
    or without an effective duration already a block on a displayed day.
  - It appears like any other in its folder or section and in the selected sort order (user).
  - In the secondary line, at the front, in the error color: „verpasst: Mo., 14:00“, with date and
    start of the non-checked-off block that ends last, in the format of “Date and time” („Heute 14:00“,
    „Gestern 09:30“). After that come the deadline and, if greater than 0, „noch …“ as before.
  - Screen reader: „verpasst am Montag, 14:00“.
  - „Einplanen (n)“ counts it.
- **Rescheduling:**
  - The missed block stays in place (user). Dragging from the tray or „Einplanen …“ creates a
    **new** block.
  - Length: the remaining time if it is greater than 0; otherwise the length of the missed
    (not checked off) block that ends last; at most 24 h.
  - After that the task has a future block and is no longer missed. The previous rules apply
    again, so it usually disappears from the tray.
- **Freshness:** The tray recomputes “now” at least once per minute (like the now line).
  So a task appears at the latest one minute after its last block ends.
- **Unchanged:**
  - Completed tasks never appear.
  - Past blocks in the grid look as before.
  - The search in the tray shows the hint too.
- **Tests per app** (pure function):
  - missed with and without duration
  - remaining time 0 and still missed
  - a running block does not count
  - past plus future block → not missed
  - deleted block does not count
  - length of the new block: remaining time or last missed block
  - text of the hint
  - edge case `endAt` = now → missed
  - all past blocks checked off → not missed; one of two checked off → missed, the hint
    names the one not checked off

**Checking off a single block (W25, user):** A block can be checked off without the task being
completed.
- **Circle in the block** (user):
  - On the left of each block's header row there is a circle like the ring in the tray: border in the
    priority color, fill the same color at 15 %. Website 14 px, Android 16 dp.
  - The touch target is at least 24 px or 40 dp and stays inside the block. If the
    block is too short for that, the circle is dropped; the menu then remains.
  - Tapping sets `doneAt` to now, tapping again sets it to `null`. The snackbar message reads
    „Block abgehakt“ or „Block wieder offen“, each with Undo.
  - Pressing the circle does not start a drag and opens nothing.
  - Past, running and future blocks can be checked off.
  - For blocks of completed tasks the circle is dropped; otherwise they stay as before.
- **Block menu:** new first entry „Block abhaken“ or „Block wieder öffnen“ (keyboard and
  screen reader without the circle).
- **Look** (user): The block stays in place, at 50 % opacity, with a checkmark in the filled circle
  and a struck-through title. Moving, resizing, splitting and removing still work.
- **Screen reader:**
  - The circle is a switch „Block abhaken“, state on or off.
  - The block's description ends with „, abgehakt“.
  - On the website the circle is a separate button in the tab order, before the block.
- **Task untouched:**
  - Checking off never completes the task, not even for the last block.
  - Completing or reopening the task does not change `doneAt`.
- **Effect:**
  - Missed (W24): A checked-off block is not missed (see above).
  - Remaining time: checked-off blocks still count (LOGIC §21).
  - The reminder “before the block” is dropped (LOGIC §21). Android cancels an alarm that is already
    set when checking off and sets it again when reopening.
  - Filter “scheduled” per LOGIC §21.
  - Grid, day view, Today and day load stay unchanged.
- **Older app versions** do not know the field and pass it back unchanged when writing back
  (DATA-MODEL “Preserve unknown fields”). They show the block as open.
- **Tests per app:**
  - The circle checks off, with Undo; a second tap reopens.
  - The task stays open.
  - Pressing the circle does not start a drag.
  - Menu entry in both states.
  - A block that is too short shows no circle.
  - Android: the alarm is canceled when checking off.
  - The new LOGIC test cases with „(W25)“.

**Origin in the planner block (W27, user, 2026-12-03):** A block in the grid shows where its
task comes from.
- **Own line** (user) below the title and the start time: the folder icon in the project color (as
  in AP30, 14 px / 14 dp) and „Projekt · Abschnitt“, muted text, one line, cut with „…“.
  - Without a section only the project name. Tasks in the Inbox: Inbox icon and „Eingang“.
  - Subtasks show the project and section of their own record, like the tray.
  - Names are user data and appear as stored; the Inbox is a display text (AP31).
- **Short blocks:** if the block is too short for all lines, the origin line is dropped first, then
  the time line. The title always stays.
- **Narrow columns** (week view, tablet): the line is cut, never wrapped.
- **Checked-off blocks (W25)** and blocks of completed tasks: the line takes the same paler look as
  the rest of the block; it is not struck through.
- **Screen reader:** the block's description names the origin after the title and time, also when
  the line is not visible: „, in Arbeit · Planung“ or „, im Eingang“. With W25 the order is
  title, time, origin, „, abgehakt“.
- **Up to date:** renaming or moving a task, project or section changes the line at once.
- **Unchanged:** the tray (already grouped by folder and section), deadline markers and lines,
  drag and resize behaviour, block colors.
- **Tests per app:**
  - project and section; project without section; Inbox
  - a short block drops the origin line first
  - screen-reader description with origin, with and without „, abgehakt“
  - moving the task to another project updates the line
  - one screen test in English ("in Work · Planning", "in Inbox")

**Follow-up fixes from AP30:**
- Reminder texts: multiples of 10080 min are called „1 Woche vorher“ or „n Wochen vorher“, as in the
  picker in the settings. This applies in both apps wherever a reminder is described.
- Section menu in the board: „Nach vorne“ and „Nach hinten“ instead of „Nach links/rechts“, because
  tiles also stand one below the other. The announcement names the position as before („Platz n von m“).

**English texts (AP32 runs after AP31, so every new text exists in both languages):**

| German | English |
|---|---|
| „verpasst: Mo., 14:00“ | "missed: Mon 14:00" (date part in the English format from AP31, e.g. "missed: Today 14:00") |
| „verpasst am Montag, 14:00“ (screen reader) | "missed on Monday, 14:00" |
| „Block abgehakt“ / „Block wieder offen“ | "Block checked off" / "Block reopened" |
| „Block abhaken“ / „Block wieder öffnen“ (menu, switch) | "Check off block" / "Reopen block" |
| „, abgehakt“ | ", checked off" |
| „1 Woche vorher“ / „n Wochen vorher“ | "1 week before" / "n weeks before" |
| „Nach vorne“ / „Nach hinten“ | "Move forward" / "Move back" |
| „, in Arbeit · Planung“ / „, im Eingang“ (screen reader, W27) | ", in Work · Planning" / ", in Inbox" |

**Version:** website 1.7.0, Android 1.8.0 (`versionCode` 10800), because of the new field. AP32
starts from the accepted AP31.

## Requirements for AP31 (W26 English UI) – 2026-11-30, both apps

The project language is now English (user, 2026-11-30): docs are English, new code comments are
English, existing comments stay as they are. The apps get an English UI next to the German one.
No contract change: data, LOGIC, schema, test vectors and server stay as they are.

**Languages and choice (user):**
- Two UI languages: English and German. English is the base resource (Android `res/values/`,
  web `en` catalog); German moves to `res/values-de/` and a `de` catalog.
- Settings get a row „Sprache“ / "Language" with three options: „System“ / "System" (default),
  "Deutsch", "English". The language names "Deutsch" and "English" are not translated.
- **System:** the first preferred language of the device or browser. If it starts with `de`
  (`de`, `de-DE`, `de-AT`, `de-CH` …), German; otherwise English. As a pure function
  `resolveLanguage(choice, systemTags) → "de" | "en"` in both apps.
- The choice is per device and not synced (web: `localStorage` key `todo.language`; Android:
  `DevicePrefs`). Changing it applies at once, without data loss (Android may recreate the
  activity; open editors keep their input).
- Android 13+: declare `android:localeConfig` with `en` and `de`, so the system's per-app language
  setting works too. The in-app row and the system setting show the same choice. Below API 33 the
  app applies its stored choice itself. **No new dependencies** (use the platform `LocaleManager`
  on 33+, a configuration context below).

**What is translated:** everything the apps show or announce, in both apps:
- screens, dialogs, menus, buttons, empty states, placeholders, validation and error texts
- snackbar messages including Undo, sync and pairing status, update bar
- screen-reader texts (`aria-*`, `contentDescription`, state descriptions, announcements)
- keyboard shortcut help (keys stay the same)
- Android: notifications, notification channel names and the channel group (renamed on language
  change, ids unchanged), the "Share to" target label, quick-entry chips, the tablet layout
- the website `<title>`, the web manifest description and the page `lang` attribute
- the reminder descriptions („2 Tage vorher“ / "2 days before", "1 week before", "n weeks
  before" …) and recurrence descriptions

**Not translated:**
- user data (task titles, descriptions, project, section, label, filter and template names)
- the product name „ToDo-Planer“
- the built-in Inbox is a display text only („Eingang“ / "Inbox"); nothing is stored
- server texts (the user never sees them) and `server/`

**Formats follow the UI language:**
- German: as before.
- English: British conventions: 24-hour clock, day before month, week starts on Monday (as
  before). Examples: "Today 14:00", "Tomorrow", "Yesterday 09:30", "Mon 1 Dec", "Mon, 1 Dec 2026",
  "Fri, 28 Nov, 09:00–10:30".
- Durations stay "45 min", "2 h", "1 h 30 min" (LOGIC §18, identical in both). Duration input
  keeps accepting `,` and `.`.
- Plurals done properly (Android `plurals`; web a small helper, no library).

**English wording:** natural, short, Todoist-like. Core terms are fixed:

| German | English |
|---|---|
| Eingang, Heute, Demnächst, Planer | Inbox, Today, Upcoming, Planner |
| Projekte, Labels, Filter, Vorlagen | Projects, Labels, Filters, Templates |
| Erledigt, Papierkorb, Einstellungen | Completed, Trash, Settings |
| Aufgabe hinzufügen, Abschnitt hinzufügen | Add task, Add section |
| Liste, Board, Abschnitt, Ohne Abschnitt | List, Board, Section, No section |
| Deadline, Dauer, Erinnerung, Wiederholung | Deadline, Duration, Reminder, Repeat |
| Sichtbar ab | Visible from |
| Priorität 1 … 4 | Priority 1 … 4 |
| Einplanen (n), Einplanen … | To schedule (n), Schedule … |
| noch 1 h 30 min | 1 h 30 min left |
| Rückgängig | Undo |
| Verschieben nach … | Move to … |
| Duplizieren | Duplicate |
| Archiv | Archive |
| Sync-Schlüssel, Koppeln | Sync key, Pair |
| Ton, Stumm, Aus (channel state) | Sound, Silent, Off |

All other English texts: the agent's choice, consistent with this table. The full list of English
texts goes into the "Decisions after AP31" draft in the status file (only keys whose English
wording needs a decision, not every string).

**Code:**
- Web: typed catalogs `web/src/app/i18n/en.ts` and `de.ts` (the `de` type is derived from `en`, so a
  missing key fails `typecheck`), a hook/context for the current language and a formatter module
  that takes the language. No i18n library.
- Android: all texts from resources, no hard-coded user-visible text in Kotlin. Formatting
  functions take a `Locale`/language parameter. Lint `MissingTranslation` and `ExtraTranslation`
  as errors.
- New and touched comments in English.

**Tests:**
- Existing tests that assert German texts keep German: they set the language to German in their
  setup. Do not rewrite them to English.
- New in each app:
  - `resolveLanguage` (de-AT → de, en-US → en, fr → en, empty list → en, explicit choice wins)
  - catalog completeness: same keys in both languages, no empty values
  - English formatting of dates, times, relative days, reminder and recurrence descriptions,
    plurals
  - a few screens rendered in English (navigation, editor, planner tray, settings) and one in German
  - switching the language in settings changes the visible texts at once
  - Android: channel names follow the language; ids stay the same
- Screenshots of the main screens in both languages (website and Android phone).

**Version:** Website 1.6.0, Android 1.7.0 (`versionCode` 10700).

## Decisions after AP31 (2026-12-03) – supplement the requirements above

- **English style:** US spelling ("Color"), typographic quotes and apostrophes, British date order
  and a 24-hour clock (locale `en-GB`); time-block dates with a comma after the weekday
  ("Fri, 28 Nov, 09:00–10:30"), plain dates without ("Mon 1 Dec"). Ordinals are not used
  ("Every month on day 15"). Proper plurals in English; German keeps its old forms where tests
  assert them.
- **Repeat texts** (both apps): "Daily", "Weekly", "Monthly", "Yearly", "Weekdays", "Every 2 weeks",
  "… after completion". The separator before weekdays stays per app, as in German.
- **Shared wording** beyond the core terms (selection): "Same as system", "Custom order", "Syncing /
  Synced", "Pair device / Unpair", "Not paired", "New version available", "Completed, repeats",
  "Make main task", "Time before", "Clean-up", "Permanently remove after", "1 h 30 min left to
  schedule", "Earlier / Later period", "Split block", "Delete permanently / Empty Trash / Restore",
  "Was due …", "Command palette", "Keyboard shortcuts", "Complete / Snooze (1 h)" (notification),
  "Reminders" (channel group), "Applies to this device only.", "Applies on all paired devices.".
- **Web:** `<title>` in `index.html` is the product name; pages set `document.title` from the
  catalog ("Planner – ToDo-Planer"). `<html lang>` and the manifest (`manifest.webmanifest` en,
  `manifest.de.webmanifest`) follow the language. Demo data is created in the UI language at the
  moment it is added and is user data after that. Tests run with German as browser language
  (`src/testSetup.ts`).
- **Android:** on 13+ the platform `LocaleManager` holds the choice (the in-app row and the system's
  app language page show the same value, `DevicePrefs` mirrors it); below 13 `DevicePrefs` holds
  it and the activity is recreated. Channel names and the group are renamed on every language
  change; already posted notifications keep their language. Preview-only sample data stays
  German. Screen tests render editor, planner and settings directly.
- **Unchanged:** internal error texts (codec reasons, storage), server texts and the server menu
  stay German. Absolute reminders show the raw local value (`2026-12-01 09:00`) as before. Native
  date and time inputs in the browser follow the browser language, not the app language.
- **Known, open (minor):**
  - Tablet planner: the narrow tray shortens "To schedule (6)" to "To sche…" next to the sort
    button.
  - Android screen-reader text of a repeating task ends with a lowercase "repeats.".
- **Unverified:** real devices, release build, Android below 13 (unit-tested only).

## Decisions after AP32 (2026-12-04) – supplement the requirements above

- **Missed (W24), both apps:** a task is missed when it has at least one own non-deleted block, no
  block ends after now (a running block is not over, a block ending exactly now is over) and at
  least one past block is not checked off. Checked-off and deleted blocks are ignored. The hint
  refers to the not-checked-off block that ends last.
  - The hint comes first in the secondary line, in red, in the deadline format of “Date and time”
    („verpasst: Gestern 14:00“, „verpasst: Mi., 2. Dez. 09:30“; "missed: Yesterday 14:00"). The
    example „verpasst: Mo., 14:00“ in W24 was only a sketch. Screen reader: „verpasst am
    Mittwoch, 2. Dezember, 14:00“ / "missed on Wednesday, 2 December, 14:00".
  - A missed task is in the tray even with remaining time 0 or with its block on a shown day; then
    „noch …“ is hidden. A new block gets the remaining time, else the length of the missed block.
- **Check-off circle (W25):** the website shows it as its own switch button before the block in the
  tab order (24 px target, only on blocks at least 24 px tall and 72 px wide, only on the first
  piece of a block across midnight); Android needs 40 dp height and 44 dp width. Smaller blocks
  only offer the menu entry. „Block abhaken“ / „Block wieder öffnen“ is the first menu entry (and
  the first accessibility action on Android). Blocks of completed tasks get neither. Snackbar:
  „Block abgehakt“ / „Block wieder offen“ with „Rückgängig“.
- **Capacity:** checked-off blocks still count toward the day load („4 h / 8 h“); they were planned
  time. Revisit only if the user asks.
- **Origin line (W27):** dropped below 56 px / 56 dp block height, the time line below 40. A
  deleted or unknown project shows the Inbox; a section only if it belongs to the task's project.
  On Android the muted color is blended to keep 4.5:1 contrast on every block tint.
- **Board section menu:** "Move forward" / "Move back" (keys renamed on both apps). Reminder offsets
  in whole weeks: „1 Woche vorher“, „n Wochen vorher“; 8 days stay „8 Tage vorher“.
- **English texts added:** "Check off block", "Reopen block", "Check off block: X" (web tooltip),
  "Block checked off", "Block reopened", "missed: X", "missed on DATE, TIME", ", checked off",
  ", in X", ", in Inbox", "1 week before", "n weeks before", "Move forward", "Move back".
- **Vector helpers:** both test runners fill a missing `doneAt` with `null` in short and expected
  time-block records (LOGIC §8, like `startDate`); the vectors are unchanged.
- **Fixed in passing (web):** a `block` class cancelled the two-line title clamp in planner blocks.
- **Known open issues:** the tablet tray is narrow, so the missed line loses its time ("missed: Wed
  2 Dec") and the title still reads "To sche…"; the web tray's screen-reader text has a double
  period after an abbreviated German date („Do., 10. Dez..“); blocks across midnight show only
  the part on the shown day (unchanged); the web test „arbeiten im Board über die Spalten hinweg“
  (`Shortcuts.test.tsx`) fails in about one of three runs: `keepFocusAfterChange` keeps polling
  for 600 ms and can pull the focus back to the neighbor card after a later re-render (older than
  AP32).
- **Unverified:** real devices, TalkBack and screen readers with real users, release build.
