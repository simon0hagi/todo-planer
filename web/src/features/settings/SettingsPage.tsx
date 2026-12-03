/**
 * Einstellungen: Darstellung (Gerät), Planung und Aufräumen (synchronisiert), Benachrichtigungen
 * (Gerät), Gerät koppeln, Sync-Status, Export.
 */
import { useEffect, useId, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { z } from 'zod';
import { localDate, resolveSettings, SETTINGS_ID, type Settings, type SettingsValues } from '../../core';
import { nowInstant, useClock, useDataEnvironment, useSnapshot, useSyncControl, useSyncStatus, useToday } from '../../app/data/context';
import { useThemeMode, type ThemeMode } from '../../app/themeMode';
import {
  LANGUAGE_CHOICES,
  languageChoice,
  subscribeLanguage,
  useLanguage,
  useT,
  writeLanguageChoice,
  type Catalog,
  type Language,
  type LanguageChoice,
} from '../../app/i18n';
import { useWriter } from '../../app/undo';
import { APP_VERSION } from '../../app/version';
import { useSingleKeyShortcuts } from '../../app/shortcuts/prefs';
import { useCommands } from '../../app/shortcuts/ShortcutsProvider';
import { Link } from '../../app/router';
import { Icon } from '../../app/ui/Icon';
import { btnDanger, btnPrimary, btnSecondary, card, errorText, hint, input, label as labelClass } from '../../app/ui/styles';
import { NotificationSettingsCard } from '../notify/PermissionUi';
import { ConfirmDialog } from '../projects/dialogs';
import { formatAbsoluteDate, formatDuration, formatInstant, formatOffset, weekdayLong } from '../shared/format';
import { PageHeader } from '../shared/PageHeader';
import { buildExport, downloadJson, exportFileName } from './exportData';
import { validatePairing } from './pairing';
import { QrCode } from './QrCode';

function Card({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className={`${card} mb-4 p-4`}>
      <h2 id={id} className="mb-3 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SettingsPage() {
  const env = useDataEnvironment();
  const t = useT();
  return (
    <>
      <PageHeader title={t.nav.settings} />
      <div className="max-w-2xl">
        <ArchiveCard />
        <AppearanceCard />
        <KeyboardCard />
        <PlanningCard />
        <PurgeCard />
        <NotificationSettingsCard />
        <PairingCard />
        <ExportCard />
        {env.demo ? <DemoCard /> : null}
        {/* Ganz unten, nicht synchronisiert (UI-LEITFADEN, Vorgaben für AP22). */}
        <p className="mt-6 text-sm">{t.settings.version(APP_VERSION)}</p>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Erledigt und Papierkorb (W8, AP27): stehen nicht mehr in der Seitenleiste, sondern hier oben. */
function ArchiveCard() {
  const t = useT();
  const row = (to: string, icon: 'check' | 'trash', text: string, hintText: string) => (
    <li>
      <Link to={to} className="flex min-h-12 items-center gap-3 rounded-lg px-1 hover:bg-bg">
        <Icon name={icon} size={18} />
        <span className="flex-1">
          <span className="block">{text}</span>
          <span className="block text-sm text-muted">{hintText}</span>
        </span>
        <Icon name="chevronRight" size={18} className="text-muted" />
      </Link>
    </li>
  );
  return (
    <Card title={t.settings.archiveTitle} id="settings-archive">
      <ul className="-my-1 flex flex-col divide-y divide-line" aria-label={t.settings.archiveTitle}>
        {row('/completed', 'check', t.nav.completed, t.settings.completedHint)}
        {row('/trash', 'trash', t.nav.trash, t.settings.trashHint)}
      </ul>
    </Card>
  );
}

function AppearanceCard() {
  const [mode, setMode] = useThemeMode();
  const name = useId();
  const t = useT();
  const options: { value: ThemeMode; label: string }[] = [
    { value: 'system', label: t.settings.themeSystem },
    { value: 'light', label: t.settings.themeLight },
    { value: 'dark', label: t.settings.themeDark },
  ];
  return (
    <Card title={t.settings.appearance} id="settings-appearance">
      <fieldset>
        <legend className={labelClass}>{t.settings.colorScheme}</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {options.map((o) => (
            <label key={o.value} className="inline-flex min-h-10 items-center gap-2">
              <input type="radio" name={name} className="size-4" checked={mode === o.value} onChange={() => setMode(o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <LanguageRow />
    </Card>
  );
}

/**
 * Row „Sprache“ / "Language" (AP31): System (default), Deutsch, English. Per device, not synced;
 * the language names are not translated. Switching applies at once.
 */
function LanguageRow() {
  const t = useT();
  const name = useId();
  const hintId = useId();
  const choice = useSyncExternalStore(subscribeLanguage, languageChoice, languageChoice);
  const label = (c: LanguageChoice) => (c === 'system' ? t.settings.languageSystem : c === 'de' ? 'Deutsch' : 'English');
  return (
    <fieldset className="mt-4" aria-describedby={hintId}>
      <legend className={labelClass}>{t.settings.language}</legend>
      <div className="mt-2 flex flex-wrap gap-4">
        {LANGUAGE_CHOICES.map((c) => (
          <label key={c} className="inline-flex min-h-10 items-center gap-2" lang={c === 'system' ? undefined : c}>
            <input type="radio" name={name} className="size-4" checked={choice === c} onChange={() => writeLanguageChoice(c)} />
            {label(c)}
          </label>
        ))}
      </div>
      <p id={hintId} className={`${hint} mt-1`}>
        {t.settings.languageHint}
      </p>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------

function KeyboardCard() {
  const [enabled, setEnabled] = useSingleKeyShortcuts();
  const commands = useCommands();
  const hintId = useId();
  const t = useT();
  return (
    <Card title={t.settings.keyboard} id="settings-keyboard">
      <label className="inline-flex min-h-10 items-center gap-2">
        <input
          type="checkbox"
          className="size-4"
          checked={enabled}
          aria-describedby={hintId}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        {t.settings.singleKey}
      </label>
      <p id={hintId} className={`${hint} mt-1`}>
        {t.settings.singleKeyHint}
      </p>
      <button type="button" className="mt-3 min-h-10 text-sm text-accent underline" onClick={commands.openHelp}>
        {t.settings.showShortcuts}
      </button>
    </Card>
  );
}

// ---------------------------------------------------------------------------

const intField = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, message)
    .transform(Number)
    .pipe(z.number().int().min(min, message).max(max, message));

/** Standard-Erinnerung (W17): −1 = aus, sonst 0–40 320 Minuten. */
const reminderField = (message: string) =>
  z
    .string()
    .regex(/^-?\d+$/, message)
    .transform(Number)
    .pipe(z.number().int().min(-1, message).max(40_320, message));

type ReminderChoice = { value: number; label: string };

/** Choices „Standard-Erinnerung ohne Uhrzeit“ (UI-GUIDE "Requirements for AP29"), in the UI language. */
export function allDayReminderChoices(t: Catalog, lang: Language): ReminderChoice[] {
  return [
    { value: -1, label: t.settings.reminderOff },
    { value: 0, label: t.settings.reminderOnDeadlineDay },
    { value: 1440, label: t.settings.withDefault(formatOffset(1440, lang)) },
    { value: 2880, label: formatOffset(2880, lang) },
    { value: 10080, label: t.settings.reminderOneWeek },
  ];
}

/** Choices „Standard-Erinnerung mit Uhrzeit“. */
export function timedReminderChoices(t: Catalog, lang: Language): ReminderChoice[] {
  return [
    { value: -1, label: t.settings.reminderOff },
    { value: 0, label: t.settings.reminderAtDeadline },
    { value: 15, label: formatOffset(15, lang) },
    { value: 30, label: formatOffset(30, lang) },
    { value: 60, label: t.settings.withDefault(formatOffset(60, lang)) },
    { value: 120, label: formatOffset(120, lang) },
    { value: 1440, label: formatOffset(1440, lang) },
  ];
}

/** Die festen Stufen; ein anderer gültiger Wert (z. B. von einem anderen Gerät) kommt einsortiert dazu. */
export function reminderChoices(choices: readonly ReminderChoice[], current: number, lang: Language): ReminderChoice[] {
  if (choices.some((c) => c.value === current)) return [...choices];
  return [...choices, { value: current, label: formatOffset(current, lang) }].sort((a, b) => a.value - b.value);
}

function planningSchema(t: Catalog) {
  return z.object({
    dailyCapacityMin: intField(0, 1440, t.settings.errCapacity),
    defaultBlockMin: intField(5, 1440, t.settings.errBlock),
    weekStart: z.enum(['1', '7']).transform((v) => (v === '1' ? 1 : 7) as 1 | 7),
    defaultReminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, t.settings.errTime),
    plannerStartHour: intField(0, 23, t.settings.errHour),
    defaultReminderAllDayMin: reminderField(t.settings.errChoose),
    defaultReminderTimedMin: reminderField(t.settings.errChoose),
  });
}

type PlanningForm = Record<keyof z.input<ReturnType<typeof planningSchema>>, string>;

function toForm(v: SettingsValues): PlanningForm {
  return {
    dailyCapacityMin: String(v.dailyCapacityMin),
    defaultBlockMin: String(v.defaultBlockMin),
    weekStart: String(v.weekStart),
    defaultReminderTime: v.defaultReminderTime,
    plannerStartHour: String(v.plannerStartHour),
    defaultReminderAllDayMin: String(v.defaultReminderAllDayMin),
    defaultReminderTimedMin: String(v.defaultReminderTimedMin),
  };
}

function PlanningCard() {
  const snapshot = useSnapshot();
  const clock = useClock();
  const writer = useWriter();
  const t = useT();
  const lang = useLanguage();
  const allDayChoices = useMemo(() => allDayReminderChoices(t, lang), [t, lang]);
  const timedChoices = useMemo(() => timedReminderChoices(t, lang), [t, lang]);
  const values = resolveSettings(snapshot.settings);
  const [form, setForm] = useState<PlanningForm>(() => toForm(values));
  const [errors, setErrors] = useState<Partial<Record<keyof PlanningForm, string>>>({});
  const [saved, setSaved] = useState(false);
  const ids = { cap: useId(), block: useId(), week: useId(), time: useId(), start: useId(), allDay: useId(), timed: useId() };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = planningSchema(t).safeParse(form);
    if (!result.success) {
      const next: Partial<Record<keyof PlanningForm, string>> = {};
      for (const issue of result.error.issues) {
        const k = issue.path[0] as keyof PlanningForm;
        next[k] ??= issue.message;
      }
      setErrors(next);
      setSaved(false);
      return;
    }
    setErrors({});
    const now = nowInstant(clock);
    const current = snapshot.settings;
    const record: Settings = current
      ? { ...current, ...result.data, deleted: false }
      : { type: 'settings', id: SETTINGS_ID, createdAt: now, updatedAt: now, deleted: false, ...result.data };
    setSaved(await writer.write([record]));
  };

  const field = (key: keyof PlanningForm, id: string, labelText: string, control: ReactNode, extra?: ReactNode) => (
    <div>
      <label htmlFor={id} className={labelClass}>
        {labelText}
      </label>
      {control}
      {extra}
      {errors[key] ? (
        <p id={`${id}-err`} className={`${errorText} mt-1`}>
          {errors[key]}
        </p>
      ) : null}
    </div>
  );
  const set = (key: keyof PlanningForm) => (e: { target: { value: string } }) => {
    setForm({ ...form, [key]: e.target.value });
    setSaved(false);
  };
  const described = (key: keyof PlanningForm, id: string) => (errors[key] ? `${id}-err` : undefined);
  const cap = Number(form.dailyCapacityMin);

  return (
    <Card title={t.settings.planning} id="settings-planning">
      <p className={`${hint} mb-3`}>{t.settings.allDevices}</p>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4 sm:grid-cols-2">
        {field(
          'dailyCapacityMin',
          ids.cap,
          t.settings.dailyCapacity,
          <input
            id={ids.cap}
            type="number"
            inputMode="numeric"
            min={0}
            max={1440}
            step={15}
            className={`${input} mt-1`}
            value={form.dailyCapacityMin}
            onChange={set('dailyCapacityMin')}
            aria-invalid={errors.dailyCapacityMin ? true : undefined}
            aria-describedby={described('dailyCapacityMin', ids.cap)}
          />,
          Number.isInteger(cap) && cap > 0 && cap <= 1440 ? <p className={`${hint} mt-1`}>{t.settings.perDay(formatDuration(cap))}</p> : null,
        )}
        {field(
          'defaultBlockMin',
          ids.block,
          t.settings.defaultBlock,
          <input
            id={ids.block}
            type="number"
            inputMode="numeric"
            min={5}
            max={1440}
            step={5}
            className={`${input} mt-1`}
            value={form.defaultBlockMin}
            onChange={set('defaultBlockMin')}
            aria-invalid={errors.defaultBlockMin ? true : undefined}
            aria-describedby={described('defaultBlockMin', ids.block)}
          />,
        )}
        {field(
          'weekStart',
          ids.week,
          t.settings.weekStart,
          <select id={ids.week} className={`${input} mt-1`} value={form.weekStart} onChange={set('weekStart')}>
            <option value="1">{weekdayLong(1, lang)}</option>
            <option value="7">{weekdayLong(7, lang)}</option>
          </select>,
        )}
        {field(
          'defaultReminderTime',
          ids.time,
          t.settings.reminderTime,
          <input
            id={ids.time}
            type="time"
            className={`${input} mt-1`}
            value={form.defaultReminderTime}
            onChange={set('defaultReminderTime')}
            aria-invalid={errors.defaultReminderTime ? true : undefined}
            aria-describedby={described('defaultReminderTime', ids.time)}
          />,
          <p className={`${hint} mt-1`}>{t.settings.reminderTimeHint}</p>,
        )}
        {field(
          'defaultReminderAllDayMin',
          ids.allDay,
          t.settings.reminderAllDay,
          <select id={ids.allDay} className={`${input} mt-1`} value={form.defaultReminderAllDayMin} onChange={set('defaultReminderAllDayMin')}>
            {reminderChoices(allDayChoices, Number(form.defaultReminderAllDayMin), lang).map((c) => (
              <option key={c.value} value={String(c.value)}>
                {c.label}
              </option>
            ))}
          </select>,
          <p className={`${hint} mt-1`}>{t.settings.reminderAllDayHint}</p>,
        )}
        {field(
          'defaultReminderTimedMin',
          ids.timed,
          t.settings.reminderTimed,
          <select id={ids.timed} className={`${input} mt-1`} value={form.defaultReminderTimedMin} onChange={set('defaultReminderTimedMin')}>
            {reminderChoices(timedChoices, Number(form.defaultReminderTimedMin), lang).map((c) => (
              <option key={c.value} value={String(c.value)}>
                {c.label}
              </option>
            ))}
          </select>,
        )}
        {field(
          'plannerStartHour',
          ids.start,
          t.settings.plannerStart,
          <input
            id={ids.start}
            type="number"
            inputMode="numeric"
            min={0}
            max={23}
            step={1}
            className={`${input} mt-1`}
            value={form.plannerStartHour}
            onChange={set('plannerStartHour')}
            aria-invalid={errors.plannerStartHour ? true : undefined}
            aria-describedby={described('plannerStartHour', ids.start)}
          />,
        )}
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="submit" className={btnPrimary}>
            {t.common.save}
          </button>
          <span role="status" className="text-sm text-muted">
            {saved ? t.settings.saved : ''}
          </span>
        </div>
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------

/** Stufen der Auswahl „Endgültig entfernen nach“ (UI-LEITFADEN, Vorgaben für AP21). */
const PURGE_MONTHS: readonly number[] = [1, 3, 6, 12, 24];

/** Die festen Stufen; ein anderer gültiger Wert (z. B. von einem anderen Gerät) kommt dazu. */
export function purgeMonthOptions(current: number): number[] {
  return PURGE_MONTHS.includes(current) ? [...PURGE_MONTHS] : [...PURGE_MONTHS, current].sort((a, b) => a - b);
}

export function purgeMonthLabel(months: number, t: Catalog): string {
  const text = t.settings.months(months);
  return months === 6 ? t.settings.withDefault(text) : text;
}

function PurgeCard() {
  const snapshot = useSnapshot();
  const clock = useClock();
  const writer = useWriter();
  const t = useT();
  const { purgeMonths } = resolveSettings(snapshot.settings);
  const [saved, setSaved] = useState(false);
  const selectId = useId();
  const hintId = useId();

  const change = async (value: string) => {
    const months = Number(value);
    if (!Number.isInteger(months) || months < 1 || months > 120 || months === purgeMonths) return;
    const now = nowInstant(clock);
    const current = snapshot.settings;
    const record: Settings = current
      ? { ...current, purgeMonths: months, deleted: false }
      : { type: 'settings', id: SETTINGS_ID, createdAt: now, updatedAt: now, deleted: false, purgeMonths: months };
    setSaved(await writer.write([record]));
  };

  return (
    <Card title={t.settings.purge} id="settings-purge">
      <p className={`${hint} mb-3`}>{t.settings.allDevices}</p>
      <label htmlFor={selectId} className={labelClass}>
        {t.settings.purgeAfter}
      </label>
      <div className="flex items-center gap-3">
        <select
          id={selectId}
          className={`${input} mt-1 max-w-xs`}
          value={String(purgeMonths)}
          aria-describedby={hintId}
          onChange={(e) => {
            setSaved(false);
            void change(e.target.value);
          }}
        >
          {purgeMonthOptions(purgeMonths).map((n) => (
            <option key={n} value={String(n)}>
              {purgeMonthLabel(n, t)}
            </option>
          ))}
        </select>
        <span role="status" className="text-sm text-muted">
          {saved ? t.settings.saved : ''}
        </span>
      </div>
      <p id={hintId} className={`${hint} mt-2`}>
        {t.settings.purgeHint}
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------------------

function PairingCard() {
  const sync = useSyncControl();
  const status = useSyncStatus();
  const today = useToday();
  const clock = useClock();
  const t = useT();
  const lang = useLanguage();
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [errors, setErrors] = useState<{ url?: string; key?: string }>({});
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedPairing, setPairing] = useState<{ url: string; key: string } | null>(null);
  const [qrWanted, setQr] = useState(false);
  const [confirmUnpair, setConfirmUnpair] = useState(false);
  const ids = { url: useId(), key: useId() };
  const paired = status.state !== 'unpaired';
  const pairing = paired ? loadedPairing : null;
  const qr = paired && qrWanted;

  useEffect(() => {
    if (!paired) return;
    let alive = true;
    void sync.getPairing().then((p) => {
      if (alive) setPairing(p);
    });
    return () => {
      alive = false;
      setQr(false);
    };
  }, [paired, sync]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const checked = validatePairing(url, key, t);
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setResult(null);
    try {
      const r = await sync.pair(checked.value.url, checked.value.key);
      if (r.ok) {
        setKey('');
        setResult({ ok: true, text: t.settings.pairedOk });
      } else {
        setResult({ ok: false, text: t.sync.pairErrors[r.error] });
      }
    } catch {
      setResult({ ok: false, text: t.sync.pairErrors.network });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t.settings.pairDevice} id="settings-pairing">
      {!paired ? (
        <>
          <p className="mb-3 text-sm">
            {t.settings.pairIntro}
          </p>
          <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3" autoComplete="off">
            <div>
              <label htmlFor={ids.url} className={labelClass}>
                {t.settings.serverUrl}
              </label>
              <input
                id={ids.url}
                type="url"
                inputMode="url"
                className={`${input} mt-1`}
                placeholder="https://script.google.com/macros/s/…/exec"
                value={url}
                spellCheck={false}
                autoCapitalize="off"
                onChange={(e) => setUrl(e.target.value)}
                aria-invalid={errors.url ? true : undefined}
                aria-describedby={errors.url ? `${ids.url}-err` : undefined}
              />
              {errors.url ? (
                <p id={`${ids.url}-err`} className={`${errorText} mt-1`}>
                  {errors.url}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor={ids.key} className={labelClass}>
                {t.settings.syncKey}
              </label>
              <input
                id={ids.key}
                type="password"
                className={`${input} mt-1`}
                value={key}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="off"
                onChange={(e) => setKey(e.target.value)}
                aria-invalid={errors.key ? true : undefined}
                aria-describedby={errors.key ? `${ids.key}-err` : undefined}
              />
              {errors.key ? (
                <p id={`${ids.key}-err`} className={`${errorText} mt-1`}>
                  {errors.key}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-3">
              <button type="submit" className={btnPrimary} disabled={busy}>
                {busy ? t.settings.checking : t.settings.pair}
              </button>
            </div>
          </form>
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            {t.settings.pairedWith} <span className="break-all font-medium">{pairing?.url ?? '…'}</span>
          </p>
          {status.lastError === 'auth' ? (
            <p role="alert" className="text-sm text-danger">
              {t.sync.statusErrors.auth}
            </p>
          ) : null}
          <p className="text-sm">
            {t.settings.qrIntro}
          </p>
          <div className="flex flex-wrap gap-2">
            {qr ? (
              <button type="button" className={btnSecondary} onClick={() => setQr(false)}>
                {t.settings.hideQr}
              </button>
            ) : (
              <button type="button" className={btnPrimary} onClick={() => setQr(true)} disabled={pairing === null}>
                {t.settings.showQr}
              </button>
            )}
            <button type="button" className={btnDanger} onClick={() => setConfirmUnpair(true)}>
              {t.settings.unpair}
            </button>
          </div>
          {qr && pairing ? (
            <div className="flex flex-col items-start gap-2">
              <QrCode text={JSON.stringify({ url: pairing.url, key: pairing.key })} label={t.settings.qrLabel} />
              <p className={hint}>{t.settings.qrHint}</p>
            </div>
          ) : null}
        </div>
      )}
      {result ? (
        <p role="status" className={`mt-3 text-sm ${result.ok ? 'text-text' : 'text-danger'}`}>
          {result.text}
        </p>
      ) : null}

      <h3 className="mb-2 mt-5 font-semibold">{t.settings.syncHeading}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">{t.settings.syncState}</dt>
        <dd>{t.settings.states[status.state]}</dd>
        <dt className="text-muted">{t.settings.lastSync}</dt>
        <dd>{status.lastSyncAt ? formatInstant(status.lastSyncAt, today, clock.zone, lang) : t.settings.never}</dd>
        <dt className="text-muted">{t.settings.pending}</dt>
        <dd>{t.settings.changes(status.pendingCount)}</dd>
        <dt className="text-muted">{t.settings.lastError}</dt>
        <dd className={status.lastError ? 'text-danger' : undefined}>
          {status.lastError ? t.sync.statusErrors[status.lastError] : t.settings.noError}
        </dd>
        {status.purgedBefore ? (
          <>
            <dt className="text-muted">{t.settings.purgedUntil}</dt>
            <dd>{formatAbsoluteDate(localDate(status.purgedBefore, clock.zone), today, lang)}</dd>
          </>
        ) : null}
      </dl>
      {paired ? (
        <button type="button" className={`${btnSecondary} mt-3`} onClick={() => sync.requestSync()}>
          <Icon name="sync" size={18} />
          {t.sync.syncNow}
        </button>
      ) : null}
      {confirmUnpair ? (
        <ConfirmDialog
          title={t.settings.unpairTitle}
          text={t.settings.unpairText}
          confirmLabel={t.settings.unpair}
          onConfirm={() => {
            setResult(null);
            void sync.unpair();
          }}
          onClose={() => setConfirmUnpair(false)}
        />
      ) : null}
    </Card>
  );
}


// ---------------------------------------------------------------------------

function ExportCard() {
  const snapshot = useSnapshot();
  const clock = useClock();
  const today = useToday();
  const t = useT();
  const count =
    snapshot.projects.length +
    snapshot.sections.length +
    snapshot.tasks.length +
    snapshot.labels.length +
    snapshot.reminders.length +
    snapshot.timeBlocks.length +
    snapshot.completions.length +
    snapshot.filters.length +
    snapshot.templates.length +
    (snapshot.settings ? 1 : 0);
  return (
    <Card title={t.settings.exportTitle} id="settings-export">
      <p className="mb-3 text-sm">
        {t.settings.exportText(count)}
      </p>
      <button
        type="button"
        className={btnSecondary}
        onClick={() => downloadJson(exportFileName(today), buildExport(snapshot, nowInstant(clock)))}
      >
        <Icon name="download" size={18} />
        {t.settings.exportButton}
      </button>
    </Card>
  );
}

// ---------------------------------------------------------------------------

/** Demo-Daten: nur auf ausdrücklichen Wunsch und mit Rückfrage, weil sie wie eigene Daten abgeglichen werden. */
function DemoCard() {
  const env = useDataEnvironment();
  const writer = useWriter();
  const status = useSyncStatus();
  const [confirm, setConfirm] = useState(false);
  const t = useT();
  const demo = env.demo;
  if (!demo) return null;
  return (
    <Card title={t.settings.demoTitle} id="settings-demo">
      <p className="mb-3 text-sm">
        {t.settings.demoText}
      </p>
      <button type="button" className={btnSecondary} onClick={() => setConfirm(true)}>
        {t.settings.demoButton}
      </button>
      {confirm ? (
        <ConfirmDialog
          title={t.settings.demoConfirmTitle}
          text={status.state === 'unpaired' ? t.settings.demoConfirmLocal : t.settings.demoConfirmSynced}
          confirmLabel={t.settings.demoConfirm}
          onConfirm={() =>
            void demo.load().then(
              () => writer.notify(t.settings.demoAdded),
              () => writer.notify(t.settings.demoFailed),
            )
          }
          onClose={() => setConfirm(false)}
        />
      ) : null}
    </Card>
  );
}
