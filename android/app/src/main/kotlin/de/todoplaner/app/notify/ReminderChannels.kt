package de.todoplaner.app.notify

import android.app.NotificationManager

/*
 * Töne je Priorität (W18, UI-LEITFADEN „Vorgaben für AP30“): vier Kanäle in der Gruppe
 * „Erinnerungen“. Anfangs klingeln P1 und P2 mit Pop-up, P3 und P4 kommen stumm in die Leiste.
 * Danach entscheidet der Nutzer in den Android-Einstellungen; die App ändert bestehende Kanäle nie
 * (Android übernimmt die Wichtigkeit ohnehin nur beim ersten Anlegen). Reine Funktionen, auf der JVM
 * testbar.
 */

object ReminderChannels {
    /** Kanalgruppe „Erinnerungen“. */
    const val GROUP_ID = "reminder_group"

    /** Der frühere einzige Kanal; wird beim Start gelöscht. */
    const val LEGACY_CHANNEL_ID = "reminders"

    const val P1 = "reminders_p1"
    const val P2 = "reminders_p2"
    const val P3 = "reminders_p3"
    const val P4 = "reminders_p4"

    /** In Prioritätsreihenfolge, wie sie die Einstellungen zeigen. */
    val ALL: List<String> = listOf(P1, P2, P3, P4)

    /** Kanal zur Priorität der Aufgabe; unbekannt oder ungültig → P4. */
    fun forPriority(priority: Int?): String = when (priority) {
        1 -> P1
        2 -> P2
        3 -> P3
        else -> P4
    }

    /** Priorität (1–4) eines Kanals, für Namen und Zeilen der Einstellungen. */
    fun priorityOf(channelId: String): Int = ALL.indexOf(channelId).let { if (it < 0) 4 else it + 1 }

    /** Wichtigkeit beim ersten Anlegen: P1/P2 Ton und Pop-up, P3/P4 stumm in der Leiste. */
    fun initialImportance(channelId: String): Int = when (channelId) {
        P1, P2 -> NotificationManager.IMPORTANCE_HIGH
        else -> NotificationManager.IMPORTANCE_LOW
    }
}

/** Zustand eines Kanals, wie ihn die Einstellungen zeigen: „Ton“, „Stumm“ oder „Aus“. */
enum class ChannelState { SOUND, SILENT, OFF }

/**
 * Zustand zur Wichtigkeit eines Kanals: keine → „Aus“, minimal/niedrig → „Stumm“, ab Standard →
 * „Ton“. Ein noch nicht angelegter Kanal (`null`) zählt mit seiner Anfangs-Wichtigkeit.
 */
fun channelState(importance: Int?, channelId: String): ChannelState {
    val value = importance ?: ReminderChannels.initialImportance(channelId)
    return when {
        value == NotificationManager.IMPORTANCE_NONE -> ChannelState.OFF
        value == NotificationManager.IMPORTANCE_UNSPECIFIED -> ChannelState.SOUND
        value < NotificationManager.IMPORTANCE_DEFAULT -> ChannelState.SILENT
        else -> ChannelState.SOUND
    }
}

/**
 * Darf die App überhaupt Erinnerungen zeigen? Nein, wenn die App-Benachrichtigungen aus sind oder
 * alle vier Kanäle aus sind. Ein einzelner ausgeschalteter Kanal ist eine Entscheidung des Nutzers.
 */
fun remindersPossible(appEnabled: Boolean, states: Collection<ChannelState>): Boolean =
    appEnabled && (states.isEmpty() || states.any { it != ChannelState.OFF })
