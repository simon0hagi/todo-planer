/**
 * Angezeigter Zeitraum des Planers – wie der `View`-Zustand in android/.../PlannerViewModel.kt.
 * `anchor` `null` = folgt „heute“ (bis geblättert wird). `wide` = breite Ansicht (ab 900 px):
 * dort gilt `wideMode` (Vorgabe Woche, auch Tag und 3 Tage wählbar), schmal `narrowMode`
 * (Tag oder 3 Tage). Android kennt breit nur die Woche (siehe Bericht AP8).
 */
import type { LocalDate } from '../../../core/model';
import { shiftAnchor, type PlannerMode } from './planner';

export type NarrowMode = Exclude<PlannerMode, 'week'>;

export interface PlannerView {
  anchor: LocalDate | null;
  wide: boolean;
  narrowMode: NarrowMode;
  wideMode: PlannerMode;
  query: string;
}

export const INITIAL_VIEW: PlannerView = { anchor: null, wide: false, narrowMode: 'day', wideMode: 'week', query: '' };

export function viewMode(v: PlannerView): PlannerMode {
  return v.wide ? v.wideMode : v.narrowMode;
}

export function viewAnchor(v: PlannerView, today: LocalDate): LocalDate {
  return v.anchor ?? today;
}

export function pageView(v: PlannerView, today: LocalDate, direction: 1 | -1): PlannerView {
  return { ...v, anchor: shiftAnchor(viewAnchor(v, today), viewMode(v), direction) };
}

export function resetToToday(v: PlannerView): PlannerView {
  return { ...v, anchor: null };
}

/** Umschalten zwischen Tag und 3 Tagen (schmale Ansicht); Woche ist dort nicht wählbar. */
export function withNarrowMode(v: PlannerView, mode: PlannerMode): PlannerView {
  return mode === 'week' ? v : { ...v, narrowMode: mode };
}

/** Ansicht wählen: breit alle drei, schmal nur Tag und 3 Tage. */
export function withMode(v: PlannerView, mode: PlannerMode): PlannerView {
  return v.wide ? { ...v, wideMode: mode } : withNarrowMode(v, mode);
}

/** Wählbare Ansichten für die aktuelle Breite. */
export function availableModes(v: PlannerView): PlannerMode[] {
  return v.wide ? ['day', 'threeDays', 'week'] : ['day', 'threeDays'];
}
