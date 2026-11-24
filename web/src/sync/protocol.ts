/**
 * Protokoll nach docs/SYNC.md: Grenzen, Prüfen der Antworten, der eigentliche HTTP-Aufruf.
 *
 * Der Schlüssel steht nur im Rumpf der Anfrage. Diese Datei protokolliert nichts und gibt nach
 * außen nur Fehlercodes weiter, nie Texte aus Anfrage, Antwort oder Ausnahme.
 */
import type { SyncErrorCode } from '../core/repository';

export const PROTOCOL_VERSION = 1;
/** Höchstzahl Datensätze je Upload. */
export const MAX_UPLOAD_RECORDS = 200;
/** Der Rumpf einer Anfrage bleibt unter dieser Größe (UTF-8). */
export const MAX_BODY_BYTES = 8 * 1024 * 1024;
/** Größter Datensatz, den der Server annimmt (JSON, UTF-8). */
export const MAX_RECORD_BYTES = 32 * 1024;
export const MAX_ID_LENGTH = 64;
export const MAX_KEY_LENGTH = 512;
/** Wartezeiten nach dem 1., 2., 3. und jedem weiteren Fehler in Folge. */
export const RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000, 60_000, 300_000];

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ERROR_CODES: readonly SyncErrorCode[] = ['network', 'auth', 'version', 'bad_request', 'busy', 'server'];

const encoder = new TextEncoder();

export function utf8Length(text: string): number {
  return encoder.encode(text).length;
}

export function isSyncErrorCode(value: unknown): value is SyncErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Datensatz vom Server: beliebiges Objekt, von dem die vier Felder des Umschlags geprüft sind. */
export interface ServerRecord {
  readonly id: string;
  readonly type: string;
  readonly updatedAt: string;
  readonly deleted: boolean;
  readonly [field: string]: unknown;
}

/** Prüft nur den Umschlag; der Inhalt wird später mit `parseRecord` gelesen. Wirft nie. */
export function parseServerRecord(raw: unknown): ServerRecord | null {
  if (!isPlainObject(raw)) return null;
  const { id, type, updatedAt, deleted } = raw;
  if (typeof id !== 'string' || id.length < 1 || id.length > MAX_ID_LENGTH) return null;
  if (typeof type !== 'string' || type.length < 1) return null;
  if (typeof updatedAt !== 'string' || !INSTANT.test(updatedAt)) return null;
  if (typeof deleted !== 'boolean') return null;
  return raw as ServerRecord;
}

export interface SyncOk {
  ok: true;
  epoch: string;
  cursor: number;
  more: boolean;
  /** Nur Datensätze mit gültigem Umschlag; andere lassen sich nicht ablegen und entfallen. */
  changes: ServerRecord[];
}

export interface PingOk {
  ok: true;
  epoch: string;
  cursor: number;
}

export interface ServerError {
  ok: false;
  error: SyncErrorCode;
}

/** Antwort `purge` (SYNC.md „Aufräumen“): kein Fehler im üblichen Sinn, sondern ein Auftrag. */
export interface SyncPurge {
  ok: false;
  error: 'purge';
  epoch: string;
  purgedBefore: string;
  purgedCursor: number;
}

