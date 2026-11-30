# Logic

Applies identically to `web/src/core/` (TypeScript) and `android/core/` (Kotlin). Both
implementations must pass all cases in `spec/vectors/`. The logic is pure: no clock, no
network, no database – “now”, “today” and the time zone are always passed in.

Terms: **open** = `deleted` is `false` and `completedAt` is `null`. **Visible** = open
and, if it is a subtask, the parent task exists and is open. **Started on day h** (start
date, W5): §16; `todayView`, `upcomingView`, `inboxView`, `filterView` and `folderCounts` omit tasks
that have not started.

## 1. Recurrence: `nextOccurrence(recurrence, deadlineDate, completionDate) → Datum`

`D` = previous deadline, `C` = day of completion (local), `T` = the later of the two.

**`basis: "completion"`** – calculated from `C`; `weekdays` and `monthDay` are ignored:

| `freq` | Result |
|---|---|
| `daily` | `C` + `interval` days |
| `weekly` | `C` + 7 × `interval` days |
| `monthly` | `C` + `interval` months, day clamped to the month length |
| `yearly` | `C` + `interval` years (29.02. → 28.02.) |

**`basis: "deadline"`** – the result is the earliest date of the rhythm that lies **after `T`**:

| `freq` | Dates of the rhythm |
|---|---|
| `daily` | `D` + k × `interval` days, k ≥ 1 |
| `weekly` | Weeks: the week of `D` (Monday as start of week) and every `interval`-th one after it. Days: `weekdays`; if the list is empty, the weekday of `D` |
| `monthly` | Months: the month of `D` and every `interval`-th one after it. Day: `monthDay`, otherwise the day of `D`; clamped to the month length |
| `yearly` | Years: the year of `D` and every `interval`-th one after it. Month of `D`; day as for `monthly` |

Consequences: If you check off an overdue daily task today, you get it again tomorrow (not
again today). If you check off early, you skip nothing.

## 2. Completing and reopening

`completeTask(task, subtasks, now, zone)` returns the changed records:

- **Without recurrence:** `completedAt = now`; all open subtasks as well.
- **With recurrence:** `deadlineDate = nextOccurrence(…, C = local date of now)`;
  `completedAt` stays `null`; `deadlineTime` stays; all subtasks are reopened
  (`completedAt = null`); in addition, a new `completion` record with the previous deadline.
- Completing a subtask affects only the subtask itself.

`reopenTask` sets `completedAt = null` only on the task itself.

„Rückgängig“ (S7) restores the records to their state before the action (with a new
`updatedAt`) and marks a `completion` record created by the action as deleted.

## 3. Reminders: `computeNotifications(data, now, horizonDays, zone) → list`

`data` = tasks, reminders, time blocks, settings. Result: entries
`{ key, taskId, fireAt }`, sorted by `fireAt`, then `key`.

Only non-deleted reminders whose task exists and is open are considered.

| `kind` | `fireAt` | `key` |
|---|---|---|
| `absolute` | `at` | id of the reminder |
| `beforeDeadline` | deadline instant − `offsetMin`. Deadline instant = `deadlineDate` at `deadlineTime` (if missing: `defaultReminderTime`) in `zone`. Without `deadlineDate` no entry | id of the reminder |
| `beforeBlock` | for each non-deleted, not checked-off time block of the task (`doneAt` = `null`, §21): `startAt` − `offsetMin` | id of the reminder + `:` + id of the block |

Only entries with `now < fireAt ≤ now + horizonDays × 24 h` are kept.

Daylight saving time: If the local time does not exist (spring), the time shifted later by the gap
applies. If it exists twice (fall), the first one applies. This is the default behavior of `java.time`
(`LocalDateTime.atZone`) and of `Temporal` (`disambiguation: "compatible"`).

## 4. Views

All views return ids of visible tasks. A time block “lies on day d” if the local
date of its `startAt` in `zone` equals d; deleted blocks do not count.

**`dayView(data, d, zone)`** – tasks whose `deadlineDate` = d **or** that have a time block
on day d. Sort order:

1. Time ascending, without time last. Time = earliest block start on d (local),
   otherwise `deadlineTime` (only if `deadlineDate` = d), otherwise none.
2. `priority` ascending (1 first)
3. `sortOrder` ascending
4. `id` ascending

**`todayView(data, today, zone)`** → `{ overdue, today }`

- `overdue`: `deadlineDate` < today. Sort order: `deadlineDate`, then `priority`, `sortOrder`, `id`.
- `today`: `dayView(today)` without the tasks from `overdue`.

