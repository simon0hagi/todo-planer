# AP32 web – status

Branch `worktree-agent-af49874a1a11fb109`, base `67168d7` (the worktree was on d09fe53 with a clean
status and was reset to 67168d7).

## Done
- W25 contract: `timeBlock.doneAt` in model, codec (missing → `null`), filter (`scheduled`),
  notifications (`beforeBlock`); test fill and parseRecord adapter fill `doneAt: null` per LOGIC §8.
  All 1275 tests green, including the 8 (W25) vector cases.

## Next
- W25 UI (circle, menu, look, snackbar), W24 tray, W27 origin line, follow-up fixes, version 1.7.0,
  visual check.

## Open questions
- none yet
