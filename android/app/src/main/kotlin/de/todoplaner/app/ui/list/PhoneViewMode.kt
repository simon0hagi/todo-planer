package de.todoplaner.app.ui.list

import de.todoplaner.core.model.ViewMode

/*
 * Liste/Board am Handy getrennt (W23, UI-LEITFADEN „Vorgaben für AP30“): Unter 600 dp merkt sich
 * das Gerät die Ansicht je Projekt in `DevicePrefs` `board_view_mode_phone` (Einträge
 * `<projectId>=list|board`) und lässt `project.viewMode` unberührt. Ab 600 dp gilt und schreibt die
 * App wie bisher `project.viewMode`.
 */

private const val LIST = "list"
private const val BOARD = "board"

private fun ViewMode.token(): String = if (this == ViewMode.BOARD) BOARD else LIST

/** Lokaler Eintrag für [projectId]; `null`, wenn es keinen (gültigen) gibt. */
fun phoneViewMode(entries: Set<String>, projectId: String): ViewMode? {
    val value = entries.firstOrNull { it.substringBefore('=') == projectId && it.contains('=') }?.substringAfter('=')
    return when (value) {
        LIST -> ViewMode.LIST
        BOARD -> ViewMode.BOARD
        else -> null
    }
}

/** [entries] mit [mode] für [projectId]; ein älterer Eintrag desselben Projekts entfällt. */
fun withPhoneViewMode(entries: Set<String>, projectId: String, mode: ViewMode): Set<String> =
    entries.filterTo(LinkedHashSet()) { it.substringBefore('=') != projectId } + "$projectId=${mode.token()}"

/** Angezeigte Ansicht: breit `project.viewMode`, am Handy der lokale Eintrag, ohne ihn `project.viewMode`. */
fun effectiveViewMode(projectMode: ViewMode, entries: Set<String>, projectId: String, wide: Boolean): ViewMode =
    if (wide) projectMode else phoneViewMode(entries, projectId) ?: projectMode
