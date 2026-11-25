# AP25 Sichtbar ab (W5) – Stand

Zweig `worktree-agent-a0b7b5979c137dac9`, Basis `0f72b64` (Worktree stand auf `c131af3`, sauber, auf
`0f72b64` zurückgesetzt).

## Fertig
- Web: Kernlogik, Editor-Feld „Sichtbar ab“ mit Prüfung, Zeile/Board blass mit „ab …“, Planer-Ablage,
  Zähler, Eingang, Label; neue Tests (`web/src/features/tasks/startDate.test.tsx`). Web 1016 grün,
  Typecheck, Lint, Build grün.
- Android: Kernlogik (Vektoren grün), Listen, Board, Editor (Chip + Dialog), Planer-Ablage, Zähler;
  neue Tests (`android/app/src/test/.../ui/VisibleFromTest.kt`). `test :app:assembleDebug` grün
  (821 Tests: app 318, core 420, data 83).
- Server: 88/88 grün (unverändert).
- Version 1.1.0 (Web `package.json`/Lock, Android 10100; in der App sichtbar „Version 1.1.0 / Build 10100“).
- Sichtprüfung Web (headless Chrome, breit und 390 px) und Android (Emulator `zk-test`, Debug-APK),
  beide mit lokalem Testserver gekoppelt. `startDate` kommt in beide Richtungen per Abgleich an
  (Web → Android: „Sichtbar ab Montag, 30. November“; Android → Web: „ab Morgen“).
- Aufgeräumt: beide Apps entkoppelt, Server/Vite/Chrome beendet, Schlüssel- und Datendatei gelöscht,
  Emulator beendet.

## Als Nächstes
- Nichts offen im Arbeitspaket; Übergabe an den Orchestrator.

## Offene Fragen
- UI-LEITFADEN: Beispiel „ab Mo., 30.11.“ passt nicht zu „Datumsformat wie die Deadline in der Zeile“
  (relativ: „Montag“, „Mi., 2. Dez.“). Umgesetzt: Format der Deadline.
- Android: „Sichtbar ab“ ist ein Chip direkt hinter dem Deadline-Chip (der Editor hat Chips statt
  Feldern untereinander); Fehler und Hinweis stehen unter der Chip-Reihe.
- Vorgaben sagen nichts zur Suche in der Planer-Ablage: umgesetzt wie die Ablage (nicht gestartete fehlen).
- Projektzähler zählen weiter alle offenen Aufgaben (das Projekt zeigt sie ja blass); Eingang- und
  Labelzähler nur gestartete.
- Der Emulator hatte Altdaten früherer Arbeitspakete (u. a. zwei weitere Projekte „Haushalt“); sie
  wurden beim Koppeln auf den Testserver gemischt, der danach gelöscht wurde.
- Chrome-Profil `scratchpad/chrome-ap25` nicht gelöscht (bräuchte `rm -rf`); die Website wurde vorher
  entkoppelt.
