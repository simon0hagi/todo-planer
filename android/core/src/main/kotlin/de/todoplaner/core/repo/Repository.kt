package de.todoplaner.core.repo

import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Record
import de.todoplaner.core.model.RecordRef
import kotlinx.coroutines.flow.StateFlow
import java.time.Instant

/*
 * Schnittstelle zwischen Oberfläche und Datenhaltung. Gegenstück zu web/src/core/repository.ts.
 * Änderungen nur durch den Orchestrator.
 *
 * Die Oberfläche kennt nur diese beiden Schnittstellen. Umsetzungen:
 * - AP6: Room + Abgleich (Modul :data)
 * - AP7: eine einfache Fassung im Arbeitsspeicher für Entwicklung und Tests
 */

interface Repository {
    /** Aktueller Datenbestand, einschließlich gelöschter Datensätze. */
    val snapshot: StateFlow<DataSnapshot>

    /**
     * Speichert neue oder geänderte Datensätze in einem Schritt (alle oder keiner).
     *
     * Der Aufrufer übergibt vollständige Datensätze. Die Umsetzung
     * - setzt `updatedAt` auf jetzt, mindestens 1 ms nach dem bisherigen Wert,
     * - erhält unbekannte Felder der gespeicherten Rohfassung,
     * - markiert die Datensätze als noch nicht hochgeladen,
     * - stößt den Abgleich an.
     *
     * Ist ein Datensatz ungültig (`parseRecord`) oder als JSON größer als 32 KiB, wird nichts
     * geschrieben und eine `IllegalArgumentException` geworfen.
     *
     * Löschen = Datensatz mit `deleted = true` schreiben. Der Aufrufer liefert alle
     * Folge-Änderungen selbst mit (siehe `deleteCascade` in der Logik).
     */
    suspend fun write(records: List<Record>)

    /**
     * „Endgültig löschen“ (AP20, DATENMODELL „Grabstein“): Ersetzt die gespeicherte Rohfassung
     * jedes genannten Datensatzes in einem Schritt (alle oder keiner) durch
     * `{ type, id, createdAt, updatedAt, deleted: true }` – **nicht** über `mergeRecord`, also ohne
     * Inhalt und ohne unbekannte Felder. `createdAt` bleibt, `updatedAt` folgt der Regel von
     * [write], die Datensätze gelten als noch nicht hochgeladen, der Abgleich wird angestoßen.
     *
     * Grabsteine sind nach `parseRecord` ungültig und fehlen deshalb in [snapshot].
     *
     * Unbekannte ids werden übergangen. Ist ein genannter Datensatz nicht gelöscht oder von anderer
     * Art, wird nichts geschrieben und eine `IllegalArgumentException` geworfen.
     */
    suspend fun writeTombstones(refs: List<RecordRef>)
}

enum class SyncState { UNPAIRED, IDLE, SYNCING, ERROR }

enum class SyncErrorCode { NETWORK, AUTH, VERSION, BAD_REQUEST, BUSY, SERVER }

data class SyncStatus(
    val state: SyncState = SyncState.UNPAIRED,
    /** Letzter erfolgreicher Abgleich. */
    val lastSyncAt: Instant? = null,
    /** Anzahl noch nicht hochgeladener Datensätze. */
    val pendingCount: Int = 0,
    val lastError: SyncErrorCode? = null,
    /** Aufräumstand des Servers, den dieses Gerät angewendet hat (AP21, Diagnose „Aufgeräumt bis“). */
    val purgedBefore: Instant? = null,
)

sealed interface PairResult {
    data object Ok : PairResult
    data class Failed(val error: SyncErrorCode) : PairResult
}

data class Pairing(val url: String, val key: String)

interface SyncControl {
    val status: StateFlow<SyncStatus>

    /** Prüft Adresse und Schlüssel per `ping` und speichert beides bei Erfolg. */
    suspend fun pair(url: String, key: String): PairResult

    /** Vergisst Adresse und Schlüssel. Die lokalen Daten bleiben erhalten. */
    suspend fun unpair()

    /** Adresse und Schlüssel; `null`, wenn nicht gekoppelt. */
    suspend fun pairing(): Pairing?

    /** Abgleich jetzt anstoßen (kehrt sofort zurück). */
    fun requestSync()
}
