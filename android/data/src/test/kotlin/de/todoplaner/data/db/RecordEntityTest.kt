package de.todoplaner.data.db

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Phase 0: belegt nur, dass Tests im Modul laufen. Datenbank- und Sync-Tests entstehen in AP6. */
class RecordEntityTest {
    @Test
    fun `Rohfassung bleibt beim Kopieren erhalten`() {
        val json = """{"id":"a","type":"task","zukunft":7}"""
        val entity = RecordEntity(
            id = "a",
            type = "task",
            updatedAt = "2026-11-15T10:00:00.000Z",
            deleted = false,
            dirty = true,
            json = json,
        )
        val confirmed = entity.copy(dirty = false)
        assertEquals(json, confirmed.json)
        assertTrue(entity.dirty && !confirmed.dirty)
    }
}
