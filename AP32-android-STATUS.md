# AP32 android – status

Branch `worktree-agent-a0efbc8114619fe0a`, base `67168d7` (worktree was on `d09fe53`, clean; reset to the base).

## Done
- core: `TimeBlock.doneAt`, codec (read optional/null, always written), `computeNotifications` and
  `filterView` skip checked-off blocks. The 8 „(W25)“ vectors pass (core 519 tests green).
- Vector test helper: fills `doneAt: null` for abbreviated time blocks and in expected
  `parseRecord`/`mergeRecord` records (LOGIC §8/§21; required, otherwise the old case „Zeitblock“
  and the new „doneAt fehlt“ contradict each other with identical input).

## Next
- W24 missed tasks (PlannerLogic, tray hint), W25 UI (circle, menu, snackbar, alarm), W27 origin line,
  reminder weeks, board section menu, strings en/de, version 1.8.0, tests, visual check.

## Open questions
- none yet
