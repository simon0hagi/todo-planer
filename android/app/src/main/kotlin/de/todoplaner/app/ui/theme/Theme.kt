package de.todoplaner.app.ui.theme

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/*
 * Farben und Maße nach docs/UI-LEITFADEN.md. Bewusst kein dynamisches Farbschema (Material You),
 * damit die App auf allen Geräten wie die Website aussieht.
 */

@Immutable
data class AppColors(
    val priority1: Color,
    val priority2: Color,
    val priority3: Color,
    val priority4: Color,
    val keys: Map<String, Color>,
    val overdue: Color,
    val muted: Color,
    val divider: Color,
    val swipeComplete: Color,
    val swipeDeadline: Color,
    val onSwipe: Color,
    /** Rand von Eingabefeldern, Auswahl, Kontrollkästchen, Optionsfeldern (Tabelle: Feldrand). */
    val fieldBorder: Color,
    /** Abdunklung hinter Dialogen: Schwarz mit diesem Anteil (Tabelle: Abdunklung). */
    val scrimAlpha: Float,
) {
    fun priority(priority: Int): Color = when (priority) {
        1 -> priority1
        2 -> priority2
        3 -> priority3
        else -> priority4
    }

    /** Unbekannter Farbschlüssel → `gray`. */
    fun key(colorKey: String?): Color = keys[colorKey] ?: keys.getValue("gray")
}

internal val LightAppColors = AppColors(
    priority1 = Color(0xFFD93025),
    priority2 = Color(0xFFC76A0A),
    priority3 = Color(0xFF2F6FDE),
    priority4 = Color(0xFF8A8F98),
    keys = mapOf(
        "red" to Color(0xFFD93025),
        "orange" to Color(0xFFC76A0A),
        "yellow" to Color(0xFFB58900),
        "green" to Color(0xFF2E8B57),
        "teal" to Color(0xFF0F766E),
        "blue" to Color(0xFF2F6FDE),
        "violet" to Color(0xFF7C4DFF),
        "pink" to Color(0xFFD6336C),
        "gray" to Color(0xFF6B6661),
    ),
    overdue = Color(0xFFC62828),
    muted = Color(0xFF6B6661),
    divider = Color(0xFFE7E5E4),
    swipeComplete = Color(0xFF0F766E),
    swipeDeadline = Color(0xFF2F6FDE),
    onSwipe = Color(0xFFFFFFFF),
    fieldBorder = Color(0xFF8A8580),
    scrimAlpha = 0.4f,
)

internal val DarkAppColors = AppColors(
    priority1 = Color(0xFFF28B82),
    priority2 = Color(0xFFFBBC6A),
    priority3 = Color(0xFF8AB4F8),
    priority4 = Color(0xFF9AA0A6),
    keys = mapOf(
        "red" to Color(0xFFF28B82),
        "orange" to Color(0xFFFBBC6A),
        "yellow" to Color(0xFFFDD663),
        "green" to Color(0xFF81C995),
        "teal" to Color(0xFF2DD4BF),
        "blue" to Color(0xFF8AB4F8),
        "violet" to Color(0xFFC5A8FF),
        "pink" to Color(0xFFF4A6C0),
        "gray" to Color(0xFFA8A29E),
    ),
    overdue = Color(0xFFEF9A9A),
    muted = Color(0xFFA8A29E),
    divider = Color(0xFF3A3A38),
    swipeComplete = Color(0xFF2DD4BF),
    swipeDeadline = Color(0xFF8AB4F8),
    onSwipe = Color(0xFF042F2E),
    fieldBorder = Color(0xFF8A8580),
    scrimAlpha = 0.6f,
)

internal val LightScheme: ColorScheme = lightColorScheme(
    primary = Color(0xFF0F766E),
    onPrimary = Color(0xFFFFFFFF),
    // AP22b: wie dunkel nur Farben aus der Tabelle (UI-LEITFADEN „Farben“). Container = Akzent mit
    // „Text auf Akzent“, Varianten = Fläche bzw. Fläche erhöht, outline = Feldrand.
    primaryContainer = Color(0xFF0F766E),
    onPrimaryContainer = Color(0xFFFFFFFF),
    secondary = Color(0xFF0F766E),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFF0F766E),
    onSecondaryContainer = Color(0xFFFFFFFF),
    tertiary = Color(0xFF2F6FDE),
    onTertiary = Color(0xFFFFFFFF),
    background = Color(0xFFFAFAF9),
    onBackground = Color(0xFF1C1917),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF1C1917),
    surfaceVariant = Color(0xFFFFFFFF),
    onSurfaceVariant = Color(0xFF6B6661),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFFFFFF),
    surfaceContainer = Color(0xFFFFFFFF),
    surfaceContainerHigh = Color(0xFFFFFFFF),
    surfaceContainerHighest = Color(0xFFFFFFFF),
    surfaceBright = Color(0xFFFFFFFF),
    surfaceDim = Color(0xFFFAFAF9),
    // Feldrand: 3,7:1 auf der Fläche, 3,5:1 auf dem Hintergrund.
    outline = Color(0xFF8A8580),
    outlineVariant = Color(0xFFE7E5E4),
    error = Color(0xFFC62828),
    onError = Color(0xFFFFFFFF),
    inverseSurface = Color(0xFF292928),
    inverseOnSurface = Color(0xFFF5F5F4),
    inversePrimary = Color(0xFF2DD4BF),
    scrim = Color(0xFF000000),
    // Übrige Rollen ebenfalls aus der Tabelle, damit keine Material-Grundfarben (Lila) durchscheinen.
    tertiaryContainer = Color(0xFF0F766E),
    onTertiaryContainer = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFC62828),
    onErrorContainer = Color(0xFFFFFFFF),
    primaryFixed = Color(0xFF0F766E),
    primaryFixedDim = Color(0xFF0F766E),
    onPrimaryFixed = Color(0xFFFFFFFF),
    onPrimaryFixedVariant = Color(0xFFFFFFFF),
    secondaryFixed = Color(0xFF0F766E),
    secondaryFixedDim = Color(0xFF0F766E),
    onSecondaryFixed = Color(0xFFFFFFFF),
    onSecondaryFixedVariant = Color(0xFFFFFFFF),
    tertiaryFixed = Color(0xFF0F766E),
    tertiaryFixedDim = Color(0xFF0F766E),
    onTertiaryFixed = Color(0xFFFFFFFF),
    onTertiaryFixedVariant = Color(0xFFFFFFFF),
)

