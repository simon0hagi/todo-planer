# AP29 – Stand

Zweig `worktree-agent-a208112e746ed02dd`, Basis `35bd0a4` (Worktree war auf `7621842`, bei sauberem Stand auf `35bd0a4` gesetzt).

## Fertig
- Web-Kernlogik (LOGIK 18–20) + Adapter; alle Testfälle grün.
- Android-Kernlogik (`Duration.kt`, `Notifications.kt`, `Views.kt`, Codec, `Records.kt`) + VectorRunner; grün.
- Web-Oberfläche: Dauer-Feld als Text mit Summen-Platzhalter, wirksame Dauer in Zeilen, Planer mit
  `remainingDuration`, 3-Tage-Schritt 1 Tag, Standard-Erinnerung im Editor (`editor/defaultReminder.ts`),
  Einstellungen (zwei Auswahlfelder), Zähler in der Seitenleiste, Version 1.4.0.
  Web: 1203 Tests grün, typecheck, lint, build grün.
- Android-Oberfläche: Planer (`remainingDuration`, 3-Tage-Schritt 1 Tag), Dauer-Dialog als Text
  (`DurationInput.kt`, Summe als Platzhalter/Chip), Standard-Erinnerung in Editor, Schnelleingabe und
  Listenmenü (`DefaultReminder.kt`, `domain/DefaultReminderRule.kt`, `TaskActions.setDeadline`),
  Einstellungen (zwei Auswahlmenüs), Zähler (Seitenleiste Tablet, Tab „Projekte“, Projektverwaltung),
  Version 1.5.0 / 10500, Tests `Ap29Test.kt`.

## Als Nächstes
- Android-Tests + `:app:assembleDebug` grün bekommen, committen
- Server-Tests als Kontrolle
- Sichtprüfung Web und Android

## Offene Fragen / Übersprungen
- AP25-Festlegung „Projekt zählt alle offenen Aufgaben“ widerspricht LOGIK 20 (nur gestartete
  Hauptaufgaben); dem Vertrag gefolgt, Tests angepasst.
