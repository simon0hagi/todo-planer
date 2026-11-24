package de.todoplaner.app

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import de.todoplaner.app.domain.ShareParsing
import de.todoplaner.app.domain.SharePrefill
import de.todoplaner.app.ui.nav.EditorRoute
import de.todoplaner.app.ui.share.ShareRoot
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * „Teilen an“ (AP18): nimmt `ACTION_SEND` mit `text/plain` an und öffnet die Schnelleingabe
 * (Editor für eine neue Aufgabe im Eingang) mit Titel und Beschreibung aus dem geteilten Text.
 *
 * Die Activity ist exportiert, alles aus dem Intent ist also fremde Eingabe: gelesen werden nur
 * `EXTRA_TEXT` und `EXTRA_SUBJECT` als Text, keine Dateien, keine `content://`-Adressen; die
 * Zerlegung ([ShareParsing]) säubert und kürzt. Gespeichert wird erst mit „Speichern“.
 *
 * Eigene Task (`singleTask`, eigene `taskAffinity`): Nach Speichern oder Abbrechen endet sie, und
 * man ist wieder in der teilenden App. Ein weiteres Teilen, während die Schnelleingabe noch offen
 * ist, landet in [onNewIntent] derselben Instanz – es gibt nie zwei Editoren.
 */
class ShareActivity : AppActivity() {
    /** Neu geteilter Text bei schon offener Schnelleingabe; die Oberfläche leert es danach. */
    private val incoming = MutableStateFlow<EditorRoute?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Nach Drehen oder Prozess-Neustart stellt die Oberfläche ihren eigenen Stand wieder her;
        // der ursprüngliche Intent dient nur als Rückfall.
        val initial = routeFor(intent)
        if (savedInstanceState == null && initial == null) {
            nothingToShare()
            finish()
            return
        }
        setAppContent { ShareRoot(container, initial, incoming, onFinish = ::finishShare) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val route = routeFor(intent)
        if (route == null) nothingToShare() else incoming.value = route
    }

    private fun finishShare(saved: Boolean) {
        if (isFinishing) return
        if (saved) Toast.makeText(applicationContext, R.string.share_saved, Toast.LENGTH_SHORT).show()
        finish()
    }

    private fun nothingToShare() {
        Toast.makeText(applicationContext, R.string.share_nothing, Toast.LENGTH_SHORT).show()
    }

    private fun routeFor(intent: Intent?): EditorRoute? {
        val prefill = readShare(intent) ?: return null
        // Ziel ist der Eingang ohne Deadline: keine weiteren Vorgaben.
        return EditorRoute(title = prefill.title, description = prefill.description, nonce = System.nanoTime())
    }

    companion object {
        /** Nur `ACTION_SEND` mit `text/plain`; `null`, wenn nichts Übernehmbares darin steht. */
        internal fun readShare(intent: Intent?): SharePrefill? {
            if (intent == null || intent.action != Intent.ACTION_SEND) return null
            val type = intent.type?.substringBefore(';')?.trim()?.lowercase()
            if (type != "text/plain") return null
            val (text, subject) = try {
                // Falscher Typ ergibt null (Bundle prüft selbst); kaputte Pakete werfen beim Entpacken.
                intent.getCharSequenceExtra(Intent.EXTRA_TEXT) to intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT)
            } catch (e: RuntimeException) {
                return null
            }
            return ShareParsing.parse(text, subject)
        }
    }
}
