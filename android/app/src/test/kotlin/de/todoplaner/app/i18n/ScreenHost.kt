package de.todoplaner.app.i18n

import android.app.Activity
import android.os.Bundle
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.ViewRootForTest
import de.todoplaner.app.ui.LocalAppZone
import de.todoplaner.app.ui.LocalSnackbarHost
import de.todoplaner.app.ui.common.LocalAppContainer
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import de.todoplaner.app.AppActivity
import de.todoplaner.app.AppContainer
import de.todoplaner.app.ui.AppRoot
import org.robolectric.Shadows.shadowOf
import java.time.Duration

/**
 * Hosts the whole UI ([AppRoot]) in a real [AppActivity] with an in-memory container, so the
 * language handling of `attachBaseContext` applies. The container survives a recreate.
 */
class ScreenTestActivity : AppActivity() {
    override val container: AppContainer get() = checkNotNull(nextContainer) { "set ScreenTestActivity.nextContainer" }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val screen = nextScreen
        setAppContent {
            if (screen == null) {
                AppRoot(container)
            } else {
                // One screen directly, with the locals AppRoot would provide.
                CompositionLocalProvider(
                    LocalAppContainer provides container,
                    LocalAppZone provides container.clock.zone(),
                    LocalSnackbarHost provides remember { SnackbarHostState() },
                ) { screen() }
            }
        }
    }

    companion object {
        var nextContainer: AppContainer? = null

        /** `null` = the whole app ([AppRoot]); otherwise this screen alone (survives a recreate). */
        var nextScreen: (@Composable () -> Unit)? = null
    }
}

/**
 * Reads rendered Compose screens without a UI test library: the semantics tree of the
 * [ViewRootForTest] (public in compose-ui) gives texts, descriptions and click actions.
 */
object Screen {
    /**
     * Lets recomposition, effects and frames run. Robolectric does not run a layout pass on its
     * own after the content changes (e.g. navigation), so the window is measured and laid out here.
     */
    fun settle(activity: Activity? = null) {
        repeat(20) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(500))
            if (activity != null) roots(activity.window.decorView).forEach { it.measureAndLayoutForTest() }
        }
    }

    private fun roots(view: View): List<ViewRootForTest> = when {
        view is ViewRootForTest -> listOf(view)
        view is ViewGroup -> (0 until view.childCount).flatMap { roots(view.getChildAt(it)) }
        else -> emptyList()
    }

    private fun nodes(activity: Activity): List<SemanticsNode> {
        fun all(node: SemanticsNode): List<SemanticsNode> = listOf(node) + node.children.flatMap(::all)
        return roots(activity.window.decorView).flatMap { all(it.semanticsOwner.unmergedRootSemanticsNode) }
    }

    private fun SemanticsNode.texts(): List<String> =
        config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text } +
            config.getOrNull(SemanticsProperties.ContentDescription).orEmpty() +
            listOfNotNull(config.getOrNull(SemanticsProperties.EditableText)?.text, config.getOrNull(SemanticsProperties.StateDescription))

    /** Everything a user sees or a screen reader announces. */
    fun texts(activity: Activity): List<String> = nodes(activity).flatMap { it.texts() }.filter { it.isNotBlank() }

    /** Clicks the first element showing exactly [text] (or its nearest clickable parent). */
    fun click(activity: Activity, text: String, prefix: Boolean = false) {
        val node = nodes(activity).firstOrNull { n -> n.texts().any { if (prefix) it.startsWith(text) else it == text } }
            ?: error("\"$text\" not found in ${texts(activity)}")
        var target: SemanticsNode? = node
        while (target != null && target.config.getOrNull(SemanticsActions.OnClick) == null) target = target.parent
        val action = target?.config?.getOrNull(SemanticsActions.OnClick)?.action ?: error("\"$text\" is not clickable")
        action()
        settle(activity)
    }

    /** First node with a text or description starting with [prefix]. */
    private fun nodeStartingWith(activity: Activity, prefix: String): SemanticsNode =
        nodes(activity).firstOrNull { n -> n.texts().any { it.startsWith(prefix) } }
            ?: error("\"$prefix…\" not found in ${texts(activity)}")

    /** Texts of all nodes below the first node whose text starts with [prefix] (AP32: inside a block). */
    fun textsWithin(activity: Activity, prefix: String): List<String> {
        fun all(node: SemanticsNode): List<SemanticsNode> = node.children.flatMap { listOf(it) + all(it) }
        return all(nodeStartingWith(activity, prefix)).flatMap { it.texts() }
    }

    /** Labels of the custom accessibility actions of the first node whose text starts with [prefix]. */
    fun customActions(activity: Activity, prefix: String): List<String> =
        nodeStartingWith(activity, prefix).config.getOrNull(SemanticsActions.CustomActions).orEmpty().map { it.label }

    /** Clicks the element showing exactly [text] below the first node whose text starts with [prefix]. */
    fun clickWithin(activity: Activity, prefix: String, text: String) {
        fun all(node: SemanticsNode): List<SemanticsNode> = node.children.flatMap { listOf(it) + all(it) }
        val node = all(nodeStartingWith(activity, prefix)).firstOrNull { n -> n.texts().any { it == text } }
            ?: error("\"$text\" not found below \"$prefix…\"")
        val action = node.config.getOrNull(SemanticsActions.OnClick)?.action ?: error("\"$text\" is not clickable")
        action()
        settle(activity)
    }

    /** German hints in [texts], ignoring [userData] (titles and names are never translated). */
    fun germanIn(texts: List<String>, userData: Set<String> = emptySet()): List<String> =
        texts.filter { t -> userData.none { t.contains(it) } }.mapNotNull { t -> GermanText.find(t)?.let { "\"$t\" ($it)" } }
}
