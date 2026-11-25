/**
 * „Einplanen …“ (neuer Block für eine Aufgabe) bzw. „Verschieben …“ (bestehender Block) – die
 * Alternative zum Ziehen (UI-LEITFADEN „Zugänglichkeit“). Wie ScheduleDialog.kt: Datum, Beginn,
 * Dauer in Minuten (5–1440) mit Schnellwahl. Datum und Uhrzeit sind lokal; die Dauer zählt in
 * echten Minuten ab dem Beginn. Schreibt über `usePlannerActions` (mit Rückgängig).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type { Id, LocalDate } from '../../core/model';
import { resolveSettings } from '../../core/settings';
import { daysInMonth, instantToMs, localDate, parseDate } from '../../core/time';
import { useClock, useSnapshot, useToday } from '../../app/data/context';
import { Modal } from '../../app/ui/Modal';
import { btnPrimary, btnSecondary, chip, chipActive, errorText, hint, input, label as labelClass } from '../../app/ui/styles';
import { formatDuration, formatRelativeDate } from '../shared/format';
import { formatMinute } from './format';
import { MAX_BLOCK_MIN, minuteOfDay, newBlockMinutes, suggestedStartMinute } from './logic/planner';
import { usePlannerActions } from './usePlannerActions';

export const BLOCK_DURATION_MIN = 5;
const QUICK_DURATIONS = [15, 30, 45, 60, 90, 120];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const p = parseDate(value);
  return p.month >= 1 && p.month <= 12 && p.day >= 1 && p.day <= daysInMonth(p.year, p.month);
}

const formSchema = z.object({
  date: z.string().refine(isRealDate, { message: 'Wähl ein gültiges Datum.' }),
  time: z.string().refine((s) => TIME.test(s), { message: 'Gib den Beginn als Uhrzeit an, z. B. 14:30.' }),
  duration: z
    .string()
    .trim()
    .refine((s) => /^\d{1,4}$/.test(s) && Number(s) >= BLOCK_DURATION_MIN && Number(s) <= MAX_BLOCK_MIN, {
      message: `Die Dauer muss zwischen ${BLOCK_DURATION_MIN} und ${MAX_BLOCK_MIN} Minuten liegen.`,
    }),
});

type FormErrors = Partial<Record<'date' | 'time' | 'duration', string>>;

export interface ScheduleValues {
  date: LocalDate;
  startMin: number;
  durationMin: number;
}

/** Prüft die Eingaben des Dialogs; Ergebnis entweder Werte oder Fehlertexte je Feld. */
export function parseScheduleForm(date: string, time: string, duration: string): { ok: true; value: ScheduleValues } | { ok: false; errors: FormErrors } {
  const result = formSchema.safeParse({ date, time, duration });
  if (!result.success) {
    const errors: FormErrors = {};
    for (const issue of result.error.issues) {
      const key = issue.path[0] as keyof FormErrors;
      errors[key] ??= issue.message;
    }
    return { ok: false, errors };
  }
  const t = result.data.time;
  return {
    ok: true,
    value: { date: result.data.date, startMin: Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), durationMin: Number(result.data.duration) },
  };
}

interface Initial {
  taskTitle: string;
  date: LocalDate;
  startMin: number;
  durationMin: number;
}

/**
 * Liest die Vorbelegung selbst aus dem Datenbestand. `blockId` gesetzt → „Verschieben …“,
 * sonst „Einplanen …“ für `taskId` (Datum `defaultDate`, sonst heute).
 */
export function ScheduleDialog({
  taskId,
  blockId,
  defaultDate,
  onClose,
}: {
  taskId?: Id | null;
  blockId?: Id | null;
  defaultDate?: LocalDate | null;
  onClose: () => void;
}) {
  const snapshot = useSnapshot();
  const clock = useClock();
  const today = useToday();
  const actions = usePlannerActions();

  // Nur beim Öffnen berechnen; spätere Änderungen am Datenbestand überschreiben die Eingaben nicht.
  const [initial] = useState<Initial | null>(() => {
    const settings = resolveSettings(snapshot.settings);
    const block = blockId ? snapshot.timeBlocks.find((b) => b.id === blockId && !b.deleted) : undefined;
    const task = snapshot.tasks.find((t) => t.id === (block?.taskId ?? taskId) && !t.deleted);
    if (!task || (blockId && !block)) return null;
    if (block) {
      const minutes = Math.trunc((instantToMs(block.endAt) - instantToMs(block.startAt)) / 60_000);
      return {
        taskTitle: task.title,
        date: localDate(block.startAt, clock.zone),
        startMin: minuteOfDay(block.startAt, clock.zone),
        durationMin: Math.min(Math.max(minutes, 1), MAX_BLOCK_MIN),
      };
    }
    const date = defaultDate ?? today;
    const nowMinute = minuteOfDay(new Date(clock.now()).toISOString(), clock.zone);
    return {
      taskTitle: task.title,
      date,
      startMin: suggestedStartMinute(date, today, nowMinute, settings.plannerStartHour),
      durationMin: newBlockMinutes(task, snapshot.timeBlocks, settings.defaultBlockMin),
    };
  });

  // Aufgabe oder Block gibt es nicht mehr (z. B. auf einem anderen Gerät gelöscht).
  useEffect(() => {
    if (initial === null) onClose();
  }, [initial, onClose]);
  if (initial === null) return null;

  return (
    <ScheduleForm
      title={blockId ? 'Zeitblock verschieben' : 'Einplanen'}
      confirmLabel={blockId ? 'Speichern' : 'Einplanen'}
      initial={initial}
      today={today}
      onClose={onClose}
      onConfirm={(v) => {
        if (blockId) void actions.reschedule(blockId, v.date, v.startMin, v.durationMin);
        else if (taskId) void actions.schedule(taskId, v.date, v.startMin, v.durationMin);
        onClose();
      }}
    />
  );
}

