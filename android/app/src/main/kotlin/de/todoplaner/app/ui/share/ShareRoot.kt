package de.todoplaner.app.ui.share

import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.AppContainer
import de.todoplaner.app.R
import de.todoplaner.app.ui.LocalAppZone
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.common.ConfirmDialog
import de.todoplaner.app.ui.common.LocalAppContainer
import de.todoplaner.app.ui.editor.EditorScreen
import de.todoplaner.app.ui.editor.editorViewModel
import de.todoplaner.app.ui.editorRouteSaver
import de.todoplaner.app.ui.nav.EditorRoute
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * Oberfläche von „Teilen an“: nur die Schnelleingabe, derselbe Editor wie in der App.
 *
 * [initial] ist die Vorbelegung aus dem startenden Intent; nach Drehen oder Prozess-Neustart gilt
 * der gesicherte Stand (Vorgabe hier, Eingaben im ViewModel). [incoming] bringt ein weiteres
 * Teilen bei offener Schnelleingabe: Ohne eigene Änderungen ersetzt es die Vorbelegung, sonst
 * wird nachgefragt. [onFinish] bekommt `true`, wenn gespeichert wurde.
 */
@Composable
fun ShareRoot(
    container: AppContainer,
    initial: EditorRoute?,
    incoming: MutableStateFlow<EditorRoute?>,
    onFinish: (saved: Boolean) -> Unit,
) {
    var route by rememberSaveable(stateSaver = editorRouteSaver) { mutableStateOf(initial) }
    var pending by rememberSaveable(stateSaver = editorRouteSaver) { mutableStateOf<EditorRoute?>(null) }
    val current = route
    if (current == null) {
        LaunchedEffect(Unit) { onFinish(false) }
        return
    }
    val snackbar = remember { SnackbarHostState() }
    val zone = remember(container.clock.today.collectAsStateWithLifecycle().value) { container.clock.zone() }
    CompositionLocalProvider(
        LocalAppContainer provides container,
        LocalSnackbarHost provides snackbar,
        LocalAppZone provides zone,
    ) {
        val vm = editorViewModel(current)
        EditorScreen(route = current, onClose = { onFinish(vm.closed.value) }, vm = vm)

        val next by incoming.collectAsStateWithLifecycle()
        LaunchedEffect(next) {
            val shared = next ?: return@LaunchedEffect
            incoming.value = null
            if (vm.state.value.dirty) pending = shared else route = shared
        }
        pending?.let { shared ->
            ConfirmDialog(
                title = stringResource(R.string.share_replace_title),
                text = stringResource(R.string.share_replace_text),
                confirmLabel = stringResource(R.string.share_replace_confirm),
                onConfirm = { pending = null; route = shared },
                onDismiss = { pending = null },
            )
        }
    }
}
