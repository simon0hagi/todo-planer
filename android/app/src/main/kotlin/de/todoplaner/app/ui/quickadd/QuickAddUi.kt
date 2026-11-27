package de.todoplaner.app.ui.quickadd

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.todoplaner.app.R
import de.todoplaner.app.domain.Limits
import de.todoplaner.app.notify.rememberNotificationPermissionRequest
import de.todoplaner.app.ui.common.ColorDot
import de.todoplaner.app.ui.common.DeadlinePickerDialog
import de.todoplaner.app.ui.common.LocalAppContainer
import de.todoplaner.app.ui.common.dateWords
import de.todoplaner.app.ui.common.fieldErrorText
import de.todoplaner.app.ui.common.nextWeekStart
import de.todoplaner.app.ui.editor.ReminderDialog
import de.todoplaner.app.ui.editor.describeReminder
import de.todoplaner.app.ui.format.formatDeadline
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.theme.AppTheme
import de.todoplaner.core.logic.resolveSettings
import kotlinx.coroutines.delay

/** Dauer der Verwandlung „+“ ↔ Leiste (UI-LEITFADEN „Vorgaben für AP26“, Ausnahme von 150 ms). */
internal const val QUICK_ADD_TRANSFORM_MS = 200

/** Kurve „emphasized“ aus Material 3. */
internal val EmphasizedEasing = CubicBezierEasing(0.2f, 0f, 0f, 1f)

/** Eckenradius des schwebenden „+“ (Material 3, `shapes.large`) und der Leiste oben. */
private val CornerRadiusDp = 16.dp

/**
 * Anteil der Verwandlung, ab dem der Inhalt der Leiste einblendet; davor blendet das Symbol „+“
 * aus (Container-Transform: erst das Alte weg, dann das Neue).
 */
internal const val QUICK_ADD_CONTENT_START = 0.3f

/** Deckkraft des Leisteninhalts bei Fortschritt [p] (0 = „+“, 1 = Leiste); [fromOrigin] = aus dem „+“. */
internal fun quickAddContentAlpha(p: Float, fromOrigin: Boolean): Float =
    if (!fromOrigin) p.coerceIn(0f, 1f)
    else ((p - QUICK_ADD_CONTENT_START) / (1f - QUICK_ADD_CONTENT_START)).coerceIn(0f, 1f)

/** Deckkraft des Symbols „+“ auf der wachsenden Fläche. */
internal fun quickAddIconAlpha(p: Float): Float = (1f - p / QUICK_ADD_CONTENT_START).coerceIn(0f, 1f)

/**
 * Fläche der Leiste bei Fortschritt [p]: vom Knopf [origin] zur Leiste [target]. Ohne [origin]
 * (kein sichtbares „+“) steht sie gleich am Ziel und blendet nur ein.
 */
internal fun quickAddContainerRect(origin: Rect?, target: Rect, p: Float): Rect =
    if (origin == null) target else lerp(origin, target, p.coerceIn(0f, 1f))

/**
 * Öffnet die Schnelleingabe aus einer Ansicht. [origin] = Bereich des „+“ in Fensterkoordinaten;
 * die Leiste wächst daraus heraus. [covering]: Leiste sichtbar oder in Bewegung, das „+“ ist dann
 * ausgeblendet.
 */
@Stable
class QuickAddLauncher internal constructor(private val vm: QuickAddViewModel) {
    internal var origin by mutableStateOf<Rect?>(null)
    var covering by mutableStateOf(vm.isOpen)
        internal set

    fun open(prefill: EditorRoute, origin: Rect? = null) {
        this.origin = origin
        covering = true
        vm.open(prefill)
    }
}

/** `null` außerhalb der Hauptoberfläche; dann öffnet „+“ wie früher den Editor. */
val LocalQuickAdd = staticCompositionLocalOf<QuickAddLauncher?> { null }

@Composable
internal fun rememberQuickAddLauncher(vm: QuickAddViewModel): QuickAddLauncher = remember(vm) { QuickAddLauncher(vm) }

private enum class Picker { PROJECT, DATE, DATE_DIALOG, PRIORITY, REMINDER_MENU, REMINDER_DIALOG }

/**
 * Abdunklung und Leiste der Schnelleingabe über dem Bereich, in dem sie liegt (ganze Breite bzw.
 * nur der Inhalt neben der Seitenleiste). [onOpenEditor] nimmt das Ziel für „+“ (weitere Felder).
 */