/** Streng `JJJJ-MM-TTThh:mm:ss.sssZ` mit echtem Datum. */
export function isStrictInstant(value: unknown): value is string {
  if (typeof value !== 'string' || !INSTANT.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value;
}

function parsePurge(raw: Record<string, unknown>): SyncPurge | ServerError {
  const { epoch, purgedBefore, purgedCursor } = raw;
  if (typeof epoch !== 'string' || epoch.length === 0 || !isStrictInstant(purgedBefore)) {
    return { ok: false, error: 'server' };
  }
  if (typeof purgedCursor !== 'number' || !Number.isSafeInteger(purgedCursor) || purgedCursor < 0) {
    return { ok: false, error: 'server' };
  }
  return { ok: false, error: 'purge', epoch, purgedBefore, purgedCursor };
}

function parseHead(raw: unknown): { epoch: string; cursor: number; body: Record<string, unknown> } | ServerError {
  if (!isPlainObject(raw)) return { ok: false, error: 'server' };
  if (raw.ok === false) {
    // Unbekannte Fehlertexte (und `network`, das der Server nie meldet) zählen als Serverfehler.
    const error = isSyncErrorCode(raw.error) && raw.error !== 'network' ? raw.error : 'server';
    return { ok: false, error };
  }
  const { epoch, cursor } = raw;
  if (raw.ok !== true || typeof epoch !== 'string' || epoch.length === 0) return { ok: false, error: 'server' };
  if (typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0) return { ok: false, error: 'server' };
  return { epoch, cursor, body: raw };
}

/** Liest die Antwort auf `sync`. Unbrauchbarer Aufbau → Fehler `server`. Wirft nie. */
export function parseSyncResponse(raw: unknown): SyncOk | SyncPurge | ServerError {
  if (isPlainObject(raw) && raw.ok === false && raw.error === 'purge') return parsePurge(raw);
  const head = parseHead(raw);
  if ('ok' in head) return head;
  const { changes, more } = head.body;
  if (!Array.isArray(changes) || typeof more !== 'boolean') return { ok: false, error: 'server' };
  const valid: ServerRecord[] = [];
  for (const item of changes) {
    const record = parseServerRecord(item);
    if (record !== null) valid.push(record);
  }
  return { ok: true, epoch: head.epoch, cursor: head.cursor, more, changes: valid };
}

/** Liest die Antwort auf `ping`. */
export function parsePingResponse(raw: unknown): PingOk | ServerError {
  const head = parseHead(raw);
  if ('ok' in head) return head;
  return { ok: true, epoch: head.epoch, cursor: head.cursor };
}

export function pingBody(key: string, deviceId: string): string {
  return JSON.stringify({ v: PROTOCOL_VERSION, key, action: 'ping', deviceId });
}

/**
 * Anfang und Ende eines `sync`-Rumpfs; dazwischen stehen die Datensätze, mit Komma getrennt.
 * `purgedBefore`: der schon angewendete Aufräumstand, immer mitgesendet (auch `null`).
 */
export function syncBodyFrame(
  key: string,
  deviceId: string,
  cursor: number,
  purgedBefore: string | null,
): { head: string; tail: string } {
  const head = JSON.stringify({ v: PROTOCOL_VERSION, key, action: 'sync', deviceId, cursor, purgedBefore });
  return { head: `${head.slice(0, -1)},"changes":[`, tail: ']}' };
}

/**
 * Prüft eine Server-Adresse. Erlaubt ist `https:`; `http:` nur für den lokalen Testserver, damit
 * der Schlüssel nie unverschlüsselt das Gerät verlässt. Zugangsdaten in der Adresse sind verboten.
 */
export function normalizeServerUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.username !== '' || url.password !== '') return null;
  if (url.protocol === 'https:') return url.href;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return url.protocol === 'http:' && local ? url.href : null;
}

export interface TimerApi {
  setTimeout(handler: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export type CallResult = { ok: true; json: unknown } | { ok: false; error: SyncErrorCode };

/**
 * Sendet einen Rumpf per POST und liest die Antwort als JSON. Wirft nie.
 *
 * `text/plain` hält den Aufruf „einfach“ (keine Vorab-Anfrage). Apps Script antwortet mit 302 auf
 * eine zweite Adresse, die `fetch` selbst per GET abholt (`redirect: 'follow'`). Nicht erreichbar,
 * Zeitlimit, abgebrochen, keine JSON-Antwort (z. B. Anmeldeseite bei falscher Adresse) → `network`;
 * HTTP 5xx → `server`.
 */
export async function callServer(
  fetchFn: FetchLike,
  url: string,
  body: string,
  timeoutMs: number,
  timers: TimerApi,
  signal?: AbortSignal,
): Promise<CallResult> {
  if (signal?.aborted) return { ok: false, error: 'network' };
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timeout = timers.setTimeout(abort, timeoutMs);
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    if (response.status >= 500) return { ok: false, error: 'server' };
    if (!response.ok) return { ok: false, error: 'network' };
    // Das Zeitlimit gilt auch für das Lesen des Rumpfs.
    const text = await response.text();
    return { ok: true, json: JSON.parse(text) as unknown };
  } catch {
    // Bewusst ohne Weitergabe der Ausnahme: Meldungen können Teile von Adresse oder Rumpf enthalten.
    return { ok: false, error: 'network' };
  } finally {
    timers.clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}
