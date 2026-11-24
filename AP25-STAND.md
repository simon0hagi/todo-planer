# AP25 Sichtbar ab (W5) – Stand

Zweig `worktree-agent-a0b7b5979c137dac9`, Basis `0f72b64` (Worktree stand auf `c131af3`, sauber, auf
`0f72b64` zurückgesetzt).

## Fertig
- Web-Kernlogik: `startDate` in Modell, `parseRecord` (fehlt = `null`), `completeTask` (Start rückt mit),
  `todayView`/`upcomingView`/`inboxView(daten, heute)`/`filterView`; Testadapter; alle Aufrufer.
  Web-Tests 1005 grün (alle W5-Fälle).
- Web: Editor-Entwurf (`validation.ts`) mit `startDate` und Prüfung „Liegt nach der Deadline“;
  Planer-Ablage und Zähler, Eingang, Label-Ansicht filtern nicht gestartete Aufgaben.

## Als Nächstes
- Web: Editor-Feld „Sichtbar ab“, Zeile blass mit „ab …“ (TaskRow, Board), neue Tests.
- Android: Kernlogik, Oberfläche, Tests.
- Version 1.1.0, Sichtprüfung.

## Offene Fragen
- UI-LEITFADEN: Beispiel „ab Mo., 30.11.“ passt nicht zu „Datumsformat wie die Deadline in der Zeile“
  (relativ: „Montag“, „Mi., 2. Dez.“). Umgesetzt: Format der Deadline.
