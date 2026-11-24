package de.todoplaner.app.ui.theme

import androidx.compose.material3.CheckboxColors
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.RadioButtonColors
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.runtime.Composable

/**
 * Kontrollkästchen und Optionsfelder mit dem Feldrand der Farbtabelle (AP22b). Material nimmt
 * sonst „Text gedämpft“ (onSurfaceVariant) als Rand; gewählt bleibt der Akzent.
 */
object FieldColors {
    @Composable
    fun checkbox(): CheckboxColors = CheckboxDefaults.colors(uncheckedColor = AppTheme.colors.fieldBorder)

    @Composable
    fun radio(): RadioButtonColors = RadioButtonDefaults.colors(unselectedColor = AppTheme.colors.fieldBorder)
}
