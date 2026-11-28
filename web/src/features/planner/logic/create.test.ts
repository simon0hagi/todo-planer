import { describe, expect, it } from 'vitest';
import { clickCreateRange, dragCreateRange } from './create';
import { dragTarget, dropAction } from './drag';
import { PlannerGeometry } from './geometry';

describe('dragCreateRange (W20)', () => {
  it('dragging down snaps both ends outwards to 15 minutes', () => {
    expect(dragCreateRange(9 * 60 + 5, 10 * 60 + 20)).toEqual({ startMin: 540, endMin: 630 });
    expect(dragCreateRange(9 * 60, 10 * 60)).toEqual({ startMin: 540, endMin: 600 });
  });

  it('dragging up gives the same range', () => {
    expect(dragCreateRange(10 * 60 + 20, 9 * 60 + 5)).toEqual({ startMin: 540, endMin: 630 });
  });

  it('is at least 15 minutes long', () => {
    expect(dragCreateRange(9 * 60 + 2, 9 * 60 + 4)).toEqual({ startMin: 540, endMin: 555 });
    expect(dragCreateRange(9 * 60, 9 * 60)).toEqual({ startMin: 540, endMin: 555 });
  });

  it('stays within the day', () => {
    expect(dragCreateRange(23 * 60 + 50, 1440)).toEqual({ startMin: 1425, endMin: 1440 });
    expect(dragCreateRange(1440, 1440)).toEqual({ startMin: 1425, endMin: 1440 });
    expect(dragCreateRange(-30, 20)).toEqual({ startMin: 0, endMin: 30 });
  });
});

describe('clickCreateRange (W20)', () => {
  it('starts at the clicked time rounded down, length defaultBlockMin', () => {
    expect(clickCreateRange(9 * 60 + 14, 60)).toEqual({ startMin: 540, endMin: 600 });
    expect(clickCreateRange(9 * 60 + 15, 45)).toEqual({ startMin: 555, endMin: 600 });
  });

  it('is capped at the end of the day', () => {
    expect(clickCreateRange(23 * 60 + 40, 60)).toEqual({ startMin: 1410, endMin: 1440 });
  });
});

describe('dragTarget/dropAction for creating (W20)', () => {
  // Zeitspalte 48 px, drei Tage zu je 100 px, 64 px je Stunde ab 6:00.
  const g = new PlannerGeometry({ startHour: 6, hourHeight: 64, gutter: 48, dayWidth: 100, dayCount: 3, minBlockHeight: 16, handleHeight: 12 });
  const y = (minute: number) => ((minute - 360) * 64) / 60;

  it('stays on the pressed day even when the pointer leaves it', () => {
    const source = { kind: 'create', dayIndex: 1 } as const;
    const target = dragTarget(source, g, { x: 160, y: y(9 * 60) }, { x: 290, y: y(10 * 60 + 20) }, true);
    expect(target).toEqual({ dayIndex: 1, startMin: 540, endMin: 630 });
    expect(dropAction(source, target, 3)).toEqual({ kind: 'create', dayIndex: 1, startMin: 540, endMin: 630 });
  });

  it('upwards above the first grid hour stops at the first grid hour', () => {
    const source = { kind: 'create', dayIndex: 0 } as const;
    expect(dragTarget(source, g, { x: 60, y: y(7 * 60) }, { x: 60, y: -200 }, false)).toEqual({ dayIndex: 0, startMin: 360, endMin: 420 });
  });
});
