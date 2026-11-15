package de.todoplaner.data.db

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.Upsert

/** Ausgangspunkt aus Phase 0 (belegt, dass Room + KSP bauen). Ausbau in AP6. */
@Dao
interface RecordDao {
    @Upsert
    suspend fun upsert(records: List<RecordEntity>)

    @Query("SELECT * FROM records WHERE dirty = 1 ORDER BY updated_at LIMIT :limit")
    suspend fun dirty(limit: Int): List<RecordEntity>
}

@Database(entities = [RecordEntity::class], version = 1, exportSchema = true)
abstract class AppDatabase : RoomDatabase() {
    abstract fun records(): RecordDao
}
