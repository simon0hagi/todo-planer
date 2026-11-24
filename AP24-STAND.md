# AP24 – Stand

Zweig `worktree-agent-a30c5323ee0eeb1b4` (Basis `0947007`).

## Fertig
- Website W1: `SyncIndicator` ist eine Schaltfläche (Tests `web/src/app/SyncIndicator.test.tsx`,
  `web/src/sync/syncIndicator.integration.test.tsx`). Version 1.0.1.
- Android W1 (`SyncIndicator` in `ui/AppRoot.kt`), W2 (`navTransition`, NavHost-Übergänge),
  W4 (adaptives Symbol `mipmap-anydpi/ic_launcher*.xml`), Version 1.0.1 / 10001.
  Tests `SyncIndicatorTest`, `NavTransitionTest`, `LauncherIconTest`.
- Prüfungen: Web 991 Tests, typecheck, lint, build grün; Android 799 Tests + assembleDebug grün;
  Server 88 grün.
- Sichtprüfung Website (headless Chrome) und Android (Emulator zk-test) erledigt, beide entkoppelt,
  Server/Vite/Emulator beendet, Schlüssel- und Datendatei gelöscht.

## Als Nächstes
- Abnahme durch den Orchestrator.

## Offene Fragen
- Tooltip auf Android: umgesetzt als Material-Tooltip (langes Drücken) „Jetzt abgleichen“.
- Emulator (Debug-Build): beim Wechsel auf Heute/Eingang ein einzelner langer Frame (~350–400 ms).