@Composable
internal fun QuickAddHost(
    vm: QuickAddViewModel,
    launcher: QuickAddLauncher,
    onOpenEditor: (EditorRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val session = vm.session
    val open = session != null
    val progress = remember { Animatable(if (open) 1f else 0f) }
    val keyboard = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current
    // Beim Schließen zeigt die Leiste bis zum Ende der Animation den letzten Stand.
    val lastSession = remember { SessionHolder() }
    if (session != null) lastSession.value = session

    LaunchedEffect(open) {
        if (open) {
            launcher.covering = true
            progress.animateTo(1f, tween(QUICK_ADD_TRANSFORM_MS, easing = EmphasizedEasing))
        } else if (launcher.covering || progress.value > 0f) {
            keyboard?.hide()
            focusManager.clearFocus(force = true)
            if (vm.animateClose) progress.animateTo(0f, tween(QUICK_ADD_TRANSFORM_MS, easing = EmphasizedEasing))
            else progress.snapTo(0f)
            launcher.covering = false
            launcher.origin = null
        }
    }
    BackHandler(enabled = open) { vm.close() }

    val shown = lastSession.value ?: return
    if (!open && !launcher.covering) return

    val scrim = Color.Black.copy(alpha = AppTheme.colors.scrimAlpha)
    val accent = MaterialTheme.colorScheme.primaryContainer
    val onAccent = MaterialTheme.colorScheme.onPrimaryContainer
    val dialogColor = MaterialTheme.colorScheme.surfaceContainerHigh
    val plus = rememberVectorPainter(Icons.Filled.Add)
    val closeLabel = stringResource(R.string.quick_add_close)
    var overlayPos by remember { mutableStateOf(Offset.Zero) }
    var barRect by remember { mutableStateOf<Rect?>(null) }
    val density = LocalDensity.current
    val imeBottom = WindowInsets.ime.getBottom(density)
    val navBottom = WindowInsets.navigationBars.getBottom(density)
    val outerBottom = with(density) { (imeBottom - navBottom).coerceAtLeast(0).toDp() }
    val innerBottom = with(density) { navBottom.toDp() }

    Box(modifier.fillMaxSize().onGloballyPositioned { overlayPos = it.positionInRoot() }) {
        // Abdunklung: blendet mit der Verwandlung ein; Tippen schließt (Titel geht verloren).
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = progress.value }
                .background(scrim)
                .pointerInput(vm) { detectTapGestures { vm.close() } }
                .semantics {
                    contentDescription = closeLabel
                    role = Role.Button
                    onClick { vm.close(); true }
                },
        )
        // Fläche der Leiste: wächst aus dem „+“ (Form, Größe, Lage, Farbe), darauf verblasst das Symbol.
        Spacer(
            Modifier
                .fillMaxSize()
                .drawBehind {
                    val target = barRect ?: return@drawBehind
                    val p = progress.value
                    val origin = launcher.origin?.translate(-overlayPos)
                    val rect = quickAddContainerRect(origin, target, p)
                    val top = CornerRadiusDp.toPx()
                    val bottom = if (origin == null) 0f else top * (1f - p)
                    val color = if (origin == null) dialogColor.copy(alpha = dialogColor.alpha * p) else lerp(accent, dialogColor, p)
                    drawPath(roundedRectPath(rect, top, bottom), color)
                    if (origin != null) {
                        val iconSize = 24.dp.toPx()
                        val alpha = quickAddIconAlpha(p)
                        if (alpha > 0f) {
                            translate(rect.center.x - iconSize / 2, rect.center.y - iconSize / 2) {
                                with(plus) { draw(Size(iconSize, iconSize), alpha = alpha, colorFilter = ColorFilter.tint(onAccent)) }
                            }
                        }
                    }
                },
        )
        QuickAddBar(
            session = shown,
            vm = vm,
            active = open,
            onMore = { vm.toEditor()?.let(onOpenEditor) },
            modifier = Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                // Direkt über der Tastatur; die Fläche reicht hinter die Navigationsleiste des Systems.
                // Abstände direkt aus den Insets (windowInsetsPadding würde sie verbrauchen, dann
                // fehlte innen der Abstand zur Navigationsleiste und der Inhalt läge unter der Tastatur).
                .padding(bottom = outerBottom)
                .onGloballyPositioned {
                    val pos = it.positionInRoot() - overlayPos
                    barRect = Rect(pos, Size(it.size.width.toFloat(), it.size.height.toFloat()))
                }
                .graphicsLayer {
                    val target = barRect
                    val origin = launcher.origin?.translate(-overlayPos)
                    val p = progress.value
                    alpha = quickAddContentAlpha(p, fromOrigin = origin != null)
                    if (target != null && origin != null) {
                        val r = quickAddContainerRect(origin, target, p).translate(-target.topLeft)
                        clip = true
                        shape = RectShape(r)
                    } else {
                        clip = false
                    }
                }
                .padding(bottom = innerBottom)
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)),
        )
    }
}

