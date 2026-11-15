package de.todoplaner.app.data

import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Label
import de.todoplaner.core.model.Project
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.Section
import de.todoplaner.core.model.Task
import de.todoplaner.core.model.TimeBlock
import de.todoplaner.core.repo.Repository
import java.time.LocalTime

/** Beispieldaten zum Ausprobieren (Schalter in den Einstellungen). */
object DemoData {
    fun build(clock: AppClock, newId: () -> String): List<Record> {
        val now = clock.now()
        val today = clock.today.value
        val zone = clock.zone()

        val work = Project(newId(), now, now, name = "Arbeit", color = "teal", sortOrder = 1024.0)
        val home = Project(newId(), now, now, name = "Zuhause", color = "orange", sortOrder = 2048.0)
        val planning = Section(newId(), now, now, projectId = work.id, name = "Planung", sortOrder = 1024.0)
        val followUp = Section(newId(), now, now, projectId = work.id, name = "Nachbereitung", sortOrder = 2048.0)
        val phone = Label(newId(), now, now, name = "Telefon", color = "blue")
        val shopping = Label(newId(), now, now, name = "Einkauf", color = "green")

        fun task(
            title: String,
            order: Double,
            project: Project? = null,
            section: Section? = null,
            parent: Task? = null,
            priority: Int = 4,
            daysFromToday: Long? = null,
            time: LocalTime? = null,
            labels: List<Label> = emptyList(),
            recurrence: Recurrence? = null,
            duration: Int? = null,
            description: String = "",
        ) = Task(
            id = newId(), createdAt = now, updatedAt = now, title = title, description = description,
            priority = priority, projectId = parent?.projectId ?: project?.id,
            sectionId = parent?.sectionId ?: section?.id, parentId = parent?.id,
            labelIds = labels.map { it.id }, deadlineDate = daysFromToday?.let { today.plusDays(it) },
            deadlineTime = time, durationMin = duration, recurrence = recurrence, sortOrder = order,
        )

        val report = task("Quartalsbericht abgeben", 1024.0, work, planning, priority = 1, daysFromToday = -1,
            description = "Zahlen aus der Tabelle übernehmen und an das Team schicken.")
        val meeting = task("Team-Besprechung vorbereiten", 2048.0, work, planning, priority = 2, daysFromToday = 0,
            time = LocalTime.of(14, 30), duration = 45)
        val agenda = task("Tagesordnung schreiben", 1024.0, parent = meeting)
        val slides = task("Folien prüfen", 2048.0, parent = meeting)
        val callBack = task("Kundin zurückrufen", 3072.0, work, followUp, priority = 3, daysFromToday = 1, labels = listOf(phone))
        val weekly = task("Wochenrückblick", 4096.0, work, null, daysFromToday = 4,
            recurrence = Recurrence(Freq.WEEKLY, 1, basis = RecurrenceBasis.DEADLINE))
        val groceries = task("Wocheneinkauf", 1024.0, home, priority = 3, daysFromToday = 0, labels = listOf(shopping))
        val milk = task("Milch", 1024.0, parent = groceries)
        val bread = task("Brot", 2048.0, parent = groceries)
        val plants = task("Pflanzen gießen", 2048.0, home, daysFromToday = 0,
            recurrence = Recurrence(Freq.DAILY, 2, basis = RecurrenceBasis.COMPLETION))
        val rent = task("Miete überweisen", 3072.0, home, priority = 2, daysFromToday = 12,
            recurrence = Recurrence(Freq.MONTHLY, 1, monthDay = today.plusDays(12).dayOfMonth, basis = RecurrenceBasis.DEADLINE))
        val idea = task("Idee für Urlaub notieren", 1024.0)
        val dentist = task("Zahnarzt anrufen", 2048.0, priority = 2, labels = listOf(phone), daysFromToday = 2)

        val block = TimeBlock(
            newId(), now, now, taskId = callBack.id,
            startAt = today.atTime(10, 0).atZone(zone).toInstant(),
            endAt = today.atTime(10, 30).atZone(zone).toInstant(),
        )
        val reminder = Reminder(newId(), now, now, taskId = meeting.id, kind = ReminderKind.BEFORE_DEADLINE, offsetMin = 30)

        return listOf(
            work, home, planning, followUp, phone, shopping,
            report, meeting, agenda, slides, callBack, weekly, groceries, milk, bread, plants, rent, idea, dentist,
            block, reminder,
        )
    }

    suspend fun insert(repository: Repository, clock: AppClock, newId: () -> String) {
        repository.write(build(clock, newId))
    }
}
