package de.todoplaner.data.db

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Ein Datensatz, wie er vom Server kommt bzw. dorthin geht: Die Rohfassung [json] bleibt immer
 * vollständig erhalten, damit unbekannte Felder nicht verloren gehen (docs/DATENMODELL.md). Die
 * übrigen Spalten sind Auszüge daraus. [dirty] = noch nicht bestätigt hochgeladen (docs/SYNC.md).
 */
@Entity(tableName = "records", indices = [Index(value = ["dirty", "updated_at"], name = "index_records_dirty_updated_at")])
data class RecordEntity(
    @PrimaryKey val id: String,
    val type: String,
    @ColumnInfo(name = "updated_at") val updatedAt: String,
    val deleted: Boolean,
    val dirty: Boolean,
    val json: String,
)

/** Ein Meta-Wert des Abgleichs (`cursor`, `epoch`, `deviceId`, `lastSyncAt`, `lastError`). */
@Entity(tableName = "meta")
data class MetaEntity(
    @PrimaryKey val name: String,
    val value: String,
)
