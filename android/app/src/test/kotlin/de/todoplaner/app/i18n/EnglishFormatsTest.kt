package de.todoplaner.app.i18n

import android.app.Application
import android.content.res.Resources
import de.todoplaner.app.R
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.app.ui.format.OffsetWords
import de.todoplaner.app.ui.format.RecurrenceWords
import de.todoplaner.app.ui.format.describeRecurrence
import de.todoplaner.app.ui.format.formatAbsoluteDate
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.app.ui.format.formatLongDate
import de.todoplaner.app.ui.format.formatOffset
import de.todoplaner.app.ui.format.formatShortDate
import de.todoplaner.app.ui.planner.formatDayRange
import de.todoplaner.app.ui.planner.formatWeekdayShort
import de.todoplaner.core.model.Freq
import de.todoplaner.core.model.Recurrence
import de.todoplaner.core.model.RecurrenceBasis
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.time.LocalDate
import java.time.LocalTime
import java.util.Locale

/**
 * English formats (UI-GUIDE "Requirements for AP31"): British conventions, 24-hour clock, words
 * from the English resources. German planner formats stay as before.
 */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, qualifiers = "en-rGB")
class EnglishFormatsTest {
    private val res: Resources get() = RuntimeEnvironment.getApplication().resources
    private val today = LocalDate.of(2026, 11, 15) // Sunday
    private val locale = Locale.UK

    private fun dateWords() = DateWords(res.getString(R.string.date_today), res.getString(R.string.date_tomorrow), res.getString(R.string.date_yesterday), locale)

    private fun recurrenceWords() = RecurrenceWords(
        daily = res.getString(R.string.rec_daily),
        everyNDays = res.getString(R.string.rec_every_n_days),
        weekdays = res.getString(R.string.rec_weekdays),
        weekly = res.getString(R.string.rec_weekly),
        everyNWeeks = res.getString(R.string.rec_every_n_weeks),
        monthly = res.getString(R.string.rec_monthly),
        everyNMonths = res.getString(R.string.rec_every_n_months),
        yearly = res.getString(R.string.rec_yearly),
        everyNYears = res.getString(R.string.rec_every_n_years),
        onDay = res.getString(R.string.rec_on_day),
        fromCompletion = res.getString(R.string.rec_from_completion),
        locale = locale,
    )

    @Test
    fun `relative days and dates`() {
        val words = dateWords()
        assertEquals("Today", formatDeadline(today, null, today, words))
        assertEquals("Today 14:00", formatDeadline(today, LocalTime.of(14, 0), today, words))
        assertEquals("Tomorrow", formatDeadline(today.plusDays(1), null, today, words))
        assertEquals("Yesterday 09:30", formatDeadline(today.minusDays(1), LocalTime.of(9, 30), today, words))
        assertEquals("Wednesday", formatDeadline(LocalDate.of(2026, 11, 18), null, today, words))
        assertEquals("Wed 25 Nov", formatDeadline(LocalDate.of(2026, 11, 25), null, today, words))
        assertEquals("Tue 1 Dec 21:15", formatDeadline(LocalDate.of(2026, 12, 1), LocalTime.of(21, 15), today, words))
        assertEquals("18 Nov 2027", formatDeadline(LocalDate.of(2027, 11, 18), null, today, words))
    }

    @Test
    fun `short, absolute and long dates`() {
        assertEquals("Mon 30 Nov", formatShortDate(LocalDate.of(2026, 11, 30), today, locale))
        assertEquals("18 Nov 2027", formatShortDate(LocalDate.of(2027, 11, 18), today, locale))
        assertEquals("18 Nov 2026", formatAbsoluteDate(LocalDate.of(2026, 11, 18), locale))
        assertEquals("Monday 30 November", formatLongDate(LocalDate.of(2026, 11, 30), today, locale))
        assertEquals("Tuesday 30 November 2027", formatLongDate(LocalDate.of(2027, 11, 30), today, locale))
    }

    @Test
    fun `planner header and weekdays`() {
        assertEquals("Mon 16 Nov", formatDayRange(LocalDate.of(2026, 11, 16), LocalDate.of(2026, 11, 16), today, locale))
        assertEquals("16–18 Nov", formatDayRange(LocalDate.of(2026, 11, 16), LocalDate.of(2026, 11, 18), today, locale))
        assertEquals("30 Nov – 2 Dec", formatDayRange(LocalDate.of(2026, 11, 30), LocalDate.of(2026, 12, 2), today, locale))
        assertEquals("31 Dec 2026 – 2 Jan 2027", formatDayRange(LocalDate.of(2026, 12, 31), LocalDate.of(2027, 1, 2), today, locale))
        assertEquals("Mon", formatWeekdayShort(LocalDate.of(2026, 11, 16), locale))
    }

