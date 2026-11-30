package de.todoplaner.app.ui.common

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import de.todoplaner.app.AppContainer
import de.todoplaner.app.R
import de.todoplaner.app.domain.FieldError
import de.todoplaner.app.ui.format.DateWords
import de.todoplaner.app.ui.format.RecurrenceWords
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.theme.AppTheme
import java.util.Locale

val LocalAppContainer = staticCompositionLocalOf<AppContainer> { error("AppContainer missing") }

/** Öffnet den Editor: auf dem Handy als eigene Seite, auf dem Tablet daneben. */
fun interface EditorOpener {
    fun open(route: EditorRoute)
}

val LocalEditorOpener = compositionLocalOf { EditorOpener { } }

/** ViewModel mit Zugriff auf den [AppContainer]; [key] trennt mehrere Instanzen derselben Klasse. */
@Composable
inline fun <reified VM : ViewModel> appViewModel(key: String? = null, crossinline create: (AppContainer) -> VM): VM {
    val container = LocalAppContainer.current
    return viewModel(key = key, factory = viewModelFactory { initializer { create(container) } })
}

/** Wie [appViewModel], zusätzlich mit [SavedStateHandle] (übersteht einen Prozess-Neustart). */
@Composable
inline fun <reified VM : ViewModel> savedAppViewModel(key: String, crossinline create: (AppContainer, SavedStateHandle) -> VM): VM {
    val container = LocalAppContainer.current
    return viewModel(key = key, factory = viewModelFactory { initializer { create(container, createSavedStateHandle()) } })
}

/** Locale of the UI language (AP31): `de-DE` or `en-GB`, set by `AppActivity`. */
@Composable
@ReadOnlyComposable
fun appLocale(): Locale = LocalConfiguration.current.locales[0]

@Composable
@ReadOnlyComposable
fun dateWords() = DateWords(
    today = stringResource(R.string.date_today),
    tomorrow = stringResource(R.string.date_tomorrow),
    yesterday = stringResource(R.string.date_yesterday),
    locale = appLocale(),
)

@Composable
@ReadOnlyComposable
fun recurrenceWords() = RecurrenceWords(
    daily = stringResource(R.string.rec_daily),
    everyNDays = stringResource(R.string.rec_every_n_days),
    weekdays = stringResource(R.string.rec_weekdays),
    weekly = stringResource(R.string.rec_weekly),
    everyNWeeks = stringResource(R.string.rec_every_n_weeks),
    monthly = stringResource(R.string.rec_monthly),
    everyNMonths = stringResource(R.string.rec_every_n_months),
    yearly = stringResource(R.string.rec_yearly),
    everyNYears = stringResource(R.string.rec_every_n_years),
    onDay = stringResource(R.string.rec_on_day),
    fromCompletion = stringResource(R.string.rec_from_completion),
    locale = appLocale(),
)

/** Fehlermeldung zu einem Eingabefehler; [max] für Längen- bzw. Bereichsangaben. */
@Composable
fun fieldErrorText(error: FieldError, max: Int? = null, range: IntRange? = null): String = when (error) {
    FieldError.REQUIRED -> stringResource(R.string.error_required)
    FieldError.TOO_LONG -> stringResource(R.string.error_too_long, max ?: 0)
    FieldError.TOO_LARGE -> stringResource(R.string.error_record_too_large)
    FieldError.OUT_OF_RANGE -> if (range != null) {
        stringResource(R.string.error_out_of_range, range.first, range.last)
    } else {
        stringResource(R.string.error_invalid)
    }
    FieldError.NOT_A_NUMBER -> stringResource(R.string.error_not_a_number)
    FieldError.TOO_MANY -> stringResource(R.string.error_too_many_labels, max ?: 0)
    FieldError.NEEDS_DEADLINE -> stringResource(R.string.error_recurrence_needs_deadline)
    FieldError.INVALID_URL -> stringResource(R.string.error_invalid_url)
    FieldError.INSECURE_URL -> stringResource(R.string.error_insecure_url)
    FieldError.AFTER_DEADLINE -> stringResource(R.string.error_start_after_deadline)
}

/** Name eines Farbschlüssels für Screenreader. */
@Composable
fun colorName(key: String): String = when (key) {
    "red" -> stringResource(R.string.color_red)
    "orange" -> stringResource(R.string.color_orange)
    "yellow" -> stringResource(R.string.color_yellow)
    "green" -> stringResource(R.string.color_green)
    "teal" -> stringResource(R.string.color_teal)
    "blue" -> stringResource(R.string.color_blue)
    "violet" -> stringResource(R.string.color_violet)
    "pink" -> stringResource(R.string.color_pink)
    else -> stringResource(R.string.color_gray)
}

/** Farbpunkt für Labels, Filter und die Farbwahl (rein dekorativ); Projekte zeigen [ProjectFolderIcon]. */
@Composable
fun ColorDot(colorKey: String?, size: Dp = 10.dp, modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(size)
            .background(AppTheme.colors.key(colorKey), CircleShape)
            .border(0.dp, AppTheme.colors.key(colorKey), CircleShape),
    )
}

/** Was vor einem farbigen Eintrag steht (W21): Projekte ein Ordner, Labels und Filter ein Punkt. */
enum class ColorMarker { FOLDER, DOT }

/** Gefüllter Ordner in der Projektfarbe (W21, 18 dp wie die 16 px der Website; rein dekorativ). */
@Composable
fun ProjectFolderIcon(colorKey: String?, size: Dp = 18.dp, modifier: Modifier = Modifier) {
    Icon(Icons.Filled.Folder, contentDescription = null, tint = AppTheme.colors.key(colorKey), modifier = modifier.size(size))
}

/** Ordner oder Punkt je nach [marker]. */
@Composable
fun ColorMarkerIcon(marker: ColorMarker, colorKey: String?, dotSize: Dp = 10.dp, folderSize: Dp = 18.dp) {
    when (marker) {
        ColorMarker.FOLDER -> ProjectFolderIcon(colorKey, size = folderSize)
        ColorMarker.DOT -> ColorDot(colorKey, size = dotSize)
    }
}