**`upcomingView(data, from, days, zone)`** → list `{ date, taskIds }` for `days` consecutive
days starting at `from`, each a `dayView`. Empty days are included. A task can appear on several
days (deadline on one, block on another). There is no overdue list here;
an overdue task appears only on days on which it has a time block.

**`inboxView(data, today)`** – visible tasks started on day `today` (§16) with `projectId: null` or an unknown/deleted
project, without subtasks, sorted by `sortOrder`, `id`.

**`projectView(data, projectId)`** – sections by `sortOrder`; for each section (and for “no
section”) the tasks without a parent task by `sortOrder`, `id`; subtasks under their
parent task, also by `sortOrder`, `id`.

## 5. Cascading delete: `deleteCascade(data, id) → changed records`

Returns all records that change as a result of deleting the record `id`, in their new
version (rules: table “Deleting with consequences” in `DATA-MODEL.md`). Includes the record itself
with `deleted: true`. Every returned record with `deleted: true` (including the deleted one itself) carries
`deletedWith` = `id` (since AP20, §14). Records that are already deleted are not returned again. Unknown `id` →
empty list. For „Rückgängig“, the UI remembers the previous versions and writes
them back.

## 6. Order: `sortOrderBetween(davor, danach) → Zahl`

`davor`/`danach` are the `sortOrder` values of the neighbors or “none”. No neighbor → 1024;
only `davor` → `davor` + 1024; only `danach` → `danach` − 1024; both → mean.
`needsRenumber(davor, danach)` is true if both are present and their distance is less than
0.000001; then the caller renumbers the list with `renumber(n) → 1024, 2048, …`.

## 7. Interface in the code

Names and meaning are the same in both languages. Types: `web/src/core/model.ts` and
`android/core/…/model/Records.kt` respectively (only the orchestrator changes them).

| Function | Input → result |
|---|---|
| `nextOccurrence` | recurrence, deadline, completion day → date |
| `completeTask` | task, its subtasks, now, zone, generator for new ids → changed records |
| `reopenTask` | task → changed records |
| `computeNotifications` | data, now, horizon in days, zone → list `NotificationEntry` |
| `dayView` | data, date, zone → ids |
| `todayView` | data, today, zone → `TodayView` |
| `upcomingView` | data, from, number of days, zone → list `UpcomingDay` |
| `inboxView` | data, today → ids (since W5, §16) |
| `projectView` | data, project id → `ProjectView` |
| `deleteCascade` | data, id → changed records |
| `duplicateTask` | data, id, now, generator for new ids → new records (§17) |
| `folderCounts` | data, today → counts per folder (§20) |
| `parseDuration`, `formatDuration` | text → minutes / empty / invalid; minutes → text (§18) |
| `effectiveDuration`, `remainingDuration` | data, id → minutes or none (§18) |
| `defaultReminderOffset` | `SettingsValues`, deadline date, deadline time → minutes or none (§19) |
| `dayLoad` | data, date, zone → `DayLoad` (§10) |
| `filterView` | data, criteria, today, now → ids (§11) |
| `completedView` | data, today, zone, start of week, project filter → list `CompletedEntry` (§13) |
| `trashView`, `deletionGroup`, `restoreCascade` | see §14 |
| `purgeSet` | raw versions, cutoff → list `{ type, id }` (§15; also in the server) |
| `templateFromProject`, `instantiateTemplate` | see §12 |
| `sortOrderBetween`, `needsRenumber`, `renumber` | see §6 |
| `resolveSettings` | settings record or none → `SettingsValues` |
| `localDate` | instant, zone → date |
| `parseRecord` | raw JSON object → record or “invalid/unknown” (validates against `spec/schema`, except for the format of the `id`) |
| `mergeRecord` | stored raw version (or none), record → raw JSON object; known fields are overwritten, unknown ones are kept |

“Data” is `DataSnapshot`. Functions that change records do **not** set `updatedAt` – the
storage layer does that when saving. Time zone: IANA name (`Europe/Berlin`); TypeScript as text,
Kotlin as `ZoneId`. Instants/dates: TypeScript as text in the data model's format, Kotlin as
`Instant`/`LocalDate`/`LocalTime`.

## 8. Format of the test cases

Every file in `spec/vectors/` has the form
`{ "area": "…", "function": "…", "cases": [ { "name": "…", "input": {…}, "expected": … } ] }`.

- Records in test cases are **abbreviated**: Missing fields have the value from the table below;
  `createdAt`/`updatedAt` are missing where they do not matter. Each language's test helper fills them in.
- ids in test cases are short texts (`t1`, `r1`), not UUIDs. The logic must not validate ids.

