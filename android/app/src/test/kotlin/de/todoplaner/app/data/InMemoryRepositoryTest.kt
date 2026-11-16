package de.todoplaner.app.data

import de.todoplaner.app.FakeClock
import de.todoplaner.app.T0
import de.todoplaner.app.project
import de.todoplaner.app.task
import de.todoplaner.core.model.DataSnapshot
import de.todoplaner.core.model.Settings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.time.Instant
import java.util.Collections

class InMemoryRepositoryTest {
    private val clock = FakeClock(Instant.parse("2026-11-15T10:00:00.000Z"))

    @Test
    fun `an invalid record is rejected and nothing is written`() = runTest {
        val repo = InMemoryRepository(clock::now)
        try {
            // Titel muss 1 bis 500 Zeichen haben (DATENMODELL.md).
            repo.write(listOf(task("ok"), task("bad", title = "")))
            fail("expected IllegalArgumentException")
        } catch (e: IllegalArgumentException) {
            // erwartet
        }
        assertEquals(DataSnapshot(), repo.snapshot.value)
        assertEquals(0, repo.pendingCount.value)
    }

    @Test
    fun `a record larger than 32 KiB is rejected and nothing is written`() = runTest {
        val repo = InMemoryRepository(clock::now)
        // 9 000 Zeichen zu je 4 Byte: innerhalb der Zeichengrenze, aber über 32 KiB.
        val big = task("big", description = "\uD83D\uDE00".repeat(9_000))
        assertTrue(InMemoryRepository.recordJsonBytes(big) > 32 * 1024)
        try {
            repo.write(listOf(task("ok"), big))
            fail("expected IllegalArgumentException")
        } catch (e: IllegalArgumentException) {
            // erwartet
        }
        assertEquals(DataSnapshot(), repo.snapshot.value)
    }

    @Test
    fun `a record just below 32 KiB is accepted`() = runTest {
        val repo = InMemoryRepository(clock::now)
        val base = InMemoryRepository.recordJsonBytes(task("fits"))
        val fits = task("fits", description = "\uD83D\uDE00".repeat((32 * 1024 - base) / 4))
        assertTrue(InMemoryRepository.recordJsonBytes(fits) <= 32 * 1024)
        repo.write(listOf(fits))
        assertEquals(1, repo.snapshot.value.tasks.size)
    }

    @Test
    fun `write sets updatedAt to now`() = runTest {
        val repo = InMemoryRepository(clock::now)
        repo.write(listOf(task("t1")))
        assertEquals(clock.instant, repo.snapshot.value.tasks.single().updatedAt)
        assertEquals(T0, repo.snapshot.value.tasks.single().createdAt)
    }

    @Test
    fun `updatedAt is at least 1 ms after the stored value`() = runTest {
        val repo = InMemoryRepository(clock::now)
        repo.write(listOf(task("t1")))
        repo.write(listOf(task("t1", title = "zwei")))
        val second = repo.snapshot.value.tasks.single()
        assertEquals("zwei", second.title)
        assertEquals(clock.instant.plusMillis(1), second.updatedAt)

        // Uhr geht zurück: trotzdem später als die gespeicherte Fassung
        clock.instant = clock.instant.minusSeconds(60)
        repo.write(listOf(task("t1", title = "drei")))
        assertEquals(second.updatedAt.plusMillis(1), repo.snapshot.value.tasks.single().updatedAt)

        // Uhr läuft weiter: wieder jetzt
        clock.instant = clock.instant.plusSeconds(3600)
        repo.write(listOf(task("t1", title = "vier")))
        assertEquals(clock.instant, repo.snapshot.value.tasks.single().updatedAt)
    }

    @Test
    fun `incoming updatedAt is ignored`() = runTest {
        val repo = InMemoryRepository(clock::now)
        repo.write(listOf(task("t1").copy(updatedAt = Instant.parse("2099-01-01T00:00:00Z"))))
        assertEquals(clock.instant, repo.snapshot.value.tasks.single().updatedAt)
    }

    @Test
    fun `settings record is stored as the single settings`() = runTest {
        val repo = InMemoryRepository(clock::now)
        repo.write(listOf(Settings(createdAt = T0, updatedAt = T0, dailyCapacityMin = 300)))
        repo.write(listOf(Settings(createdAt = T0, updatedAt = T0, dailyCapacityMin = 200)))
        assertEquals(200, repo.snapshot.value.settings?.dailyCapacityMin)
        assertEquals(clock.instant.plusMillis(1), repo.snapshot.value.settings?.updatedAt)
    }

    @Test
    fun `a write with a duplicate record changes nothing`() = runTest {
        val repo = InMemoryRepository(clock::now)
        repo.write(listOf(project("p1")))
        val before = repo.snapshot.value
        try {
            repo.write(listOf(task("t1"), task("t2"), task("t1", title = "doppelt")))
            fail("expected IllegalArgumentException")
        } catch (_: IllegalArgumentException) {
        }
        assertEquals(before, repo.snapshot.value)
        assertEquals(1, repo.pendingCount.value)
    }

    @Test
    fun `a write appears as one step to observers`() {
        val repo = InMemoryRepository(clock::now)
        val seen = Collections.synchronizedList(mutableListOf<DataSnapshot>())
        runBlocking {
            val observer = launch(Dispatchers.Default) { repo.snapshot.collect { seen += it } }
            withContext(Dispatchers.Default) {
                (0 until 200).map { i ->
                    async { repo.write(listOf(task("a$i"), task("b$i"), project("p$i"))) }
                }.awaitAll()
            }
            observer.cancel()
        }
        // Jede beobachtete Fassung enthält zu jedem i entweder alle drei Datensätze oder keinen.
        seen.forEach { snapshot ->
            val tasks = snapshot.tasks.map { it.id }.toSet()
            val projects = snapshot.projects.map { it.id }.toSet()
            (0 until 200).forEach { i ->
                val parts = listOf("a$i" in tasks, "b$i" in tasks, "p$i" in projects)
                assertTrue("partial write visible for $i", parts.all { it } || parts.none { it })
            }
        }
        assertEquals(400, repo.snapshot.value.tasks.size)
        assertEquals(600, repo.pendingCount.value)
    }

    @Test
    fun `write notifies the sync trigger`() = runTest {
        var calls = 0
        val repo = InMemoryRepository(clock::now, onWritten = { calls++ })
        repo.write(listOf(task("t1")))
        repo.write(emptyList())
        assertEquals(1, calls)
    }

    @Test
    fun `nextUpdatedAt rule`() {
        val now = Instant.parse("2026-11-15T10:00:00.000Z")
        assertEquals(now, InMemoryRepository.nextUpdatedAt(null, now))
        assertEquals(now, InMemoryRepository.nextUpdatedAt(now.minusSeconds(1), now))
        assertEquals(now.plusMillis(1), InMemoryRepository.nextUpdatedAt(now, now))
        assertEquals(now.plusSeconds(5).plusMillis(1), InMemoryRepository.nextUpdatedAt(now.plusSeconds(5), now))
    }
}
