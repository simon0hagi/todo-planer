package de.todoplaner.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.work.NetworkType
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.ListenableWorker
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import de.todoplaner.core.repo.SyncErrorCode
import de.todoplaner.core.repo.SyncState
import de.todoplaner.data.db.AppDatabase
import de.todoplaner.data.db.MetaEntity
import de.todoplaner.data.sync.BackgroundSync
import de.todoplaner.data.sync.SyncOutcome
import de.todoplaner.data.sync.SyncWorker
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/** Android-Teile, soweit sie sich mit Robolectric auf der JVM prüfen lassen. */
@RunWith(RobolectricTestRunner::class)
class AndroidWiringTest {
    private val context: Context get() = RuntimeEnvironment.getApplication()

    @Test
    fun `Migration 1 nach 2 behaelt die Datensaetze und legt Meta-Tabelle und Index an`() = runBlocking {
        // Datenbank in Fassung 1 (Phase 0), wie in schemas/…/1.json exportiert.
        val file = context.getDatabasePath("migration-test.db")
        file.parentFile?.mkdirs()
        SQLiteDatabase.openOrCreateDatabase(file, null).use { v1 ->
            v1.execSQL(
                "CREATE TABLE IF NOT EXISTS `records` (`id` TEXT NOT NULL, `type` TEXT NOT NULL, `updated_at` TEXT NOT NULL, " +
                    "`deleted` INTEGER NOT NULL, `dirty` INTEGER NOT NULL, `json` TEXT NOT NULL, PRIMARY KEY(`id`))",
            )
            v1.execSQL("CREATE TABLE IF NOT EXISTS room_master_table (id INTEGER PRIMARY KEY,identity_hash TEXT)")
            v1.execSQL("INSERT OR REPLACE INTO room_master_table (id,identity_hash) VALUES(42, '9d939feb12af88d32aa092b47c17c7a7')")
            v1.execSQL(
                "INSERT INTO records VALUES ('a', 'task', '2026-11-15T10:00:00.000Z', 0, 1, ?)",
                arrayOf("""{"id":"a","type":"task","zukunft":7}"""),
            )
            v1.version = 1
        }

        // Room prüft nach der Migration das ganze Schema gegen die Entitäten und wirft bei Abweichung.
        val db = AppDatabase.open(context, "migration-test.db")
        try {
            val row = db.records().all().single()
            assertEquals("a", row.id)
            assertTrue(row.dirty)
            assertEquals("""{"id":"a","type":"task","zukunft":7}""", row.json)
            assertEquals(listOf(row), db.records().dirty(10))
            db.meta().put(listOf(MetaEntity("cursor", "5")))
            assertEquals(listOf(MetaEntity("cursor", "5")), db.meta().all())
            assertEquals(2, db.openHelper.readableDatabase.version)
        } finally {
            db.close()
        }
    }

    @Test
    fun `Hintergrund-Arbeit - einmal angemeldet, etwa alle 15 min, nur mit Netz`() {
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        BackgroundSync.schedule(context)
        BackgroundSync.schedule(context)
        val infos = WorkManager.getInstance(context).getWorkInfosForUniqueWork(BackgroundSync.WORK_NAME).get()
        val info = infos.single()
        assertEquals(WorkInfo.State.ENQUEUED, info.state)
        assertEquals(NetworkType.CONNECTED, info.constraints.requiredNetworkType)
        assertEquals(15 * 60_000L, info.periodicityInfo?.repeatIntervalMillis)
    }

    @Test
    fun `Ergebnis der Hintergrund-Arbeit - nur voruebergehende Fehler werden wiederholt`() {
        val retry = ListenableWorker.Result.retry()
        val success = ListenableWorker.Result.success()
        assertEquals(success, SyncWorker.toResult(SyncOutcome.Success))
        assertEquals(success, SyncWorker.toResult(SyncOutcome.Unpaired))
        assertEquals(success, SyncWorker.toResult(SyncOutcome.Halted))
        for (code in SyncErrorCode.entries) {
            val transient = code in setOf(SyncErrorCode.NETWORK, SyncErrorCode.BUSY, SyncErrorCode.SERVER)
            assertEquals(code.name, if (transient) retry else success, SyncWorker.toResult(SyncOutcome.Failed(code)))
        }
    }

    @Test
    fun `Einstieg DataModule - ein Exemplar, laedt, schreibt, meldet die Hintergrund-Arbeit an`() = runBlocking {
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        val module = DataModule.get(context)
        assertSame(module, DataModule.get(context))
        assertSame(module, DataModule.create(context))
        withTimeout(30_000) { module.awaitLoaded() }

        assertEquals(SyncState.UNPAIRED, module.syncControl.status.value.state)
        assertNull(module.syncControl.pairing())
        module.repository.write(listOf(task("a", "über den Einstieg")))
        assertEquals("über den Einstieg", module.repository.snapshot.value.tasks.single().title)
        assertEquals(1, module.syncControl.status.value.pendingCount)

        assertEquals(1, WorkManager.getInstance(context).getWorkInfosForUniqueWork(BackgroundSync.WORK_NAME).get().size)
        // Die Hintergrund-Arbeit läuft über denselben Einstieg; ohne Kopplung ist sie sofort fertig.
        val worker = TestListenableWorkerBuilder<SyncWorker>(context).build()
        assertEquals(ListenableWorker.Result.success(), worker.doWork())
    }
}
