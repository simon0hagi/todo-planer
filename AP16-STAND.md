# AP16 Vorlagen – Stand

## Fertig
- Web-Logik `web/src/core/template.ts` (templateFromProject, instantiateTemplate, tolerantes Lesen), Läufer, Rundlauf-Test
- Android-Logik `android/core/.../logic/Templates.kt`, Läufer, `TemplatesTest` (Rundlauf, tolerant)
- UI Web: „Als Vorlage speichern“ (Projektmenü, nicht bei archivierten), „Aus Vorlage anlegen“ (Projekte-Seite, Dialog „Neues Projekt“, Vorlagen-Menü), Abschnitt „Vorlagen“ in der Projekt-Verwaltung; 725 Web-Tests
- UI Android: „Als Vorlage speichern“ im Projektmenü, „Aus Vorlage anlegen“ (Projekte, Dialog „Projekt hinzufügen“ in Projekte und Mehr), Abschnitt „Vorlagen“ in der Projekt-Verwaltung; 662 Android-Tests
- Sync-Probe: Website speichert Vorlage → Emulator legt daraus „Umzug 2027“ an → gleiche Struktur in beiden Apps; entkoppelt, Server/Vite/Emulator beendet, Schlüssel- und Datendatei gelöscht

## Als Nächstes
- Abnahme durch den Orchestrator
