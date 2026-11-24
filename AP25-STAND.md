# AP25 Sichtbar ab (W5) – Stand

Zweig `worktree-agent-a0b7b5979c137dac9`, Basis `0f72b64` (Worktree stand auf `c131af3`, sauber, auf
`0f72b64` zurückgesetzt).

## Fertig
- Web: Kernlogik, Editor-Feld „Sichtbar ab“ mit Prüfung, Zeile/Board blass mit „ab …“, Planer-Ablage,
  Zähler, Eingang, Label; neue Tests (`web/src/features/tasks/startDate.test.tsx`). Web 1016 grün.
- Android: Kernlogik (Vektoren grün), Listen, Board, Editor (Chip + Dialog), Planer-Ablage, Zähler;
  neue Tests (`android/app/src/test/.../ui/VisibleFromTest.kt`).
- Version 1.1.0 (Web `package.json`/Lock, Android 10100).

## Als Nächstes
- Android-Gesamtlauf `test :app:assembleDebug` prüfen.
- Web build/lint, Sichtprüfung Web und Android.

## Offene Fragen
- UI-LEITFADEN: Beispiel „ab Mo., 30.11.“ passt nicht zu „Datumsformat wie die Deadline in der Zeile“
  (relativ: „Montag“, „Mi., 2. Dez.“). Umgesetzt: Format der Deadline.
- Android: „Sichtbar ab“ ist ein Chip direkt hinter dem Deadline-Chip (der Editor hat Chips statt
  Feldern untereinander); Fehler und Hinweis stehen unter der Chip-Reihe.
