/** Sinngemäß übertragen aus android/app/src/test/.../domain/planner/PlannerGeometryTest.kt. */
import { describe, expect, it } from 'vitest';
import { block } from './fixtures';
import { PlannerGeometry, rectHeight } from './geometry';
import { snapMinutes, type BlockSegment } from './planner';

// 06:00 oben, 60 px je Stunde (1 px = 1 min), Zeitspalte 50 px, 3 Tage zu je 100 px.
const g = new PlannerGeometry({ startHour: 6, hourHeight: 60, gutter: 50, dayWidth: 100, dayCount: 3, minBlockHeight: 15, handleHeight: 12, gap: 2 });

function segment(id: string, day: number, start: number, end: number, column = 0, columns = 1, endsHere = true): BlockSegment {
  return {
    block: block(id, '2026-01-01T00:00:00Z', '2026-01-01T00:01:00Z'),
    dayIndex: day,
    startMin: start,
    endMin: end,
    startsHere: true,
    endsHere,
    column,
    columnCount: columns,
  };
}

describe('PlannerGeometry', () => {
  it('minutes map to pixels below the first visible hour and back', () => {
    expect(g.minuteToY(360)).toBeCloseTo(0);
    expect(g.minuteToY(600)).toBeCloseTo(240);
    expect(g.yToMinute(240)).toBeCloseTo(600);
    expect(g.contentHeight).toBeCloseTo(1080);
    expect(g.contentWidth).toBeCloseTo(350);
    expect(g.yToMinute(-40)).toBeCloseTo(360);
    expect(g.yToMinute(5000)).toBeCloseTo(1440);
    expect(g.pixelsToMinutes(30)).toBeCloseTo(30);
  });

  it('a finger position snaps to the quarter hour', () => {
    expect(snapMinutes(g.yToMinute(247))).toBe(600);
    expect(snapMinutes(g.yToMinute(248))).toBe(615);
  });

  it('other hour heights scale', () => {
    const tall = g.with({ hourHeight: 96, startHour: 0 });
    expect(tall.minuteToY(615)).toBeCloseTo(96 * 10.25);
    expect(tall.yToMinute(96 * 10.25)).toBeCloseTo(615);
    expect(tall.contentHeight).toBeCloseTo(24 * 96);
  });

  it('x maps to the day column, clamped at the edges', () => {
    expect(g.dayIndexAt(10)).toBe(0);
    expect(g.dayIndexAt(50)).toBe(0);
    expect(g.dayIndexAt(149)).toBe(0);
    expect(g.dayIndexAt(150)).toBe(1);
    expect(g.dayIndexAt(349)).toBe(2);
    expect(g.dayIndexAt(900)).toBe(2);
    expect(g.dayLeft(1)).toBeCloseTo(150);
  });

  it('blocks in columns share the width of their day', () => {
    const left = g.segmentRect(segment('a', 1, 600, 660, 0, 2));
    const right = g.segmentRect(segment('b', 1, 600, 660, 1, 2));
    expect(left).toEqual({ left: 150, top: 240, right: 198, bottom: 300 });
    expect(right).toEqual({ left: 200, top: 240, right: 248, bottom: 300 });
    expect(left.right <= right.left).toBe(true);
  });

  it('short blocks get a minimum height', () => {
    expect(rectHeight(g.segmentRect(segment('a', 0, 600, 605)))).toBeCloseTo(15);
  });

  it('hit test tells body from resize handle', () => {
    const segments = [segment('a', 0, 600, 660), segment('b', 1, 600, 660, 0, 1, false)];
    expect(g.hitTest(segments, 20, 250)).toBeNull();
    expect(g.hitTest(segments, 100, 200)).toBeNull();
    expect(g.hitTest(segments, 100, 250)).toEqual({ kind: 'body', segment: segments[0] });
    expect(g.hitTest(segments, 100, 295)).toEqual({ kind: 'resize', segment: segments[0] });
    // Geht der Block über Mitternacht weiter, gibt es an diesem Tag keinen Griff.
    expect(g.hitTest(segments, 200, 295)).toEqual({ kind: 'body', segment: segments[1] });
    // Im Zwischenraum rechts neben dem Block: kein Treffer.
    expect(g.hitTest(segments, 149, 250)).toBeNull();
  });

  it('on a short block the handle takes only the lower half', () => {
    const s = segment('a', 0, 600, 615);
    expect(g.hitTest([s], 100, 244)).toEqual({ kind: 'body', segment: s });
    expect(g.hitTest([s], 100, 250)).toEqual({ kind: 'resize', segment: s });
  });
});
