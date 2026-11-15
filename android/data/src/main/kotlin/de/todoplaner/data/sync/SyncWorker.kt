package de.todoplaner.data.sync

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.data.DataModule
import java.util.concurrent.TimeUnit

/**
 * Abgleich im Hintergrund. Läuft über denselben [SyncEngine] wie im Vordergrund, also nie
 * gleichzeitig mit einem anderen Abgleich.
 */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = toResult(DataModule.get(applicationContext).backgroundSync())

    internal companion object {
        /** Vorübergehende Fehler: WorkManager versucht es mit eigener Wartezeit erneut. */
        fun toResult(outcome: SyncOutcome): Result = when (outcome) {
            is SyncOutcome.Failed -> when (outcome.error) {
                SyncErrorCode.NETWORK, SyncErrorCode.BUSY, SyncErrorCode.SERVER -> Result.retry()
                SyncErrorCode.AUTH, SyncErrorCode.VERSION, SyncErrorCode.BAD_REQUEST -> Result.success()
            }
            SyncOutcome.Success, SyncOutcome.Unpaired, SyncOutcome.Halted -> Result.success()
        }
    }
}

/** Anmeldung der Hintergrund-Arbeit: etwa alle 15 min (kürzer erlaubt Android nicht), nur mit Netz. */
object BackgroundSync {
    const val WORK_NAME = "todoplaner.sync"
    const val INTERVAL_MINUTES = 15L

    internal fun request(): PeriodicWorkRequest =
        PeriodicWorkRequestBuilder<SyncWorker>(INTERVAL_MINUTES, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()

    /** Mehrfacher Aufruf ist harmlos: Eine schon angemeldete Arbeit bleibt bestehen. */
    fun schedule(context: Context) {
        try {
            WorkManager.getInstance(context)
                .enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request())
        } catch (e: IllegalStateException) {
            // WorkManager ist nicht eingerichtet (die App hat die automatische Einrichtung
            // abgeschaltet): Dann gibt es keinen Hintergrund-Abgleich, alles andere läuft.
        }
    }
}