| Field | Default in the test case |
|---|---|
| `deleted` | `false` |
| `title` | equal to the `id` |
| `description` | `""` |
| `priority` | 4 |
| `projectId`, `sectionId`, `parentId`, `deadlineDate`, `deadlineTime`, `startDate`, `durationMin`, `recurrence`, `completedAt`, `at`, `offsetMin`, `doneAt` | `null` |
| `labelIds` | `[]` |
| `sortOrder` | 0 |
| `settings` | defaults from `DATA-MODEL.md` |

An implementation that considers a test case wrong does not change it but reports it.

## 9. Decisions after wave 1 (2026-11-15)

Apply to both implementations; the shared test cases reflect them.

**Validation on read (`parseRecord`)**
- ids are never checked for UUID format, neither `id` nor reference fields (`projectId`,
  `sectionId`, `parentId`, `labelIds`, `taskId`). Exception: `settings` has the id `settings`.
  The apps generate UUIDs when creating records.
- Dates and instants must be real calendar values: `2026-02-30` or hour `25` → invalid.
- Text lengths count Unicode code points (like JSON Schema), not UTF-16 units.
- `null` in an optional field (settings, filter criteria) → invalid.
- Rules between fields (`deadlineTime` only with `deadlineDate`, `endAt` after `startAt`) are not
  checked by `parseRecord`; they apply when creating in the UI.
- Result: `{ status: "valid", record }`, `{ status: "unknown", type }` or `{ status: "invalid" }`.
- `record` contains only known fields, also inside `recurrence` and `criteria`; unknown ones
  are preserved only through `mergeRecord`.
- The leap second `23:59:60` is invalid. A body that is not an object → invalid.
- The shared test cases for all functions from §7 are in `spec/vectors/` (296 cases);
  `sync-*.json` run in `server/tests` and in AP3/AP6 respectively.

**Preservation on write (`mergeRecord`)**
- Unknown fields are preserved, also inside `recurrence`, `criteria` and `content`.
- A known, optional field that the record does not have is also missing in the result.
- Numbers without a fractional part are written without `.0` (`1024`), `-0` as `0`; instants
  always with milliseconds.

**Views and rules**
- `dayView`: time of a block = local time of its start; with several blocks on the day,
  the earliest **by instant** counts. The same local time (repeated fall hour) counts as
  equal; then the further sort keys decide.
- Tasks in archived projects do not appear in the Inbox (they have a project), otherwise
  normally. The navigation hides archived projects.
- `computeNotifications` requires “open”, not “visible”. Under normal flows these
  coincide, because completing and deleting the parent task take the subtasks along.
- `completeTask`: task already completed or deleted → empty list; recurrence without
  `deadlineDate` counts as one-off; for a subtask, `subtasks` is ignored;
  unchanged subtasks are not returned. New records: `createdAt = updatedAt = now`.
- `reopenTask`: task already open → empty list.
- `deleteCascade`: `completion` entries remain untouched; records that are already deleted are
  neither returned nor cleaned up further. The order of the result is not defined.
- `resolveSettings`: deleted record treated like none; value outside the allowed range →
  default.
- `nextOccurrence`: For `monthly`/`yearly` without `monthDay`, the day drifts after a short month
  (31.01. → 28.02. → 28.03.). The UIs therefore always set `monthDay` when creating.
- Comparison of ids: by UTF-16 code units (like `<` in JavaScript), not locale-dependent.

**Test cases**
- Further defaults when filling in (supplements §8): `createdAt`/`updatedAt`
  `2026-01-01T00:00:00.000Z`; `name` = `id`; `color` `gray`; `archived` `false`; `viewMode`
  `list`; `criteria` and `content` `{}`.
- Input formats: `dayView` `{ date, zone, tasks, timeBlocks, … }`; `completeTask`
  `{ task, subtasks, now, zone, newIds }` (ids that the generator returns one after another);
  `mergeRecord` `{ stored, record }`; `parseRecord` `{ raw }`; `sortOrderBetween`
  `{ before, after }`; `renumber` `{ n }`; `localDate` `{ instant, zone }`;
  `resolveSettings` `{ settings }`. Results with records: list, sorted by `type`, then
  `id`, abbreviated and filled in for comparison like the input.

## 10. Day load: `dayLoad(data, d, zone) → { plannedMin, capacityMin, over }` (O2, AP12)

- `plannedMin`: sum of the overlap of each time block with the local day d in `zone`
  (`[d 00:00, d+1 00:00)`, so 23 or 25 h on daylight saving days). First add up the milliseconds of all
  blocks, then round down once to whole minutes.
