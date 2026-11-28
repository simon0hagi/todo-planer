/**
 * Ziel und Aktion beim Ziehen – Gegenstück zu `PlannerDragState.target` und `dropAction` in
 * android/.../ui/planner/PlannerDrag.kt. Koordinaten sind Pixel im Rasterinhalt (gescrollter
 * Teil eingeschlossen); damit enthält `dy` automatisch, was beim Ziehen gescrollt wurde.
 */
import type { Id } from '../../../core/model';
import { dragCreateRange } from './create';
import type { GridTarget, PlannerGeometry } from './geometry';
import { MINUTES_PER_DAY, snapMinutes } from './planner';
import type { BlockUi, CandidateUi } from './state';

/** Was gerade gezogen wird. */
export type DragSource =
  /** Aufgabe aus der Einplan-Liste: Loslassen im Raster legt einen Block an. */
  | { kind: 'newTask'; candidate: CandidateUi }
  /** Block: verschieben, auch auf einen anderen Tag. */
  | { kind: 'move'; block: BlockUi }
  /** Unterer Rand eines Blocks: Dauer ändern. */
  | { kind: 'resize'; block: BlockUi }
  /** Freie Fläche einer Tagesspalte (W20): Zeitraum für eine neue Aufgabe, nur in diesem Tag. */
  | { kind: 'create'; dayIndex: number };

export interface Point {
  x: number;
  y: number;
}

/**
 * Wo der gezogene Gegenstand gerade landen würde; `null` = nirgends (Aufgabe außerhalb des
 * Rasters). Beim Verschieben kann der Tag außerhalb der angezeigten Tage liegen.
 */
export function dragTarget(source: DragSource, g: PlannerGeometry, start: Point, now: Point, overGrid: boolean): GridTarget | null {
  switch (source.kind) {
    case 'newTask':
      return overGrid ? g.newBlockTarget(now.x, now.y, source.candidate.blockMin) : null;
    case 'move': {
      const { dayDelta, startMin } = g.moveTarget(source.block.blockStartMin, start.x, now.x, now.y - start.y);
      const segment = source.block.segment;
      const startDay = segment.dayIndex - (segment.startsHere ? 0 : 1);
      return { dayIndex: startDay + dayDelta, startMin, endMin: Math.min(startMin + source.block.blockDurationMin, MINUTES_PER_DAY) };
    }
    case 'resize': {
      const segment = source.block.segment;
      return { dayIndex: segment.dayIndex, startMin: segment.startMin, endMin: g.resizeTarget(segment.startMin, now.y) };
    }
    case 'create':
      return { dayIndex: source.dayIndex, ...dragCreateRange(g.yToMinute(start.y), g.yToMinute(now.y)) };
  }
}

/** Was beim Loslassen zu tun ist. */
export type DropAction =
  | { kind: 'schedule'; taskId: Id; dayIndex: number; startMin: number }
  | { kind: 'moveBy'; blockId: Id; dayDelta: number; minuteDelta: number }
  | { kind: 'resize'; blockId: Id; dayIndex: number; endMin: number }
  | { kind: 'create'; dayIndex: number; startMin: number; endMin: number };

/** Übersetzt Quelle und Ziel in eine Aktion; `null`, wenn sich nichts ändert. */
export function dropAction(source: DragSource, target: GridTarget | null, dayCount: number): DropAction | null {
  if (target === null) return null;
  switch (source.kind) {
    case 'newTask':
      return target.dayIndex >= 0 && target.dayIndex < dayCount
        ? { kind: 'schedule', taskId: source.candidate.taskId, dayIndex: target.dayIndex, startMin: target.startMin }
        : null;
    case 'move': {
      const segment = source.block.segment;
      const dayDelta = target.dayIndex - (segment.dayIndex - (segment.startsHere ? 0 : 1));
      // Ohne Bewegung bleibt auch ein Block mit krummem Beginn (10:07), wo er ist.
      if (dayDelta === 0 && target.startMin === snapMinutes(source.block.blockStartMin)) return null;
      return { kind: 'moveBy', blockId: source.block.blockId, dayDelta, minuteDelta: target.startMin - source.block.blockStartMin };
    }
    case 'resize':
      return target.endMin === source.block.segment.endMin
        ? null
        : { kind: 'resize', blockId: source.block.blockId, dayIndex: target.dayIndex, endMin: target.endMin };
    case 'create':
      return target.dayIndex >= 0 && target.dayIndex < dayCount
        ? { kind: 'create', dayIndex: target.dayIndex, startMin: target.startMin, endMin: target.endMin }
        : null;
  }
}
