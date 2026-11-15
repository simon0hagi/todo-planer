/**
 * Anwenden einer Server-Antwort auf den lokalen Stand – docs/SYNC.md, „Ein Abgleich“, Schritte 3–6.
 * Reine Funktion ohne Datenbank; Testfälle: spec/vectors/sync-client.json.
 *
 * Gelesen werden von jedem Datensatz nur `id` und `updatedAt`. Zeitpunkte haben das feste Format
 * `JJJJ-MM-TTThh:mm:ss.sssZ` und lassen sich deshalb als Text vergleichen. Die Umsetzung mit
 * Datenbank (engine.ts) übergibt nur die betroffenen lokalen Datensätze (gesendete und in der
 * Antwort enthaltene); alle anderen bleiben unberührt.
 */

export interface RecordStamp {
  readonly id: string;
  readonly updatedAt: string;
}

export interface LocalEntry<T extends RecordStamp = RecordStamp> {
  dirty: boolean;
  record: T;
}

export interface ApplyState<L extends RecordStamp> {
  cursor: number;
  /** `null`, solange noch keine Antwort eines Servers verarbeitet wurde. */
  epoch: string | null;
  records: readonly LocalEntry<L>[];
}

/** Die für die Schritte 3–6 nötigen Teile einer erfolgreichen Antwort. */
export interface ApplyResponse<R extends RecordStamp> {
  epoch: string;
  cursor: number;
  changes: readonly R[];
}

/** Was sich gegenüber der Eingabe geändert hat (für das Schreiben in die Datenbank). */
export interface AppliedChange<R extends RecordStamp> {
  id: string;
  dirty: boolean;
  /** Fassung vom Server, die die lokale ersetzt; `null` = nur die Markierung hat sich geändert. */
  replacement: R | null;
}

export interface ApplyResult<L extends RecordStamp, R extends RecordStamp> {
  cursor: number;
  epoch: string;
  /** Neue `epoch`: Antwort verworfen, alles dirty, Abgleich sofort neu starten. */
  restart: boolean;
  /** Neuer Stand der übergebenen und der neu hinzugekommenen Datensätze, nach `id` sortiert. */
  records: LocalEntry<L | R>[];
  changes: AppliedChange<R>[];
}

interface Slot<L, R> {
  dirty: boolean;
  record: L | R;
  wasDirty: boolean | null;
  replacement: R | null;
}

function byId(a: { record: RecordStamp }, b: { record: RecordStamp }): number {
  // Vergleich nach UTF-16-Codeeinheiten (LOGIK.md 9), nicht sprachabhängig.
  return a.record.id < b.record.id ? -1 : a.record.id > b.record.id ? 1 : 0;
}

export function applySyncResponse<L extends RecordStamp, R extends RecordStamp>(
  state: ApplyState<L>,
  sent: readonly RecordStamp[],
  response: ApplyResponse<R>,
): ApplyResult<L, R> {
  // Schritt 3: anderer Datenbestand auf dem Server → alles erneut hochladen.
  if (state.epoch !== null && state.epoch !== response.epoch) {
    return {
      cursor: 0,
      epoch: response.epoch,
      restart: true,
      records: state.records.map((e) => ({ dirty: true, record: e.record })).sort(byId),
      changes: state.records.filter((e) => !e.dirty).map((e) => ({ id: e.record.id, dirty: true, replacement: null })),
    };
  }

  const slots = new Map<string, Slot<L, R>>();
  for (const e of state.records) {
    slots.set(e.record.id, { dirty: e.dirty, record: e.record, wasDirty: e.dirty, replacement: null });
  }

  // Schritt 4: bestätigt ist nur, was seit dem Senden nicht erneut geändert wurde.
  for (const s of sent) {
    const slot = slots.get(s.id);
    if (slot && slot.record.updatedAt === s.updatedAt) slot.dirty = false;
  }

  // Schritt 5.
  for (const remote of response.changes) {
    const slot = slots.get(remote.id);
    if (!slot) {
      slots.set(remote.id, { dirty: false, record: remote, wasDirty: null, replacement: remote });
    } else if (!slot.dirty || remote.updatedAt > slot.record.updatedAt) {
      slot.dirty = false;
      slot.record = remote;
      slot.replacement = remote;
    }
  }

  const records: LocalEntry<L | R>[] = [];
  const changes: AppliedChange<R>[] = [];
  for (const [id, slot] of slots) {
    records.push({ dirty: slot.dirty, record: slot.record });
    if (slot.replacement !== null || slot.dirty !== slot.wasDirty) {
      changes.push({ id, dirty: slot.dirty, replacement: slot.replacement });
    }
  }
  records.sort(byId);

  // Schritt 6.
  return { cursor: response.cursor, epoch: response.epoch, restart: false, records, changes };
}