- Only non-deleted blocks with `endAt > startAt` count whose task exists and is not
  deleted. Blocks of completed tasks count too (the time was planned). Overlapping blocks
  are simply added. A block across midnight counts on each day with its share
  (unlike “scheduled” in the scheduling list, which only the start day decides).
- `capacityMin` = `dailyCapacityMin` from `resolveSettings`.
- `over` = `capacityMin > 0` and `plannedMin > capacityMin`. Capacity 0 means: no warning.
- Test cases: `spec/vectors/dayLoad.json`, input `{ date, zone, tasks, timeBlocks, settings }`
  (`settings` as for `resolveSettings`: `null` or abbreviated record).

## 11. Filter: `filterView(data, criteria, today, now) → ids` (O6, AP15)

Candidates are all **visible** tasks, including subtasks and tasks in archived
projects. Every present field of `criteria` restricts, all combined with AND (DATA-MODEL `filter`).
A missing field and an empty list do not restrict. The UIs do not store unset
criteria and empty lists, and store `labelMode` only together with `labelIds`.

| Field | Task matches if … |
|---|---|
| `priorities` | `priority` in the list |
| `projectIds` | `projectId` in the list; `inbox` matches Inbox tasks as in `inboxView` (`projectId: null`, unknown or deleted project) |
| `labelIds` + `labelMode` | `any` (default): at least one of the ids in the task's `labelIds`; `all`: all. ids are compared literally |
| `deadline` | `none`: no `deadlineDate`; `overdue`: `deadlineDate` < today; `today`: = today; `next7`: today ≤ `deadlineDate` ≤ today + 6 days; `next30`: today … today + 29 days; `any`: `deadlineDate` set. Overdue tasks do not belong to `next7`/`next30` |
| `scheduled` | `yes`: The task has a non-deleted, not checked-off time block (`doneAt` = `null`, §21) with `endAt` > now (including a running one); `no`: none such |

Result sorted by `sortOrder`, then `id` (like the label view and search without a chosen
sort order; the UI offers the same sort choice). `today` is the local date, `now`
the instant; the function does not need a zone.

Test cases: `spec/vectors/filterView.json`, input `{ criteria, today, now, projects, tasks,
timeBlocks }`.

## 12. Templates (O15, AP16)

**Structure of `template.content`, version 1**

```json
{ "version": 1,
  "project": { "color": "teal", "viewMode": "list" },
  "sections": [ { "key": "s1", "name": "Planen" } ],
  "tasks": [ { "key": "t1", "sectionKey": "s1", "parentKey": null, "title": "…", "description": "",
               "priority": 4, "labelIds": [], "durationMin": null } ] }
```

A template captures only the structure: sections, open tasks and their open
subtasks with title, description, priority, labels and duration. **Not** carried over are
deadlines, recurrences, reminders, time blocks, completed items and deleted items.

**`templateFromProject(data, projectId) → content` or `null`** (unknown or deleted
project → `null`)
- `sections`: non-deleted sections of the project by `sortOrder`, `id`; keys `s1`, `s2`, …
  in this order.
- `tasks` in the order of `projectView`: first “no section”, then each section; within it
  visible tasks without a parent task by `sortOrder`, `id`, each directly followed by its
  visible subtasks by `sortOrder`, `id`. Keys `t1`, `t2`, … in this order.
- Task without a parent task: `sectionKey` = key of its section or `null`,
  `parentKey: null`. Subtask: `sectionKey: null`, `parentKey` = key of the parent task.
- All fields of a task are always present (including an empty description, `[]`, `null`).

**`instantiateTemplate(content, name, projectSortOrder, labels, now, newIds) → new records`**
- `version` ≠ 1 → empty list (UI: „Diese Vorlage kann diese Version nicht lesen.“).
- ids from `newIds` one after another: project, then sections, then tasks in list order.
- Project: `name`, `color` and `viewMode` from `content.project`, `archived: false`,
  `sortOrder` = `projectSortOrder`.
- Sections: `sortOrder` 1024, 2048, … in list order.
- Tasks: `projectId` = new project. Without a parent task: `sectionId` from `sectionKey`
  (unknown key → `null`). Subtask: `parentId` from `parentKey`, `sectionId` like the
  parent task. `parentKey` applies only if it points to an **earlier** task without a parent
  task; an unknown reference, a forward reference, a self-reference or one to a subtask makes
  the task one without a parent task (`sectionKey` then applies). `sortOrder` 1024, 2048, …
  per sibling group (same section or same parent task) in list order.
  `labelIds`: only ids that exist in `labels` and are not deleted, without duplicates,
  order preserved, at most 20.
