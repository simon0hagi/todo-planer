package de.todoplaner.app.notify

import de.todoplaner.app.BERLIN
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.core.model.DataSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime

class NotificationContentTest {
    private val today = LocalDate.of(2026, 11, 23)
    private val words = NotificationWords(
        dates = DateWords("Heute", "Morgen", "Gestern", java.util.Locale.GERMANY),
        deadline = "Deadline: %1\$s",
        block = "Zeitblock: %1\$s–%2\$s",
        inbox = "Eingang",
    )

    @Test
    fun `Deadline mit Uhrzeit und Projekt`() {
        val t = task("t1", title = "Steuer", projectId = "p1", deadline = today.plusDays(1)).copy(deadlineTime = LocalTime.of(14, 30))
        val data = DataSnapshot(tasks = listOf(t), projects = listOf(project("p1", name = "Haushalt")))
        val content = describeNotification(data, "r1", "t1", today, BERLIN, words)!!
        assertEquals("Steuer", content.title)
        assertEquals("Deadline: Morgen 14:30", content.text)
        assertEquals("Haushalt", content.subText)
    }

    @Test
    fun `Block-Erinnerung zeigt die Zeit des Blocks`() {
        val start = ZonedDateTime.of(today, LocalTime.of(15, 0), BERLIN).toInstant()
        val data = DataSnapshot(
            tasks = listOf(task("t1", deadline = today.plusDays(3))),
            timeBlocks = listOf(block("b1", "t1", start, start.plusSeconds(5400))),
        )
        val content = describeNotification(data, "r1:b1", "t1", today, BERLIN, words)!!
        assertEquals("Zeitblock: Heute 15:00–16:30", content.text)
        assertEquals("Eingang", content.subText)
    }

    @Test
    fun `Ohne Deadline und Block steht das Projekt im Text`() {
        val data = DataSnapshot(tasks = listOf(task("t1", projectId = "p1")), projects = listOf(project("p1", name = "Garten")))
        val content = describeNotification(data, "r1", "t1", today, BERLIN, words)!!
        assertEquals("Garten", content.text)
        assertNull(content.subText)
    }

    @Test
    fun `Geloeschter Block oder unbekanntes Projekt faellt zurueck`() {
        val start = ZonedDateTime.of(today, LocalTime.of(15, 0), BERLIN).toInstant()
        val data = DataSnapshot(
            tasks = listOf(task("t1", projectId = "weg")),
            timeBlocks = listOf(block("b1", "t1", start, start.plusSeconds(3600), deleted = true)),
        )
        val content = describeNotification(data, "r1:b1", "t1", today, BERLIN, words)!!
        assertEquals("Eingang", content.text)
    }

    @Test
    fun `Unbekannte oder geloeschte Aufgabe ergibt keinen Inhalt`() {
        assertNull(describeNotification(DataSnapshot(), "r1", "t1", today, BERLIN, words))
        val data = DataSnapshot(tasks = listOf(task("t1").copy(deleted = true)))
        assertNull(describeNotification(data, "r1", "t1", today, BERLIN, words))
    }
}