internal val DarkScheme: ColorScheme = darkColorScheme(
    primary = Color(0xFF2DD4BF),
    onPrimary = Color(0xFF042F2E),
    // AP22: nur Farben aus der Tabelle (UI-LEITFADEN „Farben“). Container = Akzent wie auf der
    // Website (schwebendes „+“, gewählte Chips), Varianten = Flächen der Tabelle.
    primaryContainer = Color(0xFF2DD4BF),
    onPrimaryContainer = Color(0xFF042F2E),
    secondary = Color(0xFF2DD4BF),
    onSecondary = Color(0xFF042F2E),
    secondaryContainer = Color(0xFF2DD4BF),
    onSecondaryContainer = Color(0xFF042F2E),
    tertiary = Color(0xFF8AB4F8),
    onTertiary = Color(0xFF161615),
    background = Color(0xFF161615),
    onBackground = Color(0xFFF5F5F4),
    surface = Color(0xFF1F1F1E),
    onSurface = Color(0xFFF5F5F4),
    surfaceVariant = Color(0xFF292928),
    onSurfaceVariant = Color(0xFFA8A29E),
    surfaceContainerLowest = Color(0xFF161615),
    surfaceContainerLow = Color(0xFF1F1F1E),
    surfaceContainer = Color(0xFF1F1F1E),
    surfaceContainerHigh = Color(0xFF292928),
    surfaceContainerHighest = Color(0xFF292928),
    surfaceBright = Color(0xFF292928),
    surfaceDim = Color(0xFF161615),
    // Feldrand (beide Modi gleich, AP22b): 4,5:1 auf der Fläche, 4,0:1 auf Fläche erhöht.
    outline = Color(0xFF8A8580),
    outlineVariant = Color(0xFF3A3A38),
    error = Color(0xFFEF9A9A),
    onError = Color(0xFF161615),
    inverseSurface = Color(0xFFF5F5F4),
    inverseOnSurface = Color(0xFF1C1917),
    inversePrimary = Color(0xFF0F766E),
    scrim = Color(0xFF000000),
    // Übrige Rollen ebenfalls aus der Tabelle, damit keine Material-Grundfarben (Lila) durchscheinen.
    tertiaryContainer = Color(0xFF2DD4BF),
    onTertiaryContainer = Color(0xFF042F2E),
    errorContainer = Color(0xFFEF9A9A),
    onErrorContainer = Color(0xFF161615),
    primaryFixed = Color(0xFF2DD4BF),
    primaryFixedDim = Color(0xFF2DD4BF),
    onPrimaryFixed = Color(0xFF042F2E),
    onPrimaryFixedVariant = Color(0xFF042F2E),
    secondaryFixed = Color(0xFF2DD4BF),
    secondaryFixedDim = Color(0xFF2DD4BF),
    onSecondaryFixed = Color(0xFF042F2E),
    onSecondaryFixedVariant = Color(0xFF042F2E),
    tertiaryFixed = Color(0xFF2DD4BF),
    tertiaryFixedDim = Color(0xFF2DD4BF),
    onTertiaryFixed = Color(0xFF042F2E),
    onTertiaryFixedVariant = Color(0xFF042F2E),
)

private val AppTypography: Typography = Typography().let { base ->
    base.copy(
        headlineSmall = base.headlineSmall.copy(fontSize = 24.sp, lineHeight = 32.sp),
        titleLarge = base.titleLarge.copy(fontSize = 20.sp, lineHeight = 28.sp),
        titleMedium = base.titleMedium.copy(fontSize = 16.sp, lineHeight = 24.sp),
        bodyLarge = base.bodyLarge.copy(fontSize = 16.sp, lineHeight = 22.sp),
        bodyMedium = base.bodyMedium.copy(fontSize = 14.sp, lineHeight = 20.sp),
        bodySmall = base.bodySmall.copy(fontSize = 12.sp, lineHeight = 16.sp),
    )
}

private val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(8.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(16.dp),
)

val LocalAppColors = staticCompositionLocalOf { LightAppColors }

object AppTheme {
    val colors: AppColors
        @Composable get() = LocalAppColors.current
}

@Composable
fun TodoTheme(darkTheme: Boolean, content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalAppColors provides if (darkTheme) DarkAppColors else LightAppColors) {
        MaterialTheme(
            colorScheme = if (darkTheme) DarkScheme else LightScheme,
            typography = AppTypography,
            shapes = AppShapes,
            content = content,
        )
    }
}