- New records: `createdAt = updatedAt = now`.
- **Tolerant reading** (`content` can come from another device): skipped are
  entries that are not an object, sections without a key or without a valid name (1–120) and
  tasks without a key or without a valid title (1–500); skipped entries do not use up
  an id. Duplicate key: the first one applies, later ones are skipped. Unsuitable
  individual values → default: color `gray`, `viewMode` `list`, description `""`, priority 4, duration
  outside 5–1440 → `null`. `version` must be exactly the number 1.
- The UIs create `content` only with `templateFromProject`. If the template record is
  larger than 32 KiB − 512 bytes, it is not saved (snackbar message as in the editor, UI-GUIDE).

Test cases: `spec/vectors/templateFromProject.json` (input `{ projectId, projects, sections,
tasks }`) and `spec/vectors/instantiateTemplate.json` (input `{ content, name,
projectSortOrder, labels, now, newIds }`; result as for `completeTask`).

## 13. Completed view: `completedView(data, today, zone, weekStart, projectFilter) → list CompletedEntry` (O17, AP19)

Two kinds of entries:

- **Task** (`kind: "task"`, `id` = `taskId` = id of the task, `at` = its `completedAt`): every
  task with `deleted: false` and `completedAt` set, including subtasks and tasks in
  archived projects. A subtask does not count if its parent task is unknown or
  deleted.
- **History** (`kind: "completion"`, `id` = id of the `completion` record, `taskId`, `at` = its
  `completedAt`): every `completion` record with `deleted: false` whose task exists and
  is not deleted (open or completed; the same rule for subtasks as above).

**`projectFilter`:** `null` = all. A project id = entries whose task has this `projectId`.
`inbox` = entries whose task is an Inbox task as in `inboxView`
(`projectId: null`, unknown or deleted project). What counts is the `projectId` of the task
itself, also for subtasks.

**Sort order:** `at` descending (as an instant), on a tie `id` ascending
(UTF-16 code units).

**Group** (`group`), d = `localDate(at, zone)`:

| `group` | if |
|---|---|
| `today` | d ≥ today (including instants in the future, e.g. with a clock that is off) |
| `yesterday` | d = today − 1 day |
| `week` | start of week ≤ d < today − 1 day; start of week = the last day ≤ today with the weekday `weekStart` (1 = Monday, 7 = Sunday, setting `weekStart`) |
| `older` | everything before that |

If today is the start of the week or the day after it, `week` stays empty.

`CompletedEntry` = `{ kind, id, taskId, at, group }`. The logic returns the whole list;
paged display is up to the UI.

Test cases: `spec/vectors/completedView.json`, input `{ today, zone, weekStart, projectFilter,
projects, tasks, completions }`.

## 14. Trash (O18, AP20)

A **root** is a deleted task or a deleted project that the user deleted
themselves. What it took along when it was deleted is its **group**. Tombstones
(DATA-MODEL “Deleting with consequences”) are invalid and do not occur in `data`.

**`deletionGroup(data, id) → list { type, id }`**: The group of the deleted record `id`,
including itself. If `id` is unknown, not deleted, or neither a task nor a project,
the result is an empty list.
- **With `deletedWith`**: The group consists of `id` itself and all deleted records of any type
  with `deletedWith` = `id`.
- **Without `deletedWith`** (legacy data from before AP20 or a deletion from an older device): The
  group consists of `id` and the consequences according to the table “Deleting with consequences” that meet
  three conditions: deleted, without `deletedWith`, and with exactly the same `updatedAt` as `id`.
  - For a task, this includes its subtasks that meet the conditions, as well as
    reminders and time blocks of the task and of the subtasks found this way.
  - For a project, this includes its sections and its tasks (`projectId`) that meet the
    conditions, as well as reminders and time blocks of the tasks found this way.
- The result is sorted by `type`, then `id`.

**`restoreCascade(data, id) → changed records`**: Brings back everything that disappeared with
the same deletion.
- All records from `deletionGroup(id)` get `deleted: false` and lose `deletedWith`.
- If the root is a subtask, it depends on the parent task:
  - If the parent task is deleted, it is restored as well, together with its group
    (`restoreCascade` of the parent task). Without it, the subtask would stay invisible.
  - If the parent task is missing, for example because it was permanently deleted, the subtask
    gets `parentId: null` and becomes a standalone task.
- A deleted project or a deleted section of a restored task is **not** brought back
  along with it. The task then shows up, per “Robustness”, in the Inbox or without a
  section. If the project is restored later, the task is in it again.
