package de.todoplaner.app.notify

import de.todoplaner.app.T0
import de.todoplaner.core.model.Completion
import de.todoplaner.core.model.Reminder
import de.todoplaner.core.model.ReminderKind
import de.todoplaner.core.model.TimeBlock
import java.time.Instant

fun absoluteReminder(id: String, taskId: String, at: Instant, deleted: Boolean = false) =
    Reminder(id = id, createdAt = T0, updatedAt = T0, deleted = deleted, taskId = taskId, kind = ReminderKind.ABSOLUTE, at = at)

fun deadlineReminder(id: String, taskId: String, offsetMin: Int) =
    Reminder(id = id, createdAt = T0, updatedAt = T0, taskId = taskId, kind = ReminderKind.BEFORE_DEADLINE, offsetMin = offsetMin)

fun blockReminder(id: String, taskId: String, offsetMin: Int) =
    Reminder(id = id, createdAt = T0, updatedAt = T0, taskId = taskId, kind = ReminderKind.BEFORE_BLOCK, offsetMin = offsetMin)

fun block(id: String, taskId: String, start: Instant, end: Instant, deleted: Boolean = false) =
    TimeBlock(id = id, createdAt = T0, updatedAt = T0, deleted = deleted, taskId = taskId, startAt = start, endAt = end)

fun completion(id: String, taskId: String, at: Instant) =
    Completion(id = id, createdAt = at, updatedAt = at, taskId = taskId, completedAt = at)