/** Merkt sich den letzten Stand ohne Neuzusammensetzung (kein Zustand). */
private class SessionHolder {
    var value: QuickAddSession? = null
}

/** Rechteck mit oben [top] und unten [bottom] abgerundeten Ecken. */
private fun roundedRectPath(rect: Rect, top: Float, bottom: Float): Path = Path().apply {
    addRoundRect(
        RoundRect(
            rect = rect,
            topLeft = CornerRadius(top),
            topRight = CornerRadius(top),
            bottomRight = CornerRadius(bottom),
            bottomLeft = CornerRadius(bottom),
        ),
    )
}

/** Schneidet den Inhalt auf die gerade sichtbare Fläche zu ([rect] relativ zur Leiste). */
private class RectShape(private val rect: Rect) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline = Outline.Rectangle(rect)
}

/**
 * Inhalt der Leiste: Titel (Fokus, Tastatur offen), Chips „+“, Projekt, Datum, Priorität,
 * Erinnerung, rechts Senden. Bildschirmleser: Dialog „Neue Aufgabe“.
 */
@Composable
private fun QuickAddBar(
    session: QuickAddSession,
    vm: QuickAddViewModel,
    active: Boolean,
    onMore: () -> Unit,
    modifier: Modifier,
) {
    val container = LocalAppContainer.current
    val data by container.repository.snapshot.collectAsStateWithLifecycle()
    val today by container.clock.today.collectAsStateWithLifecycle()
    val weekStart = resolveSettings(data.settings).weekStart
    val draft = session.draft
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    val view = LocalView.current
    val addedText = stringResource(R.string.quick_add_added)
    val paneName = stringResource(R.string.quick_add_title)
    val notificationPermission = rememberNotificationPermissionRequest()
    // Standard-Erinnerung (W17) ist da: wie beim ersten Anlegen einer Erinnerung einmal nachfragen.
    val hasDefaultReminder = draft.defaultReminder.id != null
    LaunchedEffect(hasDefaultReminder) { if (hasDefaultReminder) notificationPermission.askOnce() }
    var picker by remember { mutableStateOf<Picker?>(null) }
    val canSend = QuickAddLogic.canSend(draft)

    // Fokus und Tastatur beim Öffnen und nach jeder Auswahl (Menüs und Dialoge schließen die Tastatur).
    LaunchedEffect(active, picker) {
        if (active && picker == null) {
            delay(30)
            focus.requestFocus()
            keyboard?.show()
        }
    }

    fun send() {
        if (vm.send()) {
            @Suppress("DEPRECATION")
            view.announceForAccessibility(addedText)
        }
    }

    Column(
        modifier
            .semantics {
                paneTitle = paneName
                isTraversalGroup = true
            }
            .padding(start = 8.dp, end = 8.dp, top = 4.dp, bottom = 8.dp),
    ) {
        TextField(
            value = draft.title,
            onValueChange = vm::setTitle,
            placeholder = { Text(stringResource(R.string.quick_add_hint)) },
            maxLines = 3,
            textStyle = MaterialTheme.typography.bodyLarge,
            isError = QuickAddLogic.titleError(draft) != null,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
            keyboardActions = KeyboardActions(onSend = { send() }),
            colors = TextFieldDefaults.colors(
                focusedContainerColor = Color.Transparent,
                unfocusedContainerColor = Color.Transparent,
                errorContainerColor = Color.Transparent,
                focusedIndicatorColor = Color.Transparent,
                unfocusedIndicatorColor = Color.Transparent,
                errorIndicatorColor = Color.Transparent,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .focusRequester(focus)
                .onPreviewKeyEvent { event ->
                    // Eingabetaste einer Hardware-Tastatur sendet.
                    if (event.type == KeyEventType.KeyDown && (event.key == Key.Enter || event.key == Key.NumPadEnter)) {
                        send()
                        true
                    } else {
                        false
                    }
                },
        )
        QuickAddLogic.titleError(draft)?.let { error ->
            Text(
                fieldErrorText(error, max = Limits.TASK_TITLE),
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.padding(horizontal = 16.dp).semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        if (vm.saveFailed) {
            Text(
                stringResource(R.string.editor_save_failed),
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.padding(horizontal = 16.dp).semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(
                Modifier.weight(1f).horizontalScroll(rememberScrollState()).padding(start = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                MoreChip(onClick = onMore)
                ProjectChip(draft.projectId, draft.sectionId, QuickAddLogic.projectChoices(data), picker == Picker.PROJECT,
                    onOpen = { picker = Picker.PROJECT }, onDismiss = { picker = null },
                    onSelect = { p, s -> vm.setProject(p, s); picker = null })
                DateChip(
                    text = draft.deadlineDate?.let { formatDeadline(it, draft.deadlineTime, today, dateWords()) },
                    expanded = picker == Picker.DATE,
                    onOpen = { picker = Picker.DATE },
                    onDismiss = { picker = null },
                    onToday = { vm.setDeadline(today); picker = null },
                    onTomorrow = { vm.setDeadline(today.plusDays(1)); picker = null },
                    onNextWeek = { vm.setDeadline(nextWeekStart(today, weekStart)); picker = null },
                    onPick = { picker = Picker.DATE_DIALOG },
                    onRemove = { vm.setDeadline(null); picker = null },
                )
                PriorityChip(draft.priority, picker == Picker.PRIORITY,
                    onOpen = { picker = Picker.PRIORITY }, onDismiss = { picker = null },
                    onSelect = { vm.setPriority(it); picker = null })
                val reminder = draft.reminders.firstOrNull()
                ReminderChip(
                    text = reminder?.let { describeReminder(it, today) },
                    menuExpanded = picker == Picker.REMINDER_MENU,
                    onOpen = { picker = if (reminder == null) Picker.REMINDER_DIALOG else Picker.REMINDER_MENU },
                    onDismiss = { picker = null },
                    onChange = { picker = Picker.REMINDER_DIALOG },
                    onRemove = { vm.clearReminder(); picker = null },
                )
            }
            Spacer(Modifier.width(8.dp))
            FilledIconButton(
                onClick = ::send,
                enabled = canSend,
                colors = IconButtonDefaults.filledIconButtonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                    disabledContainerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.38f),
                    disabledContentColor = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f),
                ),
                modifier = Modifier.size(44.dp),
            ) {
                Icon(Icons.Filled.ArrowUpward, contentDescription = stringResource(R.string.quick_add_send))
            }
        }
    }

    when (picker) {
        Picker.DATE_DIALOG -> DeadlinePickerDialog(
            initialDate = draft.deadlineDate,
            initialTime = draft.deadlineTime,
            today = today,
            weekStart = weekStart,
            onConfirm = { date, time -> vm.setDeadline(date, time); picker = null },
            onDismiss = { picker = null },
        )
        Picker.REMINDER_DIALOG -> ReminderDialog(
            today = today,
            deadline = draft.deadlineDate,
            onlyAbsolute = QuickAddLogic.onlyAbsoluteReminder(draft),
            onConfirm = { kind, at, offset ->
                if (vm.setReminder(kind, at, offset)) {
                    picker = null
                    notificationPermission.askOnce()
                }
            },
            onDismiss = { picker = null },
        )
        else -> Unit
    }
}

/** Chip mit Wert: gewählt in Akzentfarbe; Bildschirmleser „Name: Wert“ bzw. nur der Name. */
@Composable
private fun ValueChip(
    name: String,
    value: String?,
    icon: @Composable () -> Unit,
    onClick: () -> Unit,
    shownText: String = value ?: name,
    selected: Boolean = value != null,
) {
    val description = if (value == null) name else stringResource(R.string.quick_add_chip_value, name, value)
    AssistChip(
        onClick = onClick,
        label = {
            Text(
                shownText,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.clearAndSetSemantics { },
            )
        },
        leadingIcon = { Box(Modifier.clearAndSetSemantics { }) { icon() } },
        border = AssistChipDefaults.assistChipBorder(
            enabled = true,
            borderColor = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
        ),
        modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = description },
    )
}

@Composable
private fun chipIcon(icon: ImageVector, tint: Color) =
    Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(AssistChipDefaults.IconSize))

