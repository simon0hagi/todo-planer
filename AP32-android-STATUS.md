# AP32 android – status

Branch `worktree-agent-a0efbc8114619fe0a`, base `67168d7` (worktree was on `d09fe53`, clean; reset to the base).

## Done
- core: `TimeBlock.doneAt`, codec (read optional/null, always written), `computeNotifications` and
  `filterView` skip checked-off blocks. The 8 „(W25)“ vectors pass.
- Vector test helper: fills `doneAt: null` for abbreviated time blocks and in expected
  `parseRecord`/`mergeRecord` records (LOGIC §8/§21; required, otherwise the old case „Zeitblock“
  and the new „doneAt fehlt“ contradict each other with identical input).
- app: W24 missed tasks (PlannerLogic `missedBlock`, tray hint, new block length), W25
  circle/menu/undo (`TaskActions.toggleBlockDone`, UndoKind BLOCK_DONE / BLOCK_REOPENED), W27 origin
  line + screen-reader text, reminder weeks, board „Nach vorne/hinten“, strings en/de,
  version 1.8.0 (10800), tests (MissedTasksTest, Ap32BlockTest, PlannerAp32ScreenTest,
  ReminderAlarmsTest, OffsetFormatTest, EnglishFormatsTest, ThemeColorsTest).
- Full check: `test :app:lintDebug :app:assembleDebug` green – core 519, data 83, app 482
  (1084 tests, 0 failures); server `npm test` 88/88.
- Visual check on `zk-test` (German and English, tablet once in English), upgrade 1.7.0 → 1.8.0
  with data and blocks kept, reminder alarm cancelled after checking off the block (no
  notification at the reminder time). Screenshots in the scratchpad `shots-ap32-android/`.
- Clean-up: unpaired, server stopped, data file deleted, app language back to System,
  `wm size/density reset`, emulator stopped.

## Next
- nothing

## Open questions
- DATA-MODEL names „website 1.5.1 / Android 1.6.1“ for `doneAt`, the requirements 1.7.0 / 1.8.0.
- Tray on the tablet: the narrow tray cuts the secondary line („missed: Wed 2 Dec“ without the time).
