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

## Als Nächstes

- W14 Einrücken per Ziehen/Menü (beide Apps).
- W7 Planer-Ablage (`planningCandidates`) und W10 Restzeit/Aufteilen (beide Apps).
- Versionen (Website 1.2.0, Android 1.3.0 / 10300), alle Prüfungen, Screenshots.

## Entscheidungen / offene Fragen

- Website schmal: untere Leiste bleibt „Heute · Eingang · Planer · Mehr“ (AP27 regelt nur Android-Handy
  und Rail); „Mehr“ der Website behält Erledigt und Papierkorb.
- Duplizieren im Editor speichert zuerst die Änderungen, dann wird kopiert (sonst gingen sie verloren).
- Erledigt/Papierkorb markieren in der Seitenleiste „Einstellungen“ als aktiv.
- Keine Hinweistexte gefunden, die auf Erledigt/Papierkorb in der Seitenleiste verweisen.