@Composable
private fun MoreChip(onClick: () -> Unit) {
    val description = stringResource(R.string.quick_add_more)
    AssistChip(
        onClick = onClick,
        label = { Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(AssistChipDefaults.IconSize)) },
        modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = description },
    )
}

@Composable
private fun ProjectChip(
    projectId: String?,
    sectionId: String?,
    choices: List<ProjectChoice>,
    expanded: Boolean,
    onOpen: () -> Unit,
    onDismiss: () -> Unit,
    onSelect: (String?, String?) -> Unit,
) {
    val current = choices.firstOrNull { it.project.id == projectId }
    val section = current?.sections?.firstOrNull { it.id == sectionId }
    val inbox = stringResource(R.string.nav_inbox)
    val value = when {
        current == null -> inbox
        section != null -> stringResource(R.string.quick_add_project_section, current.project.name, section.name)
        else -> current.project.name
    }
    Box {
        // Eingang ist der Normalfall: Wert sichtbar, aber nicht in Akzentfarbe.
        ValueChip(
            name = stringResource(R.string.quick_add_project),
            value = value,
            selected = current != null,
            icon = {
                if (current == null) chipIcon(Icons.Outlined.Inbox, AppTheme.colors.muted)
                else ColorDot(current.project.color, size = 10.dp)
            },
            onClick = onOpen,
        )
        DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
            DropdownMenuItem(
                text = { Text(inbox) },
                leadingIcon = { Icon(Icons.Outlined.Inbox, contentDescription = null) },
                onClick = { onSelect(null, null) },
            )
            choices.forEach { choice ->
                DropdownMenuItem(
                    text = { Text(choice.project.name) },
                    leadingIcon = { ColorDot(choice.project.color, size = 12.dp) },
                    onClick = { onSelect(choice.project.id, null) },
                )
                choice.sections.forEach { s ->
                    DropdownMenuItem(
                        text = { Text(s.name, modifier = Modifier.padding(start = 24.dp)) },
                        onClick = { onSelect(choice.project.id, s.id) },
                        modifier = Modifier.semantics {
                            contentDescription = "${choice.project.name}, ${s.name}"
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun DateChip(
    text: String?,
    expanded: Boolean,
    onOpen: () -> Unit,
    onDismiss: () -> Unit,
    onToday: () -> Unit,
    onTomorrow: () -> Unit,
    onNextWeek: () -> Unit,
    onPick: () -> Unit,
    onRemove: () -> Unit,
) {
    Box {
        ValueChip(
            name = stringResource(R.string.quick_add_date),
            value = text,
            icon = { chipIcon(Icons.Outlined.Event, if (text != null) MaterialTheme.colorScheme.primary else AppTheme.colors.muted) },
            onClick = onOpen,
        )
        DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
            DropdownMenuItem(text = { Text(stringResource(R.string.date_today)) }, onClick = onToday)
            DropdownMenuItem(text = { Text(stringResource(R.string.date_tomorrow)) }, onClick = onTomorrow)
            DropdownMenuItem(text = { Text(stringResource(R.string.date_next_week)) }, onClick = onNextWeek)
            DropdownMenuItem(text = { Text(stringResource(R.string.quick_add_date_pick)) }, onClick = onPick)
            if (text != null) {
                DropdownMenuItem(text = { Text(stringResource(R.string.quick_add_remove)) }, onClick = onRemove)
            }
        }
    }
}

@Composable
private fun PriorityChip(priority: Int, expanded: Boolean, onOpen: () -> Unit, onDismiss: () -> Unit, onSelect: (Int) -> Unit) {
    val name = stringResource(R.string.quick_add_priority)
    val short = stringResource(R.string.priority_short, priority)
    Box {
        ValueChip(
            name = name,
            value = short.takeIf { priority != 4 },
            icon = { chipIcon(Icons.Filled.Flag, AppTheme.colors.priority(priority)) },
            onClick = onOpen,
        )
        DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
            (1..4).forEach { p ->
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.priority_long, p)) },
                    leadingIcon = { Icon(Icons.Filled.Flag, contentDescription = null, tint = AppTheme.colors.priority(p)) },
                    onClick = { onSelect(p) },
                )
            }
        }
    }
}

@Composable
private fun ReminderChip(
    text: String?,
    menuExpanded: Boolean,
    onOpen: () -> Unit,
    onDismiss: () -> Unit,
    onChange: () -> Unit,
    onRemove: () -> Unit,
) {
    Box {
        ValueChip(
            name = stringResource(R.string.quick_add_reminder),
            value = text,
            icon = { chipIcon(Icons.Outlined.Notifications, if (text != null) MaterialTheme.colorScheme.primary else AppTheme.colors.muted) },
            onClick = onOpen,
        )
        DropdownMenu(expanded = menuExpanded, onDismissRequest = onDismiss) {
            DropdownMenuItem(text = { Text(stringResource(R.string.quick_add_change)) }, onClick = onChange)
            DropdownMenuItem(text = { Text(stringResource(R.string.quick_add_remove)) }, onClick = onRemove)
        }
    }
}
