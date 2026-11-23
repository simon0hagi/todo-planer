/**
 * Angezeigter Zeitraum des Planers – wie der `View`-Zustand in android/.../PlannerViewModel.kt.
 * `anchor` `null` = folgt „heute“ (bis geblättert wird). `wide` = Wochenansicht, sonst `narrowMode`.
 */
import type { LocalDate } from '../../../core/model';
import { shiftAnchor, type PlannerMode } from './planner';

export type NarrowMode = Exclude<PlannerMode, 'week'>;

export interface PlannerView {
  anchor: LocalDate | null;
  wide: boolean;
  narrowMode: NarrowMode;
  query: string;
}

export const INITIAL_VIEW: PlannerView = { anchor: null, wide: false, narrowMode: 'day', query: '' };

export function viewMode(v: PlannerView): PlannerMode {
  return v.wide ? 'week' : v.narrowMode;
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
