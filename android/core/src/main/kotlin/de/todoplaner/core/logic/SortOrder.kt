package de.todoplaner.core.logic

import kotlin.math.abs

/*
 * Reihenfolge nach docs/LOGIK.md, Abschnitt 6. `null` = „kein Nachbar“.
 */

/** Abstand für neue Elemente am Rand und beim Durchnummerieren. */
const val SORT_ORDER_STEP: Double = 1024.0

/** Unterhalb dieses Abstands muss neu durchnummeriert werden. */
const val SORT_ORDER_MIN_GAP: Double = 0.000001

/**
 * `sortOrder` für ein Element zwischen [before] und [after]: kein Nachbar → 1024; nur [before] →
 * [before] + 1024; nur [after] → [after] − 1024; beide → Mittelwert.
 */
fun sortOrderBetween(before: Double?, after: Double?): Double = when {
    before == null && after == null -> SORT_ORDER_STEP
    after == null -> before!! + SORT_ORDER_STEP
    before == null -> after - SORT_ORDER_STEP
    else -> (before + after) / 2
}

/** Wahr, wenn beide Nachbarn vorhanden sind und ihr Abstand kleiner als 0,000001 ist. */
fun needsRenumber(before: Double?, after: Double?): Boolean =
    before != null && after != null && abs(after - before) < SORT_ORDER_MIN_GAP

/** Neue Werte für eine Liste mit [n] Elementen: 1024, 2048, …; `n ≤ 0` → leer. */
fun renumber(n: Int): List<Double> = (1..n.coerceAtLeast(0)).map { it * SORT_ORDER_STEP }
