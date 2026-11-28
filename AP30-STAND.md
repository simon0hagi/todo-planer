# AP30 – Stand

Zweig `worktree-agent-a9a36afe5fe44c48b`, Basis `216a354` (Worktree stand vorher auf 7621842, sauber, zurückgesetzt).

## Fertig
- Website W21: `FolderIcon` (app/ui/Icon.tsx) überall statt Farbpunkt; Ablage mit Ring-Knopf, Schrift 16/14/14/12, Griff nur bei Hover/Fokus
- Website W20: Ziehen/Klick auf freier Fläche → Editor mit „Zeitblock: …“; Speichern = ein Schreibvorgang, „Eingeplant“
- Website W23: Kacheln (useTileLayout + placeTiles/tileColumnCount), feste Verteilung beim Ziehen
- Website Version 1.5.0; Tests: create.test.ts, PlannerCreate.test.tsx, PlannerTrayRing.test.tsx, BoardTiles.test.tsx

## Als Nächstes
- Android: W18 Kanäle + Erinnerungstexte, W21, W23, Version 1.6.0
- volle Testläufe, Sichtprüfung

## Offene Fragen / Entscheidungen
- Projektauswahl im Web-Editor bleibt natives `<select>`; das Ordner-Symbol des gewählten Projekts steht im Feld
- Ordner-Symbol 16 px, in Nebenangaben-Zeilen 14 px (wie die anderen Symbole dort), im Projektkopf 20 px (wie das Eingangssymbol)
- Ziehen beim Anlegen: Beginn abgerundet, Ende aufgerundet auf 15 min (beide berührten Felder gehören dazu)