function ScheduleForm({
  title,
  confirmLabel,
  initial,
  today,
  onClose,
  onConfirm,
}: {
  title: string;
  confirmLabel: string;
  initial: Initial;
  today: LocalDate;
  onClose: () => void;
  onConfirm: (v: ScheduleValues) => void;
}) {
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(formatMinute(initial.startMin));
  const [duration, setDuration] = useState(String(initial.durationMin));
  const [showErrors, setShowErrors] = useState(false);
  const dateRef = useRef<HTMLInputElement>(null);
  const ids = { date: useId(), time: useId(), duration: useId(), form: useId() };
  const parsed = useMemo(() => parseScheduleForm(date, time, duration), [date, time, duration]);
  const errors: FormErrors = showErrors && !parsed.ok ? parsed.errors : {};

  const submit = () => {
    if (parsed.ok) onConfirm(parsed.value);
    else setShowErrors(true);
  };

  const fieldError = (key: keyof FormErrors) =>
    errors[key] ? (
      <p id={`${ids[key]}-error`} className={`${errorText} mt-1`}>
        {errors[key]}
      </p>
    ) : null;

  return (
    <Modal
      title={title}
      onClose={onClose}
      initialFocus={dateRef}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" form={ids.form} className={btnPrimary}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <form
        id={ids.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="mb-3 line-clamp-2 break-words text-sm text-muted">{initial.taskTitle}</p>
        <div className="flex flex-wrap gap-3">
          <div>
            <label htmlFor={ids.date} className={labelClass}>
              Datum
            </label>
            <input
              ref={dateRef}
              id={ids.date}
              type="date"
              required
              className={`${input} mt-1 w-auto`}
              value={date}
              aria-invalid={errors.date ? true : undefined}
              aria-describedby={errors.date ? `${ids.date}-error` : `${ids.date}-hint`}
              onChange={(e) => setDate(e.target.value)}
            />
            {errors.date ? (
              fieldError('date')
            ) : (
              <p id={`${ids.date}-hint`} className={`${hint} mt-1`} aria-live="polite">
                {isRealDate(date) ? formatRelativeDate(date, today) : ''}
              </p>
            )}
          </div>
          <div>
            <label htmlFor={ids.time} className={labelClass}>
              Beginn
            </label>
            <input
              id={ids.time}
              type="time"
              required
              className={`${input} mt-1 w-auto`}
              value={time}
              aria-invalid={errors.time ? true : undefined}
              aria-describedby={errors.time ? `${ids.time}-error` : undefined}
              onChange={(e) => setTime(e.target.value)}
            />
            {fieldError('time')}
          </div>
        </div>
        <div className="mt-3">
          <label htmlFor={ids.duration} className={labelClass}>
            Dauer in Minuten
          </label>
          <input
            id={ids.duration}
            type="number"
            inputMode="numeric"
            min={BLOCK_DURATION_MIN}
            max={MAX_BLOCK_MIN}
            required
            className={`${input} mt-1 w-32`}
            value={duration}
            aria-invalid={errors.duration ? true : undefined}
            aria-describedby={errors.duration ? `${ids.duration}-error` : undefined}
            onChange={(e) => setDuration(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          {fieldError('duration')}
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Dauer schnell wählen">
            {QUICK_DURATIONS.map((m) => {
              const active = duration === String(m);
              return (
                <button key={m} type="button" aria-pressed={active} className={active ? chipActive : chip} onClick={() => setDuration(String(m))}>
                  {formatDuration(m)}
                </button>
              );
            })}
          </div>
        </div>
      </form>
    </Modal>
  );
}
