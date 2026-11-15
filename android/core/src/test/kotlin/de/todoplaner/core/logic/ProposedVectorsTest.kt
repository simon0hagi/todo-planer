package de.todoplaner.core.logic

import de.todoplaner.core.testing.Vectors
import de.todoplaner.core.testing.dynamicTests
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Vorgeschlagene Testfälle aus spec/proposed (AP5). Der Orchestrator gleicht sie mit der
 * TypeScript-Umsetzung ab und übernimmt sie nach spec/vectors.
 */
class ProposedVectorsTest {
    private fun file(name: String): List<DynamicTest> =
        dynamicTests("spec/proposed/$name.json", Vectors.loadProposed(name))

    @TestFactory fun completeTask() = file("ap5-completeTask")

    @TestFactory fun reopenTask() = file("ap5-reopenTask")

    @TestFactory fun dayView() = file("ap5-dayView")

    @TestFactory fun projectView() = file("ap5-projectView")

    @TestFactory fun deleteCascade() = file("ap5-deleteCascade")

    @TestFactory fun sortOrderBetween() = file("ap5-sortOrderBetween")

    @TestFactory fun needsRenumber() = file("ap5-needsRenumber")

    @TestFactory fun renumber() = file("ap5-renumber")

    @TestFactory fun resolveSettings() = file("ap5-resolveSettings")

    @TestFactory fun localDate() = file("ap5-localDate")

    @TestFactory fun parseRecord() = file("ap5-parseRecord")

    @TestFactory fun mergeRecord() = file("ap5-mergeRecord")

    @Test
    fun `jede vorgeschlagene AP5-Datei hat einen Test`() {
        val covered = setOf(
            "ap5-completeTask", "ap5-reopenTask", "ap5-dayView", "ap5-projectView", "ap5-deleteCascade",
            "ap5-sortOrderBetween", "ap5-needsRenumber", "ap5-renumber", "ap5-resolveSettings",
            "ap5-localDate", "ap5-parseRecord", "ap5-mergeRecord",
        )
        assertEquals(covered, Vectors.listProposed().filter { it.startsWith("ap5-") }.toSet())
    }
}
