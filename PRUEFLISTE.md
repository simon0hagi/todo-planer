# Prüfliste für echte Geräte (Version 1.0.0)

Nach der Einrichtung aus [ANLEITUNG.md](ANLEITUNG.md). Geräte: **L** = Laptop mit Firefox,
**P** = Pixel 8, **T** = Galaxy Tab S8. Hinter jeden Punkt „ok“ oder kurz, was passiert ist
(gern mit Screenshot). Ohne Sync-Schlüssel auf Screenshots.

Diese Punkte konnten vorher nur im Emulator, in Chromium oder in Firefox ohne Fenster geprüft
werden oder gar nicht.

## A. Server (Apps Script)

- [x] A1 „Einrichten“ fragt nach der Berechtigung für Trigger; danach steht unter **Trigger** genau ein `runDailyPurge`. → **ok (2026-11-24)**
- [x] A2 „Jetzt aufräumen“ meldet „… Zeilen entfernt. Aufgeräumt bis …“, unter **Ausführungen** kein Fehler. → **ok: „0 Zeilen entfernt. Aufgeräumt bis 2026-05-28…“**
- [ ] A3 Am Tag nach der Einrichtung: unter **Ausführungen** ein erfolgreicher Lauf `runDailyPurge` gegen 3 Uhr.

## B. Website (L)

- [x] B1 `Website-starten.cmd` baut, öffnet Firefox auf `http://localhost:4280`. → **ok**
- [x] B2 Koppeln mit Adresse und Schlüssel klappt. Damit ist geprüft, dass die Sicherheitsrichtlinie den echten Server durchlässt. → **ok**
- [x] B3 Firefox-Konsole (`Strg+Umschalt+K`) zeigt keine roten Meldungen „Content-Security-Policy“. → **ok für die Website; rote Meldungen nur von Erweiterungen (content.js, Autofill-Overlay) und eine blob:-Meldung von Firefox; Export funktioniert**
- [x] B4 Startskript-Fenster schließen, Firefox ganz beenden, neu starten, Lesezeichen öffnen: Die Website startet, Daten und Kopplung sind da. → **ok (2026-11-24)**
- [x] B5 Zweiter Doppelklick auf `Website-starten.cmd`, während das erste Fenster noch läuft: Es öffnet nur den Browser. → **ok (2026-11-24)**
- [x] B6 Kontrollkästchen und Optionsfelder (z. B. Suche → „Erledigte einbeziehen“, Einstellungen) sehen ordentlich aus, hell und dunkel. → **ok (2026-11-24)**
- [x] B7 Dunkles Design (Windows dunkel oder in den Einstellungen) in Heute, Planer, Board, Editor, Einstellungen: alles lesbar. → **ok (2026-11-24)**
- [x] B8 Erinnerung in 2 min anlegen, Tab im Hintergrund lassen: Benachrichtigung kommt, Klick öffnet die Aufgabe. → **ok (2026-11-24)**
- [x] B9 `Strg+K`, `?`, `q`, `g` dann `p` funktionieren; in Textfeldern lösen Buchstaben keine Kürzel aus. → **ok (2026-11-24)**

## C. Android-App (P und T)

- [x] C1 Installation über die APK ohne Fehler; Einstellungen zeigen „Version 1.0.0“ und „Build 10000“. (P, T) → **ok P und T**
- [x] C2 Koppeln per QR-Code von der Website. (P, T) → **ok P und T**
- [x] C3 Erinnerung in 5 min anlegen, App wegwischen, Bildschirm aus: Die Benachrichtigung kommt pünktlich (±1 min). (P, T) → **ok (2026-11-24)**
- [x] C4 Dasselbe nach **Neustart** des Geräts. (P, T) → **ok (2026-11-24)**
- [x] C5 Am Tab S8 mit Akkusparen aus ANLEITUNG Schritt 5, Gerät 30 min liegen lassen, Erinnerung: kommt pünktlich. Einmal auch **ohne** die Ausnahme probieren und notieren, wie spät. (T) → **ok (2026-11-24)**
- [x] C6 Benachrichtigung „Erledigt“ hakt die Aufgabe ab, sie ist kurz darauf auch auf L erledigt. „Später (1 h)“ meldet sich nach 1 h wieder. (P) → **ok (2026-11-24)**
- [x] C7 In **Chrome** eine Seite öffnen → Teilen → ToDo-Planer: Schnelleingabe mit Titel und Link, speichern legt die Aufgabe an. (P) → **ok (2026-11-24)**
- [x] C8 Planer am Handy: Aufgabe aus „Einplanen“ ins Raster ziehen; Rückgängig-Leiste verdeckt keine Zeile der Liste. (P) → **ok (2026-11-24)**
- [x] C9 Planer am Tablet quer: Wochenansicht, Ziehen klappt. (T) → **ok (2026-11-24)**
- [x] C10 Dunkles Design (Systemeinstellung) in Heute, Planer, Board, Editor, Einstellungen: alles lesbar; Abdunklung hinter Dialogen sichtbar. (P) → **ok (2026-11-24)**
- [x] C11 **TalkBack** an (Einstellungen → Bedienungshilfen): Heute-Liste vorlesen lassen, eine Aufgabe abhaken, Editor öffnen und speichern. Notieren, was nicht vorgelesen wird oder nicht erreichbar ist. (P) → **ok (2026-11-24)**

## D. Abgleich über alle Geräte

- [x] D1 Aufgabe auf L anlegen → erscheint auf P und T (App öffnen oder kurz warten). → **ok (2026-11-24)**
- [x] D2 Auf P ändern, auf T abhaken → auf allen drei derselbe Stand. → **ok (2026-11-24)**
- [x] D3 P im Flugmodus: Aufgabe anlegen und eine andere ändern; Flugmodus aus → beides kommt auf L an. → **ok (2026-11-24)**
- [x] D4 Dieselbe Aufgabe offline auf P und gleichzeitig auf L ändern: Danach haben alle Geräte dieselbe Fassung (die spätere gewinnt). → **ok (2026-11-24)**
- [x] D5 Projekt mit Aufgaben auf L löschen, auf T aus dem Papierkorb wiederherstellen → auf allen Geräten wieder vollständig. → **ok (2026-11-24)**
- [x] D6 Etwas in der Tabelle ansehen (nicht ändern): Das Blatt „Daten“ wächst mit den Aufgaben, Spalte `json` gefüllt. → **ok (2026-11-24)**

## E. Ergebnis

- Datum der Prüfung: 2026-11-24 (A3 folgt am 2026-11-25)
- Gefundene Fehler: keine. Wünsche zur Nachbesserung stehen in PLAN.md, Phase 4, „Nach dem Echttest“.