- If `id` is unknown or not deleted, the result is an empty list. Each record
  occurs at most once.

**Delete permanently**: Every record from `deletionGroup(id)` becomes a tombstone. There is
no separate logic function for this; writing is up to the storage layer. Other roots remain
untouched, for example a subtask that was deleted on its own before. If it is restored later,
its parent task is missing (see above).

**`trashView(data, now) → list TrashEntry`**: The entries of the Trash.
- An entry is a root with `updatedAt` ≥ now − 30 × 24 h. Instants in the future
  count too.
- Root means:
  - If the record has `deletedWith`, it must equal its own id.
  - If it has none, it must not have been taken along by another record. It would have been if
    its parent task or its project is deleted, has no `deletedWith`, and has exactly the same
    `updatedAt`.
- `TrashEntry` = `{ kind: "task" | "project", id, deletedAt }` with `deletedAt` = `updatedAt`.
- Sorted by `deletedAt` descending, then `id` ascending (UTF-16 code units).

Test cases:

| File | Input | Result |
|---|---|---|
| `spec/vectors/deletionGroup.json` | `{ id, projects, sections, tasks, reminders, timeBlocks }` | list `{ type, id }` |
| `spec/vectors/restoreCascade.json` | the same input | changed records as for `deleteCascade` |
| `spec/vectors/trashView.json` | `{ now, projects, tasks }` | list `TrashEntry` |

`deletedWith` is missing after filling in if it is not specified.

## 15. Purge: `purgeSet(records, before) → list { type, id }` (AP21)

Determines which records are removed permanently. The function works on **raw versions**
(JSON objects as stored), because tombstones and unknown types are not valid
records. It exists three times with the same test cases: in the server (`server/src/`), website
and Android. `before` is the cutoff C (instant).

**Only these are read:**
- the envelope: `type`, `id`, `updatedAt` and `deleted`
- `completedAt` and `parentId` for `task`
- `taskId` for `reminder`, `timeBlock` and `completion`
- `completedAt` for `completion`

**Robustness when reading:**
- A record without a valid envelope (as in SYNC.md, server step 2) is never removed.
- A `completedAt` that is not a valid instant counts as `null`.
- “older” always means strictly less than C.

**Rules:**

1. **Deleted items:** Every record with `deleted: true` and `updatedAt` < C is removed, of any
   type. This includes tombstones and unknown types.
2. **Completed one-off tasks with their accessories:** A non-deleted task T with
   `completedAt` < C is a candidate. Only non-deleted records are counted; deleted items
   are handled by rule 1.
   - **Exception:** A subtask does not count as a candidate of its own if its parent task
     exists, is not deleted, and is completed (`completedAt` set). Then it belongs to the
     tree of the parent task.
   - **Tree of T:**
     - T itself
     - if T has no `parentId`: all non-deleted tasks with `parentId` = T
     - all non-deleted reminders and time blocks whose `taskId` is one of these tasks
   - **The tree is removed** only as a whole and only if **every** one of its records has an
     `updatedAt` < C. This way a newer change is not lost, not even one to a
     part of the tree.
3. **History:** A non-deleted `completion` record with `completedAt` < C **and**
   `updatedAt` < C is removed.

Everything else stays, including:
- projects, sections, labels, filters, templates and settings, as long as they are not deleted
- open tasks
- recurring tasks, because they have no `completedAt`

Result: each record at most once, sorted by `type`, then `id`.

Test cases: `spec/vectors/purgeSet.json`. The input is `{ before, records }`, and `records`
are complete raw versions without filling in.

## 16. Start date: `startDate` (W5, AP25)

A task should only show up in the work lists from a certain day on, for example a weekly
task that appears on Mondays and must be completed by Thursday.

**Term:** A task is **started on day h** if its `startDate` is `null` or ≤ h,
and, if it is a subtask, its parent task has also started on day h.

**Effect on the views (§4 and §11):**

| Function | Change |
|---|---|
| `todayView(data, today, zone)` | `overdue` and `today` contain only tasks that have started on day `today`. This also applies to tasks with a time block on that day |
| `upcomingView(data, from, days, zone)` | Each day contains only tasks that have started on day **`from`**, not on the respective day. Upcoming shows what is already due now |
| `inboxView(data, today)` | **new parameter `today`** (date); only tasks started on day `today` |
| `filterView(data, criteria, today, now)` | Candidates are only visible tasks started on day `today` |
| `dayView`, `projectView`, `dayLoad`, `completedView`, `trashView` | unchanged. The UI marks tasks in the project that have not started yet (see UI-GUIDE) |
| `computeNotifications` | unchanged: reminders fire even before the start |

