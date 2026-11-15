package de.todoplaner.data.db

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * Ausgangspunkt aus Phase 0, darf in AP6 umgebaut werden.
 *
 * Ein Datensatz, wie er vom Server kommt bzw. dorthin geht: Die Rohfassung [json] bleibt immer
 * vollständig erhalten, damit unbekannte Felder nicht verloren gehen (docs/DATENMODELL.md).
 * [dirty] = noch nicht bestätigt hochgeladen (docs/SYNC.md).
 */
@Entity(tableName = "records")
data class RecordEntity(
    @PrimaryKey val id: String,
    val type: String,
    @ColumnInfo(name = "updated_at") val updatedAt: String,
    val deleted: Boolean,
    val dirty: Boolean,
    val json: String,
)
