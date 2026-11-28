/**
 * Anlegen im Planer (W20, nur Website): Zeitraum aus Ziehen oder Klick auf freier Fläche einer
 * Tagesspalte. Reine Funktionen in Minuten des Tages (lokale Wanduhrzeit).
 */
import { MINUTES_PER_DAY, MIN_BLOCK_MIN, SNAP_MIN } from './planner';

export interface CreateRange {
  startMin: number;
  endMin: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Gezogener Zeitraum zwischen der gedrückten Minute `fromMin` und der aktuellen `toMin` (auch nach
 * oben): Beginn auf 15 min abgerundet, Ende aufgerundet, damit beide berührten Felder dazugehören;
 * mindestens 15 min, höchstens bis 24:00 dieses Tages.
 */
export function dragCreateRange(fromMin: number, toMin: number): CreateRange {
  const lo = Math.min(fromMin, toMin);
  const hi = Math.max(fromMin, toMin);
  const startMin = clamp(Math.floor(lo / SNAP_MIN) * SNAP_MIN, 0, MINUTES_PER_DAY - SNAP_MIN);
  const endMin = clamp(Math.ceil(hi / SNAP_MIN) * SNAP_MIN, startMin + MIN_BLOCK_MIN, MINUTES_PER_DAY);
  return { startMin, endMin };
}

/**
 * Einfacher Klick (unter 4 px Bewegung): Beginn auf die angeklickte Zeit, auf 15 min abgerundet;
 * Länge `defaultBlockMin`, am Tagesende gekappt.
 */
export function clickCreateRange(atMin: number, defaultBlockMin: number): CreateRange {
  const startMin = clamp(Math.floor(atMin / SNAP_MIN) * SNAP_MIN, 0, MINUTES_PER_DAY - SNAP_MIN);
  const length = Math.max(Math.round(defaultBlockMin), 1);
  return { startMin, endMin: Math.min(startMin + length, MINUTES_PER_DAY) };
}
