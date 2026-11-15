package de.todoplaner.app.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import de.todoplaner.app.R
import de.todoplaner.app.ui.list.EmptyHint

/**
 * Ruhiger Zustand, bis der Bestand aus der lokalen Datenbank gelesen ist (meist nur wenige
 * Millisekunden): leere Fläche in der Hintergrundfarbe, kein Fortschrittsrad. Schlägt das Lesen
 * fehl, steht dort, was man tun kann.
 */
@Composable
fun StartScreen(failed: Boolean) {
    val loading = stringResource(R.string.start_loading)
    Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
        Box(
            Modifier.fillMaxSize().safeDrawingPadding().semantics { if (!failed) contentDescription = loading },
            contentAlignment = Alignment.Center,
        ) {
            if (failed) EmptyHint(stringResource(R.string.start_failed))
        }
    }
}