    @Test
    fun `German planner formats stay as before`() {
        val de = Locale.GERMANY
        assertEquals("16.–18. Nov.", formatDayRange(LocalDate.of(2026, 11, 16), LocalDate.of(2026, 11, 18), today, de))
        assertEquals("30. Nov. – 2. Dez.", formatDayRange(LocalDate.of(2026, 11, 30), LocalDate.of(2026, 12, 2), today, de))
        assertEquals("Mo., 16. Nov.", formatDayRange(LocalDate.of(2026, 11, 16), LocalDate.of(2026, 11, 16), today, de))
        assertEquals("Mo", formatWeekdayShort(LocalDate.of(2026, 11, 16), de))
    }

    @Test
    fun `reminder offsets`() {
        val words = OffsetWords(
            atTime = res.getString(R.string.reminder_offset_at_time),
            oneDay = res.getString(R.string.reminder_offset_one_day),
            days = res.getString(R.string.reminder_offset_days),
            before = res.getString(R.string.reminder_offset_before),
            oneWeek = res.getString(R.string.reminder_offset_one_week),
            weeks = res.getString(R.string.reminder_offset_weeks),
        )
        assertEquals("At the time", formatOffset(0, words))
        assertEquals("30 min before", formatOffset(30, words))
        assertEquals("1 h 30 min before", formatOffset(90, words))
        assertEquals("1 day before", formatOffset(1440, words))
        assertEquals("2 days before", formatOffset(2880, words))
        assertEquals("1 week before", formatOffset(10080, words))
        assertEquals("3 weeks before", formatOffset(30240, words))
        assertEquals("2 days before (deadline)", res.getString(R.string.reminder_offset_deadline, formatOffset(2880, words)))
        assertEquals("1 week before", res.getString(R.string.reminder_setting_one_week))
    }

    @Test
    fun `recurrence descriptions`() {
        val words = recurrenceWords()
        val d = RecurrenceBasis.DEADLINE
        assertEquals("Daily", describeRecurrence(Recurrence(Freq.DAILY, 1, basis = d), words))
        assertEquals("Every 3 days", describeRecurrence(Recurrence(Freq.DAILY, 3, basis = d), words))
        assertEquals("Weekdays", describeRecurrence(Recurrence(Freq.WEEKLY, 1, weekdays = listOf(1, 2, 3, 4, 5), basis = d), words))
        assertEquals("Every 2 weeks · Mon, Wed", describeRecurrence(Recurrence(Freq.WEEKLY, 2, weekdays = listOf(3, 1), basis = d), words))
        assertEquals("Monthly on day 15", describeRecurrence(Recurrence(Freq.MONTHLY, 1, monthDay = 15, basis = d), words))
        assertEquals("Every 2 years", describeRecurrence(Recurrence(Freq.YEARLY, 2, basis = d), words))
        assertEquals("Weekly after completion", describeRecurrence(Recurrence(Freq.WEEKLY, 1, basis = RecurrenceBasis.COMPLETION), words))
    }

    @Test
    fun `German recurrence keeps German weekday names`() {
        val words = recurrenceWords().copy(everyNWeeks = "Alle %d Wochen", locale = Locale.GERMANY)
        assertEquals("Alle 2 Wochen · Mo, Mi", describeRecurrence(Recurrence(Freq.WEEKLY, 2, weekdays = listOf(1, 3), basis = RecurrenceBasis.DEADLINE), words))
    }

    @Test
    fun `plurals`() {
        assertEquals("1 task", res.getQuantityString(R.plurals.trash_tasks, 1, 1))
        assertEquals("3 tasks", res.getQuantityString(R.plurals.trash_tasks, 3, 3))
        assertEquals("1 of 1 subtask completed", res.getQuantityString(R.plurals.cd_subtasks, 1, 1, 1))
        assertEquals("2 of 5 subtasks completed", res.getQuantityString(R.plurals.cd_subtasks, 5, 2, 5))
        assertEquals("Column Doing, 1 task", res.getQuantityString(R.plurals.cd_board_column, 1, "Doing", 1))
        assertEquals("1 character left.", res.getQuantityString(R.plurals.description_length_warning, 1, 1))
        assertEquals("12 months", res.getQuantityString(R.plurals.settings_purge_months, 12, 12))
        assertEquals("2 projects", res.getQuantityString(R.plurals.filter_summary_projects, 2, 2))
        assertEquals("Delete all 4 items permanently? This can't be undone.", res.getQuantityString(R.plurals.trash_confirm_all, 4, 4))
    }

    @Test
    fun `durations and remaining time`() {
        assertEquals("1 h 30 min left", res.getString(R.string.planner_remaining, de.todoplaner.core.logic.formatDuration(90)))
        assertEquals("To schedule (3)", res.getString(R.string.planner_tray_title, 3))
    }
}
