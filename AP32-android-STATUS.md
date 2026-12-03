# AP32 android – status

Branch `worktree-agent-a0efbc8114619fe0a`, base `67168d7` (worktree was on `d09fe53`, clean; reset to the base).

## Done
- core: `TimeBlock.doneAt`, codec (read optional/null, always written), `computeNotifications` and
  `filterView` skip checked-off blocks. The 8 „(W25)“ vectors pass (core 519 tests green).
- Vector test helper: fills `doneAt: null` for abbreviated time blocks and in expected
  `parseRecord`/`mergeRecord` records (LOGIC §8/§21; required, otherwise the old case „Zeitblock“
  and the new „doneAt fehlt“ contradict each other with identical input).
- app (code written, build pending): W24 missed tasks (PlannerLogic `missedBlock`, tray hint,
  new block length), W25 circle/menu/undo (`TaskActions.toggleBlockDone`, UndoKind BLOCK_DONE /
  BLOCK_REOPENED), W27 origin line + screen-reader text, reminder weeks, board „Nach vorne/hinten“,
  strings en/de, version 1.8.0 (10800), tests (MissedTasksTest, Ap32BlockTest,
  PlannerAp32ScreenTest, ReminderAlarmsTest, OffsetFormatTest, ThemeColorsTest).

## Next
- full gradle run, fix, commit; visual check on the emulator (script `make-sample.js` in the scratchpad).

## Open questions
- none
