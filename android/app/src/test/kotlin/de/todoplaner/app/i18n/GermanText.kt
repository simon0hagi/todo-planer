package de.todoplaner.app.i18n

/**
 * Detector for German UI text (AP31): umlauts, ß, or a typical German word. Used by the tests that
 * check English resources, Kotlin sources and rendered English screens.
 */
object GermanText {
    private val umlaut = Regex("[äöüÄÖÜß]")

    // Words that only occur in German UI texts (English UI words like "Label", "Filter",
    // "Deadline", "Board", "Status" are deliberately missing).
    private val words = setOf(
        "Heute", "Morgen", "Gestern", "Eingang", "Planer", "Mehr", "Suche", "Einstellungen",
        "Aufgabe", "Aufgaben", "Unteraufgabe", "Unteraufgaben", "Projekt", "Projekte", "Abschnitt",
        "Erledigt", "Erledigen", "Papierkorb", "Vorlage", "Vorlagen", "Wiederholung", "Erinnerung",
        "Erinnerungen", "Dauer", "Einplanen", "Eingeplant", "Verschieben", "Sprache", "Darstellung",
        "Hell", "Dunkel", "Keine", "Kein", "Nichts", "Noch", "noch", "und", "oder", "mit", "ohne",
        "nicht", "Nicht", "der", "die", "das", "vorher", "Tage", "Tag", "Woche", "Wochen", "Uhr",
        "Uhrzeit", "Abbrechen", "Speichern", "Schließen", "Zurück", "Datum", "Beginn", "Alle",
        "alle", "Neue", "Neuer", "Gerät", "Koppeln", "Abgleich", "irgendeins", "Bearbeiten",
        "Wochentag", "Ablage", "Zeitblock", "Beispieldaten", "Benachrichtigungen", "Täglich",
        "Monatlich", "Jährlich", "Wöchentlich", "Werktags",
    )
    private val word = Regex("[A-Za-zÄÖÜäöüß]+")

    /** The first German hint in [text], or `null`. */
    fun find(text: String): String? =
        umlaut.find(text)?.value ?: word.findAll(text).map { it.value }.firstOrNull { it in words }
}
