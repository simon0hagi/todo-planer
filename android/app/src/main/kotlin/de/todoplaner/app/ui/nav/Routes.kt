package de.todoplaner.app.ui.nav

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable data object TodayRoute
@Serializable data object InboxRoute
@Serializable data object PlannerRoute
@Serializable data object MoreRoute

/** Tab „Projekte“ (AP27, W7): Ordnerliste mit Eingang zuerst. */
@Serializable data object FoldersRoute
@Serializable data object UpcomingRoute
@Serializable data object SearchRoute
@Serializable data object SettingsRoute
@Serializable data object ProjectsRoute
@Serializable data object LabelsRoute
@Serializable data object FiltersRoute
@Serializable data object CompletedRoute
@Serializable data object TrashRoute
@Serializable data class ProjectRoute(val id: String)
@Serializable data class LabelRoute(val id: String)
@Serializable data class FilterRoute(val id: String)

/**
 * Editor für eine bestehende ([taskId]) oder neue Aufgabe mit Vorbelegung aus der Ansicht.
 * [deadline] im Format `JJJJ-MM-TT`.
 */
@Serializable
data class EditorRoute(
    val taskId: String? = null,
    val projectId: String? = null,
    val sectionId: String? = null,
    val parentId: String? = null,
    val labelId: String? = null,
    val deadline: String? = null,
    /** Aus einem Filter mit genau einer Priorität (AP15). */
    val priority: Int? = null,
    /** Vorbelegter Titel und Beschreibung, z. B. aus „Teilen an“ (AP18). */
    val title: String? = null,
    val description: String? = null,
    /**
     * Eingaben aus der Schnelleingabe (AP26, „+“ für weitere Felder) als Entwurf
     * (`EditorDraftCodec`); gilt nur für eine neue Aufgabe und geht der Vorbelegung vor.
     */
    val quickDraft: String? = null,
    /** Titel beim Öffnen markiert, z. B. bei einer gerade angelegten Kopie (AP27, W9). */
    val selectTitle: Boolean = false,
    /** Unterscheidet mehrfaches Öffnen mit denselben Angaben (eigenes ViewModel je Öffnen). */
    val nonce: Long = 0,
) {
    /** Schlüssel für das ViewModel; eine neue Aufgabe bekommt bei jedem Öffnen eine eigene Nummer. */
    fun encode(): String = Json.encodeToString(serializer(), this)

    /** Schlüssel für das ViewModel, ohne die (bis zu 10 000 Zeichen langen) Texte; [nonce] trennt. */
    fun viewModelKey(): String = "editor-" + copy(title = null, description = null, quickDraft = null).encode()

    companion object {
        fun decode(text: String): EditorRoute? = runCatching { Json.decodeFromString(serializer(), text) }.getOrNull()
    }
}
