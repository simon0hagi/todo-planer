/**
 * „Aufteilen …“ am Zeitblock (AP27, W10; wie SplitDialog in PlannerScreen.kt): Länge des ersten
 * Teils in 15-min-Schritten wählen; der Block wird gekürzt, der Rest steht als Restzeit wieder in
 * der Ablage. Schreibt über `usePlannerActions` (mit Rückgängig).
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { Id } from '../../core/model';
import { useSnapshot } from '../../app/data/context';
import { Modal } from '../../app/ui/Modal';
import { useT } from '../../app/i18n';
import { btnPrimary, btnSecondary, hint, input, label as labelClass } from '../../app/ui/styles';
import { formatDuration } from '../shared/format';
import { blockMinutes, defaultSplitMinutes, splitOptions } from './logic/planner';
import { usePlannerActions } from './usePlannerActions';

interface Initial {
  taskTitle: string;
  blockMin: number;
  options: number[];
  first: number;
}

export function SplitDialog({ blockId, onClose }: { blockId: Id; onClose: () => void }) {
  const snapshot = useSnapshot();
  const actions = usePlannerActions();
  // Nur beim Öffnen berechnen (wie ScheduleDialog).
  const [initial] = useState<Initial | null>(() => {
    const block = snapshot.timeBlocks.find((b) => b.id === blockId && !b.deleted);
    const task = block ? snapshot.tasks.find((t) => t.id === block.taskId && !t.deleted) : undefined;
    if (!block || !task) return null;
    const blockMin = blockMinutes(block);
    const first = defaultSplitMinutes(blockMin);
    if (first === null) return null;
    return { taskTitle: task.title, blockMin, options: splitOptions(blockMin), first };
  });

  useEffect(() => {
    if (initial === null) onClose();
  }, [initial, onClose]);
  if (initial === null) return null;
  return <SplitForm initial={initial} onClose={onClose} onConfirm={(first) => void actions.splitBlock(blockId, first).then(onClose)} />;
}

function SplitForm({ initial, onClose, onConfirm }: { initial: Initial; onClose: () => void; onConfirm: (first: number) => void }) {
  const t = useT();
  const [first, setFirst] = useState(initial.first);
  const selectRef = useRef<HTMLSelectElement>(null);
  const ids = { select: useId(), hint: useId(), form: useId() };
  const rest = initial.blockMin - first;

  return (
    <Modal
      title={t.planner.splitTitle}
      onClose={onClose}
      initialFocus={selectRef}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="submit" form={ids.form} className={btnPrimary}>
            {t.planner.splitConfirm}
          </button>
        </>
      }
    >
      <form
        id={ids.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(first);
        }}
      >
        <p className="mb-3 line-clamp-2 break-words text-sm text-muted">
          {initial.taskTitle} · {formatDuration(initial.blockMin)}
        </p>
        <label htmlFor={ids.select} className={labelClass}>
          {t.planner.firstPart}
        </label>
        <select
          ref={selectRef}
          id={ids.select}
          className={`${input} mt-1 w-auto`}
          value={first}
          aria-describedby={ids.hint}
          onChange={(e) => setFirst(Number(e.target.value))}
        >
          {initial.options.map((m) => (
            <option key={m} value={m}>
              {formatDuration(m)}
            </option>
          ))}
        </select>
        <p id={ids.hint} className={`${hint} mt-2`} aria-live="polite">
          {t.planner.splitHint(formatDuration(first), formatDuration(rest))}
        </p>
      </form>
    </Modal>
  );
}
