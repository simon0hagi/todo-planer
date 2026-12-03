/** Felder des Aufgaben-Editors: Deadline, Sichtbar ab, Priorität, Wiederholung, Erinnerungen. */
import { useId } from 'react';
import type { LocalDate, Priority, ReminderKind } from '../../../core';
import { addDays, isoWeekday } from '../../../core/time';
import { texts, useLanguage, useT, type Language } from '../../../app/i18n';
import { Icon } from '../../../app/ui/Icon';
import { chip, chipActive, errorText, hint, iconBtn, input, label as labelClass } from '../../../app/ui/styles';
import { formatDeadline, formatOffset, formatRelativeDate, weekdayLong, weekdayShort } from '../../shared/format';
import { newId } from '../../shared/ids';
import {
  isRealDate,
  newRecurrenceDraft,
  type RecurrenceDraft,
  type RecurrenceKind,
  type ReminderDraft,
} from './validation';

export function nextWeekStart(today: LocalDate, weekStart: 1 | 7): LocalDate {
  let d = addDays(today, 1);
  while (isoWeekday(d) !== weekStart) d = addDays(d, 1);
  return d;
}

export function FieldError({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null;
  return (
    <p id={id} className={`${errorText} mt-1`}>
      {text}
    </p>
  );
}

// ---------------------------------------------------------------------------

export function DeadlineField({
  date,
  time,
  today,
  weekStart,
  error,
  onChange,
}: {
  date: string;
  time: string;
  today: LocalDate;
  weekStart: 1 | 7;
  error: string | undefined;
  onChange: (date: string, time: string) => void;
}) {
  const dateId = useId();
  const timeId = useId();
  const errorId = useId();
  const t = useT();
  const lang = useLanguage();
  const quick: { label: string; value: string }[] = [
    { label: t.editor.today, value: today },
    { label: t.editor.tomorrow, value: addDays(today, 1) },
    { label: t.editor.nextWeek, value: nextWeekStart(today, weekStart) },
    { label: t.common.none, value: '' },
  ];
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className={labelClass}>{t.editor.deadline}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {quick.map((q) => {
          const active = date === q.value;
          return (
            <button
              key={q.label}
              type="button"
              aria-pressed={active}
              className={active ? chipActive : chip}
              onClick={() => onChange(q.value, q.value === '' ? '' : time)}
            >
              {q.label}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={dateId} className={hint}>
            {t.editor.date}
          </label>
          <input
            id={dateId}
            type="date"
            className={`${input} mt-0.5 w-auto`}
            value={date}
            onChange={(e) => onChange(e.target.value, e.target.value === '' ? '' : time)}
          />
        </div>
        <div>
          <label htmlFor={timeId} className={hint}>
            {t.editor.timeOptional}
          </label>
          <input
            id={timeId}
            type="time"
            className={`${input} mt-0.5 w-auto`}
            value={time}
            disabled={date === ''}
            onChange={(e) => onChange(date, e.target.value)}
          />
        </div>
        {time !== '' ? (
          <button type="button" className={chip} onClick={() => onChange(date, '')}>
            {t.editor.noTime}
          </button>
        ) : null}
      </div>
      {date !== '' && isRealDate(date) ? (
        <p className={`${hint} mt-1`} aria-live="polite">
          {formatDeadline(date, time === '' ? null : time, today, lang)}
        </p>
      ) : null}
      <FieldError id={errorId} text={error} />
    </fieldset>
  );
}

// ---------------------------------------------------------------------------

/**
 * „Sichtbar ab“ (W5, UI-LEITFADEN „Vorgaben für AP25“): Kurzwahl wie bei der Deadline, Datum wählen,
 * „Entfernen“. Leer = sofort sichtbar.
 */
export function StartField({
  date,
  today,
  weekStart,
  recurring,
  error,
  onChange,
}: {
  date: string;
  today: LocalDate;
  weekStart: 1 | 7;
  recurring: boolean;
  error: string | undefined;
  onChange: (date: string) => void;
}) {
  const dateId = useId();
  const errorId = useId();
  const hintId = useId();
  const t = useT();
  const lang = useLanguage();
  const quick: { label: string; value: string }[] = [
    { label: t.editor.today, value: today },
    { label: t.editor.tomorrow, value: addDays(today, 1) },
    { label: t.editor.nextWeek, value: nextWeekStart(today, weekStart) },
  ];
  const describedBy = [error ? errorId : null, recurring && date !== '' ? hintId : null].filter((x) => x !== null).join(' ');
  return (
    <fieldset aria-describedby={describedBy === '' ? undefined : describedBy}>
      <legend className={labelClass}>{t.editor.visibleFrom}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {quick.map((q) => {
          const active = date === q.value;
          return (
            <button key={q.label} type="button" aria-pressed={active} className={active ? chipActive : chip} onClick={() => onChange(q.value)}>
              {q.label}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={dateId} className={hint}>
            {t.editor.pickDate}
          </label>
          <input
            id={dateId}
            type="date"
            className={`${input} mt-0.5 w-auto`}
            value={date}
            aria-invalid={error ? true : undefined}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        {date !== '' ? (
          <button type="button" className={chip} onClick={() => onChange('')}>
            {t.editor.remove}
          </button>
        ) : null}
      </div>
      {date === '' ? (
        <p className={`${hint} mt-1`}>{t.editor.visibleNow}</p>
      ) : isRealDate(date) ? (
        <p className={`${hint} mt-1`} aria-live="polite">
          {t.editor.from(formatRelativeDate(date, today, lang))}
        </p>
      ) : null}
      {recurring && date !== '' ? (
        <p id={hintId} className={`${hint} mt-1`}>
          {t.editor.movesWithRepeat}
        </p>
      ) : null}
      <FieldError id={errorId} text={error} />
    </fieldset>
  );
}

// ---------------------------------------------------------------------------

export function PriorityField({ value, onChange }: { value: Priority; onChange: (p: Priority) => void }) {
  const name = useId();
  const t = useT();
  return (
    <fieldset>
      <legend className={labelClass}>{t.editor.priority}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {([1, 2, 3, 4] as const).map((p) => (
          <label
            key={p}
            className={`${value === p ? 'border-text' : 'border-line'} inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border-2 px-3 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}
          >
            <input type="radio" name={name} className="sr-only" checked={value === p} onChange={() => onChange(p)} />
            <span style={{ color: `var(--prio-${p})` }} className="inline-flex">
              <Icon name="flag" size={16} />
            </span>
            P{p}
            <span className="sr-only">{p === 1 ? t.editor.highest : p === 4 ? t.editor.normal : ''}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------

const RECURRENCE_KINDS: readonly RecurrenceKind[] = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'];

/** Recurrence description (AP31: in the UI language), e.g. "Every 2 weeks, Mon Thu". */
export function describeRecurrence(r: RecurrenceDraft | null, lang: Language): string {
  const t = texts(lang);
  if (r === null) return t.common.none;
  let text = t.editor.weekdaysShort;
  if (r.kind !== 'weekdays') {
    text = Number(r.interval) === 1 ? t.editor.kinds[r.kind] : t.editor.everyN(r.interval, t.editor.units[r.kind](Number(r.interval)));
  }
  if (r.kind === 'weekly' && r.weekdays.length > 0) {
    text += `, ${[...r.weekdays].sort().map((d) => weekdayShort(d, lang)).join(' ')}`;
  }
  return r.basis === 'completion' ? t.editor.afterCompletion(text) : text;
}

export function RecurrenceField({
  value,
  deadlineDate,
  error,
  onChange,
}: {
  value: RecurrenceDraft | null;
  deadlineDate: string;
  error: string | undefined;
  onChange: (r: RecurrenceDraft | null) => void;
}) {
  const kindId = useId();
  const intervalId = useId();
  const basisName = useId();
  const errorId = useId();
  const t = useT();
  const lang = useLanguage();
  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={kindId} className={labelClass}>
          {t.editor.repeat}
        </label>
        <select
          id={kindId}
          className={`${input} mt-1`}
          value={value?.kind ?? ''}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            const kind = e.target.value as RecurrenceKind | '';
            onChange(kind === '' ? null : newRecurrenceDraft(kind, deadlineDate, value));
          }}
        >
          <option value="">{t.common.none}</option>
          {RECURRENCE_KINDS.map((k) => (
            <option key={k} value={k}>
              {t.editor.kinds[k]}
            </option>
          ))}
        </select>
        <FieldError id={errorId} text={error} />
      </div>
      {value !== null && value.kind !== 'weekdays' ? (
        <div className="flex items-center gap-2">
          <label htmlFor={intervalId} className="text-sm">
            {t.editor.every}
          </label>
          <input
            id={intervalId}
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            className={`${input} w-24`}
            value={value.interval}
            onChange={(e) => onChange({ ...value, interval: e.target.value })}
          />
          <span className="text-sm">{t.editor.units[value.kind](Number(value.interval))}</span>
        </div>
      ) : null}
      {value?.kind === 'weekly' ? (
        <fieldset>
          <legend className={hint}>{t.editor.onTheseDays}</legend>
          <div className="mt-1 flex flex-wrap gap-1">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => {
              const on = value.weekdays.includes(d);
              return (
                <label
                  key={d}
                  className={`${on ? chipActive : chip} cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={on}
                    onChange={() =>
                      onChange({ ...value, weekdays: on ? value.weekdays.filter((x) => x !== d) : [...value.weekdays, d] })
                    }
                  />
                  <span aria-hidden="true">{weekdayShort(d, lang)}</span>
                  <span className="sr-only">{weekdayLong(d, lang)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      {value !== null ? (
        <fieldset>
          <legend className={hint}>{t.editor.nextDate}</legend>
          <div className="mt-1 flex flex-col gap-1 text-sm">
            <label className="inline-flex items-center gap-2">
              <input
                type="radio"
                name={basisName}
                className="size-4"
                checked={value.basis === 'deadline'}
                onChange={() => onChange({ ...value, basis: 'deadline' })}
              />
              {t.editor.fixedFromDeadline}
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="radio"
                name={basisName}
                className="size-4"
                checked={value.basis === 'completion'}
                onChange={() => onChange({ ...value, basis: 'completion' })}
              />
              {t.editor.fromCompletion}
            </label>
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------

const OFFSETS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];

const REMINDER_KINDS: readonly ReminderKind[] = ['absolute', 'beforeDeadline', 'beforeBlock'];

/** Reminder description in the UI language, e.g. "2 days before (deadline)". */
export function describeReminder(r: ReminderDraft, lang: Language): string {
  if (r.kind === 'absolute') return r.at.replace('T', ' ');
  return texts(lang).editor.offsetOf(formatOffset(Number(r.offsetMin), lang), r.kind === 'beforeDeadline');
}

export function RemindersField({
  value,
  hasDeadline,
  defaultAt,
  error,
  onChange,
  onAdd,
}: {
  value: ReminderDraft[];
  hasDeadline: boolean;
  defaultAt: string;
  error: string | undefined;
  onChange: (r: ReminderDraft[]) => void;
  /** Nach „Erinnerung hinzufügen“, noch im Klick (Erlaubnis für Benachrichtigungen erfragen). */
  onAdd?: () => void;
}) {
  const errorId = useId();
  const t = useT();
  const update = (i: number, patch: Partial<ReminderDraft>) =>
    onChange(value.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className={labelClass}>{t.editor.reminders}</legend>
      {value.length === 0 ? <p className={`${hint} mt-1`}>{t.editor.noReminder}</p> : null}
      <ul className="mt-1 flex flex-col gap-2">
        {value.map((r, i) => (
          <ReminderRow
            key={r.id}
            reminder={r}
            number={i + 1}
            hasDeadline={hasDeadline}
            onChange={(patch) => update(i, patch)}
            onRemove={() => onChange(value.filter((_, k) => k !== i))}
          />
        ))}
      </ul>
      <button
        type="button"
        className={`${chip} mt-2`}
        onClick={() => {
          onChange([
            ...value,
            {
              id: newId(),
              kind: hasDeadline ? 'beforeDeadline' : 'absolute',
              at: hasDeadline ? '' : defaultAt,
              offsetMin: '30',
              existing: null,
            },
          ]);
          onAdd?.();
        }}
      >
        <Icon name="plus" size={16} />
        {t.editor.addReminder}
      </button>
      <FieldError id={errorId} text={error} />
    </fieldset>
  );
}

function ReminderRow({
  reminder: r,
  number,
  hasDeadline,
  onChange,
  onRemove,
}: {
  reminder: ReminderDraft;
  number: number;
  hasDeadline: boolean;
  onChange: (patch: Partial<ReminderDraft>) => void;
  onRemove: () => void;
}) {
  const kindId = useId();
  const valueId = useId();
  const t = useT();
  const lang = useLanguage();
  const offsets = OFFSETS.includes(Number(r.offsetMin)) ? OFFSETS : [...OFFSETS, Number(r.offsetMin)].sort((a, b) => a - b);
  return (
    <li className="rounded-lg border border-line p-2">
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor={kindId} className={hint}>
            {t.editor.reminderN(number)}
          </label>
          <select
            id={kindId}
            className={`${input} mt-0.5 w-auto`}
            value={r.kind}
            onChange={(e) => onChange({ kind: e.target.value as ReminderKind })}
          >
            {REMINDER_KINDS.map((k) => (
              <option key={k} value={k}>
                {t.editor.reminderKinds[k]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={valueId} className={hint}>
            {r.kind === 'absolute' ? t.editor.dateAndTime : t.editor.offset}
          </label>
          {r.kind === 'absolute' ? (
            <input
              id={valueId}
              type="datetime-local"
              className={`${input} mt-0.5 w-auto`}
              value={r.at}
              onChange={(e) => onChange({ at: e.target.value })}
            />
          ) : (
            <select
              id={valueId}
              className={`${input} mt-0.5 w-auto`}
              value={r.offsetMin}
              onChange={(e) => onChange({ offsetMin: e.target.value })}
            >
              {offsets.map((o) => (
                <option key={o} value={String(o)}>
                  {formatOffset(o, lang)}
                </option>
              ))}
            </select>
          )}
        </div>
        <button type="button" className={iconBtn} aria-label={t.editor.removeReminderN(number)} onClick={onRemove}>
          <Icon name="trash" size={18} />
        </button>
      </div>
      {r.kind === 'beforeDeadline' && !hasDeadline ? (
        <p className={`${hint} mt-1`}>{t.editor.noDeadlineNoReminder}</p>
      ) : null}
      {r.kind === 'beforeBlock' ? <p className={`${hint} mt-1`}>{t.editor.everyBlock}</p> : null}
    </li>
  );
}