**Completing (`completeTask`, §2):**
- With recurrence and `startDate` set: The start moves by the same distance in days as the
  deadline: new `startDate` = old `startDate` + (new `deadlineDate` − old `deadlineDate`).
  Without `startDate` it stays `null`.
- Without recurrence, `startDate` stays unchanged. `reopenTask` does not change it.
- Subtasks are not moved on completion; their own `startDate` stays.

**Reading (`parseRecord`, §9):** `startDate` is an optional field that may be `null`
(exception to the rule “`null` in an optional field → invalid”). If it is missing, it is
`null` in the result. A text that is not a real date, or another type → invalid. A start after the
deadline is valid when reading. `mergeRecord` writes the field like any known field.

**Test cases:** new cases with „(W5)“ or „Sichtbar ab (W5)“ in the name in `views-today.json`,
`views-upcoming.json`, `views-inbox.json` (input now has `today`), `filterView.json`,
`completeTask.json` and `parseRecord.json`. In older cases `startDate` is missing; it is
`null` there (filling in per §8).

## 17. Copy: `duplicateTask(data, id, now, newIds) → new records` (W9, AP27)

Creates a copy of the task `id`, so that similar tasks can be created quickly.

- Unknown or deleted `id` → empty list.
- **Task:** all fields as in the original (title, description, priority, project, section,
  parent task, labels, deadline with time, `startDate`, duration, recurrence), but
  `completedAt = null`. `sortOrder` = `sortOrderBetween(original, next neighbor)`; neighbors are
  the non-deleted tasks of the same group as in `projectView` (same `parentId`; without a
  parent task same `projectId` and `sectionId`), the next one is the one with the smallest
  `sortOrder` greater than that of the original. If `needsRenumber` reports true, the caller
  renumbers the group (§6).
- **Subtasks:** Every non-deleted subtask of the original is copied along (open, same
  `sortOrder`, `parentId` = new task, `projectId`/`sectionId` of the copy). The copy of a
  subtask has no subtasks of its own.
- **Reminders:** Every non-deleted reminder of the original and of the copied subtasks
  is copied with the `taskId` of the respective copy (`kind`, `at`, `offsetMin` the same).
- **Not copied:** time blocks, `completion` entries, deleted items.
- ids from `newIds` one after another: task, subtasks by `sortOrder`, `id`, then reminders
  (first those of the task, then per subtask in the same order, each by `id`).
- New records: `createdAt = updatedAt = now`, `deleted: false`. Result sorted by `type`,
  then `id`.

Test cases: `spec/vectors/duplicateTask.json`, input `{ id, now, newIds, tasks, reminders,
timeBlocks }`.

## 18. Duration: input in hours, sum of the subtasks (W16, AP29)

**`parseDuration(text) → minutes | empty | invalid`** – reads the duration field of the editor.

- Leading and trailing spaces are dropped; upper and lower case do not matter. Empty text →
  **empty** (no duration).
- Allowed forms (any number of spaces between number and unit and between the parts):

  | Form | Example | Minutes |
  |---|---|---|
  | whole number | `90` | 90 |
  | whole number + `min` or `m` | `45 min`, `45m` | 45 |
  | hours with up to 2 decimal places (`,` or `.`) + `h` or `std` | `2h`, `1,5 h`, `0.25std` | hours × 60, rounded to whole minutes |
  | hours + `h`/`std` + minutes 0–59, optionally + `min`/`m` | `1h30`, `1 h 30 min`, `2std 5` | h × 60 + m |
  | `h:mm` with minutes 00–59 | `1:30` | 90 |

  Hours have at most 2 digits, whole minutes at most 4.
- Everything else → **invalid**, including a decimal number without a unit (`1,5`), negative numbers and
  minutes above 59 in the compound forms.
- Result outside 5–1440 (range of `durationMin`) → **invalid**.

**`formatDuration(min) → text`** for min ≥ 1: under 60 → `45 min`; full hours → `2 h`; otherwise
`1 h 30 min`. There are no days (`26 h 15 min`). For every valid m,
`parseDuration(formatDuration(m)) = m` holds.

**`effectiveDuration(data, id) → minutes | none`** – the effective duration of a task.

- Unknown or deleted task → none.
- If the task has its own `durationMin`, that applies (it overrides the sum).
- Otherwise, if it is not a subtask: sum of the `durationMin` of its non-deleted,
  **open** subtasks (`completedAt` = `null`) that have a duration. If none of them has a duration,
  then none. The sum may exceed 1440 (it is not stored).
