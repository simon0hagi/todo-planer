/**
 * Sinngemäß übertragen aus android/app/src/test/.../ui/planner/PlannerDragTest.kt. Raster: 3 Tage
 * à 100 px, Zeitspalte 40 px, 60 px je Stunde ab 6:00. Die Website rechnet in Koordinaten des
 * Rasterinhalts (gescrollter Teil eingeschlossen), deshalb steht hier y = Minute − 360 statt
 * „Raster-Oberkante + Minute − 360 − Scroll“. Treffer in der Einplan-Liste prüft die Website über
 * das DOM (Komponententests), nicht hier.
 */
import { describe, expect, it } from 'vitest';
import { block } from './fixtures';
import { dragTarget, dropAction, type DragSource } from './drag';
import { PlannerGeometry } from './geometry';
import type { BlockUi, CandidateUi } from './state';

const g = new PlannerGeometry({ startHour: 6, hourHeight: 60, gutter: 40, dayWidth: 100, dayCount: 3, minBlockHeight: 16, handleHeight: 12 });

function blockUi(dayIndex: number, startMin: number, endMin: number, startsHere = true, endsHere = true, id = 'b'): BlockUi {
  return {
    segment: { block: block(id, '1970-01-01T00:00:00Z', '1970-01-01T00:01:00Z'), dayIndex, startMin, endMin, startsHere, endsHere, column: 0, columnCount: 1 },
    blockId: id,
    taskId: 't',
    title: 'x',
    priority: 4,
    completed: false,
    done: false,
    primary: true,
    origin: { kind: 'inbox' },
    blockStartMin: startMin,
    blockDurationMin: endMin - startMin,
    key: `${id}@${dayIndex}`,
  };
}

function candidate(blockMin = 60): CandidateUi {
  return {
    taskId: 't',
    title: 'x',
    priority: 4,
    indent: false,
    parentTitle: null,
    folderName: null,
    folderColor: null,
    remainingMin: null,
    deadlineDate: null,
    deadlineTime: null,
    overdue: false,
    blockMin,
    missed: null,
  };
}

const y = (minute: number) => minute - 360;

describe('Ziehen im Planer', () => {
  it('block body moves, the lower edge resizes', () => {
    const b = blockUi(1, 9 * 60, 10 * 60);
    expect(g.hitTest([b.segment], 190, y(9 * 60 + 20))).toEqual({ kind: 'body', segment: b.segment });
    expect(g.hitTest([b.segment], 190, y(10 * 60) - 4)).toEqual({ kind: 'resize', segment: b.segment });
    expect(g.hitTest([b.segment], 90, y(9 * 60 + 20))).toBeNull();
  });

  it('a continuation segment has no resize edge at its bottom if it does not end there', () => {
    const b = blockUi(0, 23 * 60, 24 * 60, true, false);
    expect(g.hitTest([b.segment], 90, y(24 * 60) - 2)?.kind).toBe('body');
  });

  it('dropping a task in the grid snaps to 15 minutes, outside does nothing', () => {
    const source: DragSource = { kind: 'newTask', candidate: candidate(45) };
    const start = { x: 100, y: 0 };
    const target = dragTarget(source, g, start, { x: 250, y: y(10 * 60 + 8) }, true);
    expect(target).toEqual({ dayIndex: 2, startMin: 10 * 60 + 15, endMin: 11 * 60 });
    expect(dropAction(source, target, 3)).toEqual({ kind: 'schedule', taskId: 't', dayIndex: 2, startMin: 10 * 60 + 15 });
    expect(dragTarget(source, g, start, { x: 250, y: 650 }, false)).toBeNull();
    expect(dropAction(source, null, 3)).toBeNull();
  });

  it('moving a block to the next day and earlier', () => {
    const b = blockUi(0, 9 * 60, 10 * 60 + 30);
    const source: DragSource = { kind: 'move', block: b };
    const target = dragTarget(source, g, { x: 90, y: y(9 * 60 + 10) }, { x: 190, y: y(8 * 60 + 3) }, true);
    expect(target).toEqual({ dayIndex: 1, startMin: 8 * 60, endMin: 9 * 60 + 30 });
    expect(dropAction(source, target, 3)).toEqual({ kind: 'moveBy', blockId: 'b', dayDelta: 1, minuteDelta: -60 });
  });

  it('scrolling during the move counts as movement', () => {
    const b = blockUi(0, 9 * 60, 10 * 60);
    const start = { x: 90, y: y(9 * 60 + 10) };
    // Raster ist 2 h weitergescrollt, Zeiger steht still: im Inhalt liegt er 120 px tiefer.
    const target = dragTarget({ kind: 'move', block: b }, g, start, { x: 90, y: start.y + 120 }, true);
    expect(target?.startMin).toBe(11 * 60);
  });

  it('a move without change is no action', () => {
    const b = blockUi(0, 9 * 60, 10 * 60);
    const source: DragSource = { kind: 'move', block: b };
    expect(dropAction(source, dragTarget(source, g, { x: 90, y: y(9 * 60 + 10) }, { x: 92, y: y(9 * 60 + 14) }, true), 3)).toBeNull();
  });

  it('moving the continuation of a block counts days from its start day', () => {
    const b = { ...blockUi(1, 0, 90, false, true), blockStartMin: 23 * 60, blockDurationMin: 150 };
    const source: DragSource = { kind: 'move', block: b };
    const target = dragTarget(source, g, { x: 190, y: y(60) }, { x: 290, y: y(60) }, true);
    expect(target?.dayIndex).toBe(1);
    expect(dropAction(source, target, 3)).toEqual({ kind: 'moveBy', blockId: 'b', dayDelta: 1, minuteDelta: 0 });
  });

  it('resizing snaps the end and keeps at least 15 minutes', () => {
    const b = blockUi(1, 9 * 60, 10 * 60);
    const source: DragSource = { kind: 'resize', block: b };
    const start = { x: 190, y: y(10 * 60) - 4 };
    const at = (minute: number) => dropAction(source, dragTarget(source, g, start, { x: 190, y: y(minute) }, true), 3);
    expect(at(11 * 60 + 40)).toEqual({ kind: 'resize', blockId: 'b', dayIndex: 1, endMin: 11 * 60 + 45 });
    expect(at(8 * 60)).toEqual({ kind: 'resize', blockId: 'b', dayIndex: 1, endMin: 9 * 60 + 15 });
    expect(at(10 * 60 + 5)).toBeNull();
  });
});
