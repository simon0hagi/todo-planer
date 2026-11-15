package de.todoplaner.app

import de.todoplaner.core.Core
import org.junit.Assert.assertEquals
import org.junit.Test

/** Phase 0: belegt, dass :app Tests ausführt und :core über :data erreicht. */
class SmokeTest {
    @Test
    fun `core ist erreichbar`() {
        assertEquals(1, Core.SYNC_PROTOCOL_VERSION)
    }
}
