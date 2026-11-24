package de.todoplaner.data.db

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Dao
interface RecordDao {
    @Upsert
    suspend fun upsert(records: List<RecordEntity>)

    @Query("SELECT * FROM records")
    suspend fun all(): List<RecordEntity>

    /** Höchstens [MAX_IDS_PER_QUERY] ids je Aufruf (Grenze für gebundene Werte in SQLite). */
    @Query("SELECT * FROM records WHERE id IN (:ids)")
    suspend fun byIds(ids: List<String>): List<RecordEntity>

    /** Noch nicht hochgeladene Datensätze, älteste Änderung zuerst. */
    @Query("SELECT * FROM records WHERE dirty = 1 ORDER BY updated_at, id LIMIT :limit")
    suspend fun dirty(limit: Int): List<RecordEntity>

    @Query("SELECT COUNT(*) FROM records WHERE dirty = 1")
    suspend fun dirtyCount(): Int

    @Query("UPDATE records SET dirty = 1")
    suspend fun markAllDirty()

    /** Endgültig entfernen (AP21); höchstens [MAX_IDS_PER_QUERY] ids je Aufruf. */
    @Query("DELETE FROM records WHERE id IN (:ids)")
    suspend fun deleteByIds(ids: List<String>)

    companion object {
        const val MAX_IDS_PER_QUERY = 500
    }
}

@Dao
interface MetaDao {
    @Query("SELECT * FROM meta")
    suspend fun all(): List<MetaEntity>

    @Upsert
    suspend fun put(values: List<MetaEntity>)

    @Query("DELETE FROM meta WHERE name = :name")
    suspend fun delete(name: String)
}

/**
 * Lokale Datenbank. Schema-Fassungen liegen exportiert unter `data/schemas`; jede Änderung
 * bekommt eine neue Nummer und eine [Migration] in [MIGRATIONS]. Zerstörende Migration ist
 * bewusst nicht erlaubt: In der Datenbank liegen Änderungen, die noch nicht hochgeladen sind.
 */
@Database(entities = [RecordEntity::class, MetaEntity::class], version = 2, exportSchema = true)
abstract class AppDatabase : RoomDatabase() {
    abstract fun records(): RecordDao
    abstract fun meta(): MetaDao

    companion object {
        const val FILE_NAME = "todoplaner.db"

        /** Fassung 1 (Phase 0: nur `records`) → 2: Meta-Werte und Index für die Upload-Auswahl. */
        val MIGRATION_1_2: Migration = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("CREATE TABLE IF NOT EXISTS `meta` (`name` TEXT NOT NULL, `value` TEXT NOT NULL, PRIMARY KEY(`name`))")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_records_dirty_updated_at` ON `records` (`dirty`, `updated_at`)")
            }
        }

        val MIGRATIONS: Array<Migration> = arrayOf(MIGRATION_1_2)

        fun open(context: Context, name: String = FILE_NAME): AppDatabase =
            Room.databaseBuilder(context.applicationContext, AppDatabase::class.java, name)
                .addMigrations(*MIGRATIONS)
                .build()
    }
}
