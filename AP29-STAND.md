# AP29 – Stand

Zweig `worktree-agent-a208112e746ed02dd`, Basis `35bd0a4` (Worktree war auf `7621842`, bei sauberem Stand auf `35bd0a4` gesetzt).

## Fertig
- Web-Kernlogik (LOGIK 18–20) + Adapter; alle Testfälle grün.
- Android-Kernlogik (`Duration.kt`, `Notifications.kt`, `Views.kt`, Codec, `Records.kt`) + VectorRunner; grün.
- Web-Oberfläche: Dauer-Feld als Text mit Summen-Platzhalter, wirksame Dauer in Zeilen, Planer mit
  `remainingDuration`, 3-Tage-Schritt 1 Tag, Standard-Erinnerung im Editor (`editor/defaultReminder.ts`),
  Einstellungen (zwei Auswahlfelder), Zähler in der Seitenleiste, Version 1.4.0.
  Web: 1203 Tests grün, typecheck, lint, build grün.

## Als Nächstes
- Android-Oberfläche (Editor, Schnelleingabe, Teilen an, Menüs, Planer, Board, Einstellungen, Zähler, 3-Tage-Schritt)
- Android-Version 1.5.0, Tests, Build
- Sichtprüfung

## Offene Fragen / Übersprungen
- keine
