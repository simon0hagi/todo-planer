# AP26 – Stand (Tablet-Aufbau und Schnelleingabe, nur Android)

Zweig `worktree-agent-ae7ffe1a4b593fc89`, Basis `35c609c` (Worktree stand vorher auf `c131af3`,
sauber, per `git reset --hard 35c609c` umgesetzt).

**Umsetzung, Tests und Sichtprüfung abgeschlossen.** Emulator aufgeräumt (`wm size reset`,
`wm density reset`, `adb emu kill`).

## Fertig
- Version 1.2.0 / 10200 in `android/app/build.gradle.kts` (in den Einstellungen sichtbar geprüft)
- `ui/AppLayout.kt`: `navLayoutFor` (unter 600 untere Leiste, 600–839 Rail, ab 840 Seitenleiste),
  `editorPaneWidthDp`, `targetIsTab`, `LocalNavLayout`, `showsBackArrow()`
- `ui/sidebar/`: `buildSidebar` (Ansichten, Filter, Projekte, Labels; Zähler Eingang/Heute über
  `inboxView`/`todayView`), `AppSidebar` (280 dp, Fläche wie Website, „+“ legt an wie unter „Mehr“,
  unten Einstellungen + Sync-Symbol)
- `ui/AppRoot.kt`: drei Aufbauten; Seitenleisten-Ziele ohne Übergang; „Mehr“ mit Seitenleiste → Heute;
  Schnelleingabe-Host über ganzer Breite bzw. nur über dem Inhaltsbereich
- `ui/editor/TaskDraftLogic.kt`: `presetDraft` und `buildTaskRecords` aus `EditorViewModel`
  herausgelöst (gemeinsamer Weg für Editor und Schnelleingabe); `EditorRoute.quickDraft` übergibt
  Eingaben an den vollen Editor
- `ui/quickadd/`: `QuickAddViewModel` + `QuickAddLogic`, Leiste mit Titel, Chips (+, Projekt, Datum,
  Priorität, Erinnerung), Senden-Knopf; Container-Transform 200 ms, Kurve emphasized
- Korrekturen nach der Sichtprüfung: Leiste lag teils hinter der Tastatur (Insets wurden verbraucht),
  „Eingang“-Chip nicht mehr in Akzentfarbe, App-Name der Seitenleiste im dunklen Design lesbar

## Tests
- Android: 843 Tests, 0 Fehler (vorher 821, neu 22: `AppLayoutTest` 5, `SidebarModelTest` 5,
  `QuickAddTest` 12)
- Server `npm test`: 88/88

## Sichtprüfung (Emulator `zk-test`, Screenshots in `scratchpad/shots-ap26/`)
- Telefon: `01`–`03` Schnelleingabe, Tastatur offen, Senden leert Titel und bleibt offen;
  `04` Datum-Menü, `06` Projekt-Menü mit Abschnitten, `07` gewähltes Projekt, `08` „+“ übergibt
  Titel/Datum/Projekt an den Editor
- Tablet quer (1280 dp): `10` Seitenleiste hell, `11` hell mit Editor rechts, `12` dunkel mit Editor,
  `13` Schnelleingabe nur über dem Inhalt (Senden per Enter erhöht „Heute“ 19 → 20)
- Tablet hoch (800 dp): `14` Rail, `15` Schnelleingabe über die ganze Breite
- TalkBack-Texte per uiautomator: „Heute, 19 Aufgaben“, „Datum: Heute“, „Aufgabe hinzufügen“,
  „Hauptnavigation“
- Animation: `17-animation-frames-phone2.png` (aus `qa-phone-open2.mp4`): bei 0 ms wird das „+“
  breiter, bei ~100 ms ist der Container halb gewachsen (Mischfarbe, Abdunklung halb), bei ~220 ms
  fertig. Der Encoder des Emulators liefert nur wenige Zwischenbilder.

## Offene Fragen / Entscheidungen zum Melden
- Abschnittsmenü „Neue Aufgabe“ und Board-Spalten-„+“ öffnen ebenfalls die Schnelleingabe (mit
  Abschnitt), ohne Transform. „Unteraufgabe hinzufügen“ bleibt beim Editor.
- Mit Seitenleiste: kein Zurück-Pfeil in den Kopfzeilen und kein Sync-Symbol oben in Heute/Eingang
  (steht unten in der Leiste); das System-Zurück funktioniert weiter.
- Editorbreite neben der Liste jetzt 45 % des Platzes neben der Seitenleiste (320–560 dp) statt
  42 % der Fensterbreite.
- Schnelleingabe hat genau eine Erinnerung; Entfernen des Datums löscht eine relative Erinnerung.
- Mit offener Tastatur schrumpft die Seitenleiste auf den Platz darüber (sie scrollt).
- Während Bildschirmaufnahme lief die Leiste der Tastatur ein bis zwei Bilder hinterher; ohne
  Aufnahme nicht beobachtet. Auf echten Geräten ungeprüft.