- A subtask without its own `durationMin` has none.

**`remainingDuration(data, id) → minutes | none`** – the remaining time in the planner (replaces the
remaining-time rule from the requirements for AP27).

- `effectiveDuration` none → none.
- Otherwise the effective duration minus the sum of the lengths (`endAt` − `startAt` in minutes) of the
  non-deleted blocks, past ones included, not below 0. The blocks counted are
  - those of the task itself,
  - for a parent task **with its own `durationMin`**, additionally the blocks of all non-deleted
    subtasks (open or completed): the own duration is the total effort;
  - for a parent task **with a sum**, additionally only the blocks of the open, non-deleted
    subtasks. A completed subtask drops out with its duration and blocks.
- A subtask counts only its own blocks.

Test cases: `parseDuration.json` (input `{ text }`, result number, `null` for empty or
`"invalid"`), `formatDuration.json` (`{ min }` → text), `effectiveDuration.json` (`{ id, tasks }`)
and `remainingDuration.json` (`{ id, tasks, timeBlocks }`), result number or `null`.

## 19. Default reminder (W17, AP29)

New fields in `settings` (DATA-MODEL): `defaultReminderAllDayMin` (default 1440) for deadlines without
a time and `defaultReminderTimedMin` (default 60) for deadlines with a time. Allowed are −1
(**off**) and 0–40 320. For a value outside of that, `resolveSettings` uses the default (as in
§9). `null` is invalid, as in all settings.

**`defaultReminderOffset(settings, deadlineDate, deadlineTime) → minutes | none`**

- `deadlineDate` = `null` → none.
- `deadlineTime` = `null` → `defaultReminderAllDayMin`, otherwise `defaultReminderTimedMin`.
- Value −1 → none.

The result is the `offsetMin` of a reminder of kind `beforeDeadline`. For a deadline without
a time, the offset counts as always from `defaultReminderTime` (§3). So 1440 means “the
day before at 09:00”.

When a task gets the default reminder is decided by the UI (UI-GUIDE “Requirements for
AP29”). `completeTask`, `duplicateTask`, `instantiateTemplate` and `computeNotifications` stay
unchanged.

Test cases: `defaultReminderOffset.json`, input `{ settings, deadlineDate, deadlineTime }`;
`settings` as for `resolveSettings` (`null` or abbreviated), the test helper resolves it with
`resolveSettings`. In addition, new cases in `resolveSettings.json` and `parseRecord.json` with „(W17)“
in the name. The expected results of all `resolveSettings` cases now contain both fields.

## 20. Counts per folder: `folderCounts(data, today) → counts` (W19, AP29)

Number of open tasks next to the Inbox and each project (sidebars, tab „Projekte“).

- Counted are visible tasks without a parent task that have started on day `today`
  (§16). Subtasks are not counted.
- Key `inbox` for tasks with `projectId: null` or an unknown or deleted project
  (like `inboxView`; the number equals the length of `inboxView`). Otherwise the key is the
  project id; archived projects are counted, the navigation hides them.
- Folders with 0 are missing from the result. The UI shows no number there.

Test cases: `folderCounts.json`, input `{ today, tasks, projects }`, result object
`{ key: number }`. The order of the keys does not matter.

## 21. Checked-off blocks (W25, AP32)

A single time block can be checked off without the task being completed (user). New
optional field `timeBlock.doneAt` (DATA-MODEL): instant of checking off or `null`.

- **Reading (`parseRecord`):** `doneAt` may be missing or `null` (exception to the rule “`null` in
  an optional field → invalid”, like `startDate`). If it is missing, it is `null` in the result. A
  text that is not a real instant, or another type → invalid. `mergeRecord` writes the
  field like any known field.
- **Reminders (`computeNotifications`, §3):** `beforeBlock` creates no entry for a checked-off
  block.
- **Filter (`filterView`, §11):** For `scheduled`, a checked-off block does not count. A
  task whose only future block is checked off therefore counts as not scheduled.
- **Unchanged:**
  - `remainingDuration` (§18): Checked-off blocks still count, because the time has been
    used.
  - `dayView`, `dayLoad`, deletion groups, Trash and purge treat checked-off blocks like all
    others.
  - `completeTask` and `reopenTask` do not change `doneAt`. Checking off all blocks does not
    complete the task.

Test cases: new cases with „(W25)“ in the name in `parseRecord.json`, `notifications.json` and
`filterView.json`. In older cases `doneAt` is missing; it is `null` there (filling in per
§8).
