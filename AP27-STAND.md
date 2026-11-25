# AP27 – Stand

Zweig `worktree-agent-a3f3a2fbd6b426a1f`, Basis `fdfecf4` (der Worktree stand anfangs auf `c131af3`
und wurde mit `git reset --hard fdfecf4` auf die vorgegebene Basis gesetzt).

## Fertig

- Kern `duplicateTask` (LOGIK 17) in Website und Android, Testfälle `duplicateTask.json` angemeldet.
- W12 Strg/⌘+Enter im Editor (Website: Modal-Kürzel, Hinweis am Knopf, Kürzel-Übersicht; Android:
  Hardware-Tastatur, getippter Unteraufgaben-Text wird übernommen).
- W13 Beschreibungsauszug (reine Funktion je App, Listen, Erledigt, Board).
- W8 Erledigt/Papierkorb aus den Seitenleisten entfernt, Abschnitt „Erledigt und Papierkorb“ oben in
  den Einstellungen (beide Apps); Android-Handy weiter unter „Mehr“.
- W7 Navigation: Eingang als erster Eintrag unter „Projekte“ (Website-Seitenleiste, Android-
  Seitenleiste), oben Heute · Demnächst · Planer · Suche; Android-Leiste/Rail Heute · Projekte ·
  Planer · Mehr mit Ordnerliste; „Mehr“ ohne Projekte; Eingang-Kopf mit Symbol.
- W9 Duplizieren: Menüs (Listen, Suche, Board, Editor), Website-Kürzel `c`, Editor der Kopie mit
  markiertem Titel, Rückgängig.
- W11 Board-Unteraufgaben aufklappen (beide Apps).
- W14 Unteraufgabe/Hauptaufgabe: Ziehen nach rechts/links (32 px/dp) und Menü „Unteraufgabe von …“ /
  „Zur Hauptaufgabe machen“ in Listen mit eigener Reihenfolge (beide Apps), mit Rückgängig.
- W7 Planer-Ablage: `planningCandidates` neu (alle Ordner, Unteraufgaben eingerückt bzw. mit Vorsatz,
  Sortierung Deadline/Priorität je Gerät gemerkt, Ordner in der Zeile) in beiden Apps.
- W10 Restzeit („noch 3 h“), neuer Block = Restzeit, Block-Menü „Aufteilen …“ mit Dialog und
  Rückgängig (beide Apps).
- Versionen: Website 1.2.0, Android 1.3.0 / 10300.
- Prüfungen: Website typecheck/lint/build grün, 1070 Tests (1 bekannter Wackel-Test, einzeln grün);
  Android `test :app:assembleDebug` grün, 881 Tests; Server 88 Tests grün.
- Screenshots beider Apps (Scratchpad `shots-ap27`).

## Als Nächstes

- Nichts offen; Übergabe an den Orchestrator.

## Entscheidungen / offene Fragen

- Website schmal: untere Leiste bleibt „Heute · Eingang · Planer · Mehr“ (AP27 regelt nur Android-Handy
  und Rail); „Mehr“ der Website behält Erledigt und Papierkorb.
- Duplizieren im Editor speichert zuerst die Änderungen, dann wird kopiert (sonst gingen sie verloren).
- Erledigt/Papierkorb markieren in der Seitenleiste „Einstellungen“ als aktiv.
- Keine Hinweistexte gefunden, die auf Erledigt/Papierkorb in der Seitenleiste verweisen.
- W14: Einrücken hängt die Aufgabe ans Ende der Unteraufgaben der neuen Elternaufgabe (übernimmt
  Projekt und Abschnitt); Ausrücken setzt sie direkt hinter die frühere Elternaufgabe. Nur in Listen
  mit eigener Reihenfolge; Website ohne Tab/Shift+Tab (Konflikt mit Fokus-Navigation).
- W7-Ablage, Sortierung „Deadline“: Gleichstand nach Priorität, Ordner, sortOrder, id; Unteraufgaben
  unter ihrer Elternaufgabe werden innerhalb der Gruppe gleich sortiert. Android merkt die Wahl in
  `DevicePrefs` (bisher merkte Android keine Sortierwahl).
- W10 wörtlich nach Vorgabe: Hat die Aufgabe schon `durationMin`, bleibt es beim Aufteilen; ist die
  Summe der Blöcke danach noch ≥ `durationMin`, erscheint kein Rest in der Ablage. Website-Dialog mit
  Auswahlfeld, Android mit „Kürzer“/„Länger“.
