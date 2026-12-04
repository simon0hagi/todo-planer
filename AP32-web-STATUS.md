# AP32 web – status

Branch `worktree-agent-af49874a1a11fb109`, base `67168d7` (the worktree was on d09fe53 with a clean
status and was reset to 67168d7).

## Done
- W25 contract: `timeBlock.doneAt` in model, codec (missing → `null`), filter (`scheduled`),
  notifications (`beforeBlock`); test fill and parseRecord adapter fill `doneAt: null` per LOGIC §8.
  The 8 (W25) vector cases pass.
- Follow-up fixes: reminder offsets in weeks („1 Woche vorher“ / "1 week before"), board section menu
  „Nach vorne / Nach hinten“ ("Move forward / Move back").
- W24 missed tasks in the tray (hint, count, new block length, search), W25 circle / menu entry /
  look / snackbar with Undo, W27 origin line and screen-reader text.
- Circle only on blocks at least 72 px wide (narrow overlapping blocks keep the title width);
  two-line title clamp fixed (a `block` class cancelled `line-clamp-2`).
- Tests: `planner/logic/ap32.test.ts`, `planner/PlannerAp32.test.tsx`, board and format tests.
- Website 1.7.0.
- Typecheck, lint, build green; server tests 88 passed; web 1311 of 1312 passed in the full run
  under load (the one failure, a board shortcut focus step in `Shortcuts.test.tsx`, passes alone).
- Visual check in German and English (headless Chrome, local dev server), screenshots in the
  scratchpad folder `shots-ap32-web`.
- Clean-up: unpaired, dev server, Vite and Chrome stopped, key and data files deleted.

## Next
- none

## Open questions
- none
