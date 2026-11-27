/**
 * Einplanen, Verschieben, Dauer ändern, Entfernen – jeweils mit Rückgängig über `useWriter`
 * (wie `TaskActions.scheduleBlock/moveBlock/removeBlock` in android/.../domain/Actions.kt).
 */
import { useMemo } from 'react';
import type { Id, Instant, LocalDate, TimeBlock } from '../../core/model';
import { resolveSettings } from '../../core/settings';
import { instantToMs } from '../../core/time';
import { nowInstant, useClock, useRepository } from '../../app/data/context';
import { useWriter } from '../../app/undo';
import { newId } from '../shared/ids';
import { useTaskActions } from '../tasks/useTaskActions';
import { MAX_BLOCK_MIN, movedBlockRange, newBlockMinutes, newBlockRange, resolveEnd, resolveLocalMs, splitBlockChanges } from './logic/planner';

export const UNDO_SCHEDULED = 'Eingeplant';
export const UNDO_MOVED = 'Zeitblock geändert';
export const UNDO_REMOVED = 'Zeitblock entfernt';
export const UNDO_SPLIT = 'Block aufgeteilt';

/** Ende nach Beginn und höchstens 24 h später (DATENMODELL „timeBlock“). */
export function isValidBlockRange(startAt: Instant, endAt: Instant): boolean {
  const s = instantToMs(startAt);
  const e = instantToMs(endAt);
  return Number.isFinite(s) && Number.isFinite(e) && e > s && e - s <= MAX_BLOCK_MIN * 60_000;
}

/** Beginn und Ende aus Datum, Beginn (Minute des Tages) und Dauer – wie im Dialog „Einplanen …“. */
export function dialogRange(date: LocalDate, startMin: number, durationMin: number, zone: string): { startAt: Instant; endAt: Instant } {
  const start = resolveLocalMs(date, startMin, zone);
  const minutes = Math.min(Math.max(durationMin, 1), MAX_BLOCK_MIN);
  return { startAt: new Date(start).toISOString(), endAt: new Date(start + minutes * 60_000).toISOString() };
}

export function usePlannerActions() {
  const repo = useRepository();
  const clock = useClock();
  const writer = useWriter();
  const tasks = useTaskActions();

  return useMemo(() => {
    const liveTask = (id: Id) => repo.getSnapshot().tasks.find((t) => t.id === id && !t.deleted);
    const liveBlock = (id: Id) => repo.getSnapshot().timeBlocks.find((b) => b.id === id && !b.deleted);

    const scheduleBlock = async (taskId: Id, startAt: Instant, endAt: Instant): Promise<Id | null> => {
      if (!liveTask(taskId) || !isValidBlockRange(startAt, endAt)) return null;
      const now = nowInstant(clock);
      const block: TimeBlock = { type: 'timeBlock', id: newId(), createdAt: now, updatedAt: now, deleted: false, taskId, startAt, endAt };
      return (await writer.write([block], UNDO_SCHEDULED)) ? block.id : null;
    };

    const moveBlock = async (blockId: Id, startAt: Instant, endAt: Instant): Promise<boolean> => {
      const block = liveBlock(blockId);
      if (!block || !isValidBlockRange(startAt, endAt)) return false;
      if (block.startAt === startAt && block.endAt === endAt) return false;
      return writer.write([{ ...block, startAt, endAt }], UNDO_MOVED);
    };

    return {
      scheduleBlock,
      moveBlock,
      removeBlock: async (blockId: Id): Promise<boolean> => {
        const block = liveBlock(blockId);
        if (!block) return false;
        return writer.write([{ ...block, deleted: true }], UNDO_REMOVED);
      },
      /** „Aufteilen …“ (AP27, W10): Block auf `firstMin` kürzen, der Rest geht in die Ablage. */
      splitBlock: async (blockId: Id, firstMin: number): Promise<boolean> => {
        const block = liveBlock(blockId);
        const task = block ? liveTask(block.taskId) : undefined;
        if (!block || !task) return false;
        const changes = splitBlockChanges(repo.getSnapshot(), block, task, firstMin);
        if (changes.length === 0) return false;
        return writer.write(changes, UNDO_SPLIT);
      },
      /** „Einplanen …“ ohne Ziehen. */
      schedule: (taskId: Id, date: LocalDate, startMin: number, durationMin: number) => {
        const r = dialogRange(date, startMin, durationMin, clock.zone);
        return scheduleBlock(taskId, r.startAt, r.endAt);
      },
      /** „Verschieben …“ ohne Ziehen. */
      reschedule: (blockId: Id, date: LocalDate, startMin: number, durationMin: number) => {
        const r = dialogRange(date, startMin, durationMin, clock.zone);
        return moveBlock(blockId, r.startAt, r.endAt);
      },
      /** Aufgabe ins Raster gezogen: Block ab `startMin` an `date`, Länge = Restzeit bzw. Dauer/Vorgabe (W10). */
      dropTask: (taskId: Id, date: LocalDate, startMin: number) => {
        const task = liveTask(taskId);
        if (!task) return Promise.resolve(null);
        const snapshot = repo.getSnapshot();
        const duration = newBlockMinutes(snapshot, task.id, resolveSettings(snapshot.settings).defaultBlockMin);
        const r = newBlockRange(date, startMin, duration, clock.zone);
        return scheduleBlock(taskId, r.startAt, r.endAt);
      },
      /** Block gezogen: um `dayDelta` Tage und `minuteDelta` Minuten (rastet auf 15 min ein). */
      moveBlockBy: (blockId: Id, dayDelta: number, minuteDelta: number) => {
        const block = liveBlock(blockId);
        if (!block) return Promise.resolve(false);
        const r = movedBlockRange(block, dayDelta, minuteDelta, clock.zone);
        return moveBlock(blockId, r.startAt, r.endAt);
      },
      /** Unterer Rand gezogen: Ende auf `endMin` am Tag `date` (mindestens 15 min). */
      resizeBlock: (blockId: Id, date: LocalDate, endMin: number) => {
        const block = liveBlock(blockId);
        if (!block) return Promise.resolve(false);
        return moveBlock(blockId, block.startAt, resolveEnd(block.startAt, date, endMin, clock.zone));
      },
      toggleComplete: (taskId: Id) => {
        const task = liveTask(taskId);
        if (!task) return Promise.resolve(false);
        return task.completedAt === null ? tasks.complete(task) : tasks.reopen(task);
      },
    };
  }, [repo, clock, writer, tasks]);
}
