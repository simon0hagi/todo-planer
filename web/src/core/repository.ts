/**
 * Schnittstelle zwischen Oberfläche und Datenhaltung. Änderungen nur durch den Orchestrator.
 *
 * Die Oberfläche kennt nur diese beiden Schnittstellen. Umsetzungen:
 * - AP3: Dexie + Abgleich (`web/src/sync/`)
 * - AP4: eine einfache Fassung im Arbeitsspeicher für Entwicklung und Tests
 */
import type { AppRecord, DataSnapshot, Instant, RecordRef } from './model';

export interface Repository {
  /**
   * Aktueller Datenbestand, einschließlich gelöschter Datensätze. Liefert dieselbe
   * Objekt-Referenz, solange sich nichts geändert hat (passend zu `useSyncExternalStore`).
   */
  getSnapshot(): DataSnapshot;

  /** Meldet jede Änderung des Datenbestands (lokal oder durch Abgleich). Rückgabe: abmelden. */
  subscribe(listener: () => void): () => void;

  /**
   * Speichert neue oder geänderte Datensätze in einem Schritt (alle oder keiner).
   *
   * Der Aufrufer übergibt vollständige Datensätze. Die Umsetzung
   * - setzt `updatedAt` auf jetzt, mindestens 1 ms nach dem bisherigen Wert,
   * - erhält unbekannte Felder der gespeicherten Rohfassung,
   * - markiert die Datensätze als noch nicht hochgeladen,
   * - stößt den Abgleich an.
   *
   * Ist ein Datensatz ungültig (`parseRecord`) oder als JSON größer als 32 KiB, wird nichts
   * geschrieben und die Zusage mit einem Fehler abgelehnt.
   *
   * Löschen = Datensatz mit `deleted: true` schreiben. Der Aufrufer liefert alle Folge-Änderungen
   * selbst mit (siehe `deleteCascade` in der Logik).
   */
  write(records: AppRecord[]): Promise<void>;

  /**
   * „Endgültig löschen“ (AP20, DATENMODELL „Grabstein“): Ersetzt die gespeicherte Rohfassung jedes
   * genannten Datensatzes in einem Schritt (alle oder keiner) durch
   * `{ type, id, createdAt, updatedAt, deleted: true }` – **nicht** über `mergeRecord`, also ohne
   * Inhalt und ohne unbekannte Felder. `createdAt` bleibt, `updatedAt` folgt der Regel von `write`,
   * die Datensätze werden als noch nicht hochgeladen markiert und der Abgleich wird angestoßen.
   *
   * Grabsteine sind nach `parseRecord` ungültig und fehlen deshalb im Schnappschuss.
   *
   * Unbekannte ids werden übergangen. Ist ein genannter Datensatz nicht gelöscht oder von anderer
   * Art, wird nichts geschrieben und die Zusage abgelehnt.
   */
  writeTombstones(refs: readonly RecordRef[]): Promise<void>;
}

export type SyncState = 'unpaired' | 'idle' | 'syncing' | 'error';

export type SyncErrorCode = 'network' | 'auth' | 'version' | 'bad_request' | 'busy' | 'server';

export interface SyncStatus {
  state: SyncState;
  /** Letzter erfolgreicher Abgleich. */
  lastSyncAt: Instant | null;
  /** Anzahl noch nicht hochgeladener Datensätze. */
  pendingCount: number;
  lastError: SyncErrorCode | null;
  /** Aufräumstand des Servers, den dieses Gerät angewendet hat (AP21, Diagnose „Aufgeräumt bis“). */
  purgedBefore: Instant | null;
}

export type PairResult = { ok: true } | { ok: false; error: SyncErrorCode };

export interface SyncControl {
  /** Wie `Repository.getSnapshot`: gleiche Referenz, solange unverändert. */
  getStatus(): SyncStatus;
  subscribe(listener: () => void): () => void;

  /** Prüft Adresse und Schlüssel per `ping` und speichert beides bei Erfolg. */
  pair(url: string, key: string): Promise<PairResult>;

  /** Vergisst Adresse und Schlüssel. Die lokalen Daten bleiben erhalten. */
  unpair(): Promise<void>;

  /** Adresse und Schlüssel zum Anzeigen als QR-Code; `null`, wenn nicht gekoppelt. */
  getPairing(): Promise<{ url: string; key: string } | null>;

  /** Abgleich jetzt anstoßen (kehrt sofort zurück). */
  requestSync(): void;
}
