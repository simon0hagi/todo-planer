/**
 * Umrechnung Zeit ↔ Pixel für das Raster – Gegenstück zu android/.../PlannerGeometry.kt.
 * x läuft über Zeitspalte (`gutter`) und Tagesspalten, y über die Minuten ab `startHour`.
 * Ursprung oben links im Rasterinhalt (also einschließlich des gescrollten Teils).
 */
import { MINUTES_PER_DAY, MIN_BLOCK_MIN, SNAP_MIN, snapMinutes, type BlockSegment } from './planner';

export interface GridRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function rectWidth(r: GridRect): number {
  return r.right - r.left;
}

export function rectHeight(r: GridRect): number {
  return r.bottom - r.top;
}

export function rectContains(r: GridRect, x: number, y: number): boolean {
  return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
}

export interface GeometryParams {
  startHour: number;
  hourHeight: number;
  gutter: number;
  dayWidth: number;
  dayCount: number;
  /** Mindesthöhe eines gezeichneten Blocks. */
  minBlockHeight: number;
  /** Höhe der Zone am unteren Rand, in der Ziehen die Dauer ändert. */
  handleHeight: number;
  /** Abstand zwischen nebeneinander liegenden Blöcken. */
  gap?: number;
}

/** Wo ein Zeiger im Raster gelandet ist. */
export type GridHit = { kind: 'body'; segment: BlockSegment } | { kind: 'resize'; segment: BlockSegment };

/** Ziel beim Ziehen: Tagesspalte und Bereich in Minuten (lokale Uhrzeit, eingerastet). */
export interface GridTarget {
  dayIndex: number;
  startMin: number;
  endMin: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export class PlannerGeometry implements Required<GeometryParams> {
  readonly startHour: number;
  readonly hourHeight: number;
  readonly gutter: number;
  readonly dayWidth: number;
  readonly dayCount: number;
  readonly minBlockHeight: number;
  readonly handleHeight: number;
  readonly gap: number;

  constructor(p: GeometryParams) {
    this.startHour = p.startHour;
    this.hourHeight = p.hourHeight;
    this.gutter = p.gutter;
    this.dayWidth = p.dayWidth;
    this.dayCount = p.dayCount;
    this.minBlockHeight = p.minBlockHeight;
    this.handleHeight = p.handleHeight;
    this.gap = p.gap ?? 0;
  }

  with(patch: Partial<GeometryParams>): PlannerGeometry {
    return new PlannerGeometry({ ...this, ...patch });
  }

  private get startMin(): number {
    return this.startHour * 60;
  }

  private get pxPerMin(): number {
    return this.hourHeight / 60;
  }

  get contentHeight(): number {
    return (MINUTES_PER_DAY - this.startMin) * this.pxPerMin;
  }

  get contentWidth(): number {
    return this.gutter + this.dayWidth * this.dayCount;
  }

  minuteToY(minute: number): number {
    return (minute - this.startMin) * this.pxPerMin;
  }

  /** Minute des Tages zu y (nicht eingerastet), begrenzt auf den Bereich des Rasters. */
  yToMinute(y: number): number {
    return clamp(this.startMin + y / this.pxPerMin, this.startMin, MINUTES_PER_DAY);
  }

  pixelsToMinutes(dy: number): number {
    return dy / this.pxPerMin;
  }

  /** Tagesspalte unter x; links und rechts außerhalb zählt die nächste Spalte. */
  dayIndexAt(x: number): number {
    if (this.dayWidth <= 0 || x < this.gutter) return 0;
    return clamp(Math.trunc((x - this.gutter) / this.dayWidth), 0, this.dayCount - 1);
  }

  dayLeft(dayIndex: number): number {
    return this.gutter + dayIndex * this.dayWidth;
  }

  /** Rechteck für einen Bereich in einer Spalte von `columnCount` eines Tages. */
  rect(dayIndex: number, startMin: number, endMin: number, column = 0, columnCount = 1): GridRect {
    const slot = this.dayWidth / columnCount;
    const left = this.dayLeft(dayIndex) + column * slot;
    const top = this.minuteToY(startMin);
    const bottom = Math.max(this.minuteToY(endMin), top + this.minBlockHeight);
    return { left, top, right: left + slot - this.gap, bottom };
  }

  segmentRect(s: BlockSegment): GridRect {
    return this.rect(s.dayIndex, s.startMin, s.endMin, s.column, s.columnCount);
  }

  /** Höhe der Griffzone eines Blocks (höchstens die untere Hälfte). */
  handleZone(r: GridRect): number {
    return Math.min(this.handleHeight, rectHeight(r) / 2);
  }

  /** Der oberste Treffer bei (x, y); spätere Segmente liegen über früheren. */
  hitTest(segments: readonly BlockSegment[], x: number, y: number): GridHit | null {
    let segment: BlockSegment | undefined;
    for (let i = segments.length - 1; i >= 0; i--) {
      const s = segments[i] as BlockSegment;
      if (rectContains(this.segmentRect(s), x, y)) {
        segment = s;
        break;
      }
    }
    if (!segment) return null;
    const r = this.segmentRect(segment);
    return segment.endsHere && y >= r.bottom - this.handleZone(r) ? { kind: 'resize', segment } : { kind: 'body', segment };
  }

  /** Neue Aufgabe über (x, y): Beginn rastet ein, bleibt im Raster; Ende für die Vorschau bei 24:00 gekappt. */
  newBlockTarget(x: number, y: number, durationMin: number): GridTarget {
    const start = clamp(snapMinutes(this.yToMinute(y)), this.startMin, MINUTES_PER_DAY - SNAP_MIN);
    return { dayIndex: this.dayIndexAt(x), startMin: start, endMin: Math.min(start + durationMin, MINUTES_PER_DAY) };
  }

  /**
   * Block verschieben: Der Zeiger ging von `fromX` nach `toX` und um `dy` nach unten (einschließlich
   * dessen, was das Raster inzwischen gescrollt hat). Liefert Tagesversatz und neuen Beginn
   * (eingerastet, zwischen erster Rasterstunde und 23:45; ein Block, der schon vor der ersten
   * Rasterstunde beginnt, darf dort bleiben).
   */
  moveTarget(blockStartMin: number, fromX: number, toX: number, dy: number): { dayDelta: number; startMin: number } {
    const dayDelta = this.dayIndexAt(toX) - this.dayIndexAt(fromX);
    const lowest = Math.min(this.startMin, snapMinutes(blockStartMin));
    const startMin = clamp(snapMinutes(blockStartMin + this.pixelsToMinutes(dy)), lowest, MINUTES_PER_DAY - SNAP_MIN);
    return { dayDelta, startMin };
  }

  /** Dauer ziehen: neues Ende unter y, mindestens MIN_BLOCK_MIN nach `segmentStartMin`, höchstens 24:00. */
  resizeTarget(segmentStartMin: number, y: number): number {
    return clamp(snapMinutes(this.yToMinute(y)), Math.min(segmentStartMin + MIN_BLOCK_MIN, MINUTES_PER_DAY), MINUTES_PER_DAY);
  }
}
