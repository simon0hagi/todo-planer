/**
 * Einstellungen: Darstellung (Gerät), Planung und Aufräumen (synchronisiert), Benachrichtigungen
 * (Gerät), Gerät koppeln, Sync-Status, Export.
 */
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { z } from 'zod';
import { localDate, resolveSettings, SETTINGS_ID, type Settings, type SettingsValues } from '../../core';
import { nowInstant, useClock, useDataEnvironment, useSnapshot, useSyncControl, useSyncStatus, useToday } from '../../app/data/context';
import { useThemeMode, type ThemeMode } from '../../app/themeMode';
import { useWriter } from '../../app/undo';
import { APP_VERSION } from '../../app/version';
import { useSingleKeyShortcuts } from '../../app/shortcuts/prefs';
import { useCommands } from '../../app/shortcuts/ShortcutsProvider';
import { Link } from '../../app/router';
import { Icon } from '../../app/ui/Icon';
import { btnDanger, btnPrimary, btnSecondary, card, errorText, hint, input, label as labelClass } from '../../app/ui/styles';
import { NotificationSettingsCard } from '../notify/PermissionUi';
import { ConfirmDialog } from '../projects/dialogs';
import { formatAbsoluteDate, formatDuration, formatInstant, formatOffset } from '../shared/format';
import { PageHeader } from '../shared/PageHeader';
import { buildExport, downloadJson, exportFileName } from './exportData';
import { SYNC_ERROR_TEXT, SYNC_STATUS_ERROR_TEXT, validatePairing } from './pairing';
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
  return (
    <>
      <PageHeader title="Einstellungen" />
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
        <p className="mt-6 text-sm">Version {APP_VERSION}</p>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Erledigt und Papierkorb (W8, AP27): stehen nicht mehr in der Seitenleiste, sondern hier oben. */
function ArchiveCard() {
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
    <Card title="Erledigt und Papierkorb" id="settings-archive">
      <ul className="-my-1 flex flex-col divide-y divide-line" aria-label="Erledigt und Papierkorb">
        {row('/completed', 'check', 'Erledigt', 'Erledigte Aufgaben und Verlauf wiederkehrender Aufgaben')}
        {row('/trash', 'trash', 'Papierkorb', 'Gelöschtes 30 Tage lang wiederherstellen')}
      </ul>
    </Card>
  );
}

function AppearanceCard() {
  const [mode, setMode] = useThemeMode();
  const name = useId();
  const options: { value: ThemeMode; label: string }[] = [
    { value: 'system', label: 'Wie das System' },
    { value: 'light', label: 'Hell' },
    { value: 'dark', label: 'Dunkel' },
  ];
  return (
    <Card title="Darstellung" id="settings-appearance">
      <fieldset>
        <legend className={labelClass}>Farbschema (nur auf diesem Gerät)</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {options.map((o) => (
            <label key={o.value} className="inline-flex min-h-10 items-center gap-2">
              <input type="radio" name={name} className="size-4" checked={mode === o.value} onChange={() => setMode(o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
    </Card>
  );
}

// ---------------------------------------------------------------------------

function KeyboardCard() {
  const [enabled, setEnabled] = useSingleKeyShortcuts();
  const commands = useCommands();
  const hintId = useId();
  return (
    <Card title="Tastatur" id="settings-keyboard">
      <label className="inline-flex min-h-10 items-center gap-2">
        <input
          type="checkbox"
          className="size-4"
          checked={enabled}
          aria-describedby={hintId}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        Einzeltasten-Kürzel
      </label>
      <p id={hintId} className={`${hint} mt-1`}>
        Kürzel wie q, j, k, e oder g dann h. Nur auf diesem Gerät. Strg+K (⌘K) für die Befehlspalette bleibt immer an.
      </p>
      <button type="button" className="mt-3 min-h-10 text-sm text-accent underline" onClick={commands.openHelp}>
        Tastenkürzel anzeigen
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
const reminderField = z
  .string()
  .regex(/^-?\d+$/, 'Wähle einen Wert.')
  .transform(Number)
  .pipe(z.number().int().min(-1, 'Wähle einen Wert.').max(40_320, 'Wähle einen Wert.'));

/** Auswahl „Standard-Erinnerung ohne Uhrzeit“ (UI-LEITFADEN „Vorgaben für AP29“). */
export const ALL_DAY_REMINDER_CHOICES: readonly { value: number; label: string }[] = [
  { value: -1, label: 'Aus' },
  { value: 0, label: 'Am Tag der Deadline' },
  { value: 1440, label: '1 Tag vorher (Vorgabe)' },
  { value: 2880, label: '2 Tage vorher' },
  { value: 10080, label: '1 Woche vorher' },
];

/** Auswahl „Standard-Erinnerung mit Uhrzeit“. */
export const TIMED_REMINDER_CHOICES: readonly { value: number; label: string }[] = [
  { value: -1, label: 'Aus' },
  { value: 0, label: 'Zur Deadline' },
  { value: 15, label: '15 min vorher' },
  { value: 30, label: '30 min vorher' },
  { value: 60, label: '1 h vorher (Vorgabe)' },
  { value: 120, label: '2 h vorher' },
  { value: 1440, label: '1 Tag vorher' },
];

/** Die festen Stufen; ein anderer gültiger Wert (z. B. von einem anderen Gerät) kommt einsortiert dazu. */
export function reminderChoices(choices: readonly { value: number; label: string }[], current: number): { value: number; label: string }[] {
  if (choices.some((c) => c.value === current)) return [...choices];
  return [...choices, { value: current, label: formatOffset(current) }].sort((a, b) => a.value - b.value);
}

const planningSchema = z.object({
  dailyCapacityMin: intField(0, 1440, 'Gib eine Zahl zwischen 0 und 1440 Minuten ein.'),
  defaultBlockMin: intField(5, 1440, 'Gib eine Zahl zwischen 5 und 1440 Minuten ein.'),
  weekStart: z.enum(['1', '7']).transform((v) => (v === '1' ? 1 : 7) as 1 | 7),
  defaultReminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Gib eine Uhrzeit wie 09:00 ein.'),
  plannerStartHour: intField(0, 23, 'Gib eine Stunde zwischen 0 und 23 ein.'),
  defaultReminderAllDayMin: reminderField,
  defaultReminderTimedMin: reminderField,
});

type PlanningForm = Record<keyof z.input<typeof planningSchema>, string>;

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
  const values = resolveSettings(snapshot.settings);
  const [form, setForm] = useState<PlanningForm>(() => toForm(values));
  const [errors, setErrors] = useState<Partial<Record<keyof PlanningForm, string>>>({});
  const [saved, setSaved] = useState(false);
  const ids = { cap: useId(), block: useId(), week: useId(), time: useId(), start: useId(), allDay: useId(), timed: useId() };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = planningSchema.safeParse(form);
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
    <Card title="Planung" id="settings-planning">
      <p className={`${hint} mb-3`}>Gilt auf allen gekoppelten Geräten.</p>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4 sm:grid-cols-2">
        {field(
          'dailyCapacityMin',
          ids.cap,
          'Tageskapazität (Minuten)',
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
          Number.isInteger(cap) && cap > 0 && cap <= 1440 ? <p className={`${hint} mt-1`}>{formatDuration(cap)} pro Tag</p> : null,
        )}
        {field(
          'defaultBlockMin',
          ids.block,
          'Standard-Blocklänge (Minuten)',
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
          'Woche beginnt am',
          <select id={ids.week} className={`${input} mt-1`} value={form.weekStart} onChange={set('weekStart')}>
            <option value="1">Montag</option>
            <option value="7">Sonntag</option>
          </select>,
        )}
        {field(
          'defaultReminderTime',
          ids.time,
          'Bezugszeit für Erinnerungen',
          <input
            id={ids.time}
            type="time"
            className={`${input} mt-1`}
            value={form.defaultReminderTime}
            onChange={set('defaultReminderTime')}
            aria-invalid={errors.defaultReminderTime ? true : undefined}
            aria-describedby={described('defaultReminderTime', ids.time)}
          />,
          <p className={`${hint} mt-1`}>Für Erinnerungen vor einer Deadline ohne Uhrzeit.</p>,
        )}
        {field(
          'defaultReminderAllDayMin',
          ids.allDay,
          'Standard-Erinnerung ohne Uhrzeit',
          <select id={ids.allDay} className={`${input} mt-1`} value={form.defaultReminderAllDayMin} onChange={set('defaultReminderAllDayMin')}>
            {reminderChoices(ALL_DAY_REMINDER_CHOICES, Number(form.defaultReminderAllDayMin)).map((c) => (
              <option key={c.value} value={String(c.value)}>
                {c.label}
              </option>
            ))}
          </select>,
          <p className={`${hint} mt-1`}>Bezogen auf die Bezugszeit. Gilt für Deadlines, die du ab jetzt setzt.</p>,
        )}
        {field(
          'defaultReminderTimedMin',
          ids.timed,
          'Standard-Erinnerung mit Uhrzeit',
          <select id={ids.timed} className={`${input} mt-1`} value={form.defaultReminderTimedMin} onChange={set('defaultReminderTimedMin')}>
            {reminderChoices(TIMED_REMINDER_CHOICES, Number(form.defaultReminderTimedMin)).map((c) => (
              <option key={c.value} value={String(c.value)}>
                {c.label}
              </option>
            ))}
          </select>,
        )}
        {field(
          'plannerStartHour',
          ids.start,
          'Planer beginnt um (Stunde)',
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
            Speichern
          </button>
          <span role="status" className="text-sm text-muted">
            {saved ? 'Gespeichert.' : ''}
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

export function purgeMonthLabel(months: number): string {
  const text = months === 1 ? '1 Monat' : `${months} Monate`;
  return months === 6 ? `${text} (Vorgabe)` : text;
}

export const PURGE_HINT =
  'Erledigte Aufgaben, gelöschte Einträge und der Verlauf wiederkehrender Aufgaben werden nach dieser Frist endgültig vom Server entfernt. Der Server räumt einmal täglich auf. Neuere Änderungen bleiben erhalten.';

function PurgeCard() {
  const snapshot = useSnapshot();
  const clock = useClock();
  const writer = useWriter();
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
    <Card title="Aufräumen" id="settings-purge">
      <p className={`${hint} mb-3`}>Gilt auf allen gekoppelten Geräten.</p>
      <label htmlFor={selectId} className={labelClass}>
        Endgültig entfernen nach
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
              {purgeMonthLabel(n)}
            </option>
          ))}
        </select>
        <span role="status" className="text-sm text-muted">
          {saved ? 'Gespeichert.' : ''}
        </span>
      </div>
      <p id={hintId} className={`${hint} mt-2`}>
        {PURGE_HINT}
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
    const checked = validatePairing(url, key);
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
        setResult({ ok: true, text: 'Gekoppelt. Der Abgleich läuft ab jetzt automatisch.' });
      } else {
        setResult({ ok: false, text: SYNC_ERROR_TEXT[r.error] });
      }
    } catch {
      setResult({ ok: false, text: SYNC_ERROR_TEXT.network });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Gerät koppeln" id="settings-pairing">
      {!paired ? (
        <>
          <p className="mb-3 text-sm">
            Gib die Adresse deines Servers und den Sync-Schlüssel ein. Beides findest du in deiner Google-Tabelle. Koppel nur
            eigene Geräte.
          </p>
          <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3" autoComplete="off">
            <div>
              <label htmlFor={ids.url} className={labelClass}>
                Server-Adresse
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
                Sync-Schlüssel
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
                {busy ? 'Prüfe …' : 'Koppeln'}
              </button>
            </div>
          </form>
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            Gekoppelt mit <span className="break-all font-medium">{pairing?.url ?? '…'}</span>
          </p>
          {status.lastError === 'auth' ? (
            <p role="alert" className="text-sm text-danger">
              {SYNC_STATUS_ERROR_TEXT.auth}
            </p>
          ) : null}
          <p className="text-sm">
            Übernimm die Kopplung auf dein Handy, indem du dort den QR-Code scannst.
          </p>
          <div className="flex flex-wrap gap-2">
            {qr ? (
              <button type="button" className={btnSecondary} onClick={() => setQr(false)}>
                QR-Code ausblenden
              </button>
            ) : (
              <button type="button" className={btnPrimary} onClick={() => setQr(true)} disabled={pairing === null}>
                QR-Code zeigen
              </button>
            )}
            <button type="button" className={btnDanger} onClick={() => setConfirmUnpair(true)}>
              Entkoppeln
            </button>
          </div>
          {qr && pairing ? (
            <div className="flex flex-col items-start gap-2">
              <QrCode text={JSON.stringify({ url: pairing.url, key: pairing.key })} label="QR-Code mit Server-Adresse und Sync-Schlüssel" />
              <p className={hint}>Der Code enthält deinen Sync-Schlüssel. Zeig ihn niemandem und blende ihn danach wieder aus.</p>
            </div>
          ) : null}
        </div>
      )}
      {result ? (
        <p role="status" className={`mt-3 text-sm ${result.ok ? 'text-text' : 'text-danger'}`}>
          {result.text}
        </p>
      ) : null}

      <h3 className="mb-2 mt-5 font-semibold">Abgleich</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Zustand</dt>
        <dd>{STATE_TEXT[status.state]}</dd>
        <dt className="text-muted">Letzter Abgleich</dt>
        <dd>{status.lastSyncAt ? formatInstant(status.lastSyncAt, today, clock.zone) : 'noch nie'}</dd>
        <dt className="text-muted">Ausstehend</dt>
        <dd>{status.pendingCount === 1 ? '1 Änderung' : `${status.pendingCount} Änderungen`}</dd>
        <dt className="text-muted">Letzter Fehler</dt>
        <dd className={status.lastError ? 'text-danger' : undefined}>
          {status.lastError ? SYNC_STATUS_ERROR_TEXT[status.lastError] : 'keiner'}
        </dd>
        {status.purgedBefore ? (
          <>
            <dt className="text-muted">Aufgeräumt bis</dt>
            <dd>{formatAbsoluteDate(localDate(status.purgedBefore, clock.zone), today)}</dd>
          </>
        ) : null}
      </dl>
      {paired ? (
        <button type="button" className={`${btnSecondary} mt-3`} onClick={() => sync.requestSync()}>
          <Icon name="sync" size={18} />
          Jetzt abgleichen
        </button>
      ) : null}
      {confirmUnpair ? (
        <ConfirmDialog
          title="Gerät entkoppeln?"
          text="Adresse und Schlüssel werden auf diesem Gerät vergessen. Deine Aufgaben bleiben hier erhalten, werden aber nicht mehr abgeglichen."
          confirmLabel="Entkoppeln"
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

export const STATE_TEXT: Record<string, string> = {
  unpaired: 'Nicht gekoppelt',
  idle: 'Bereit',
  syncing: 'Gleicht ab …',
  error: 'Fehler',
};

// ---------------------------------------------------------------------------

function ExportCard() {
  const snapshot = useSnapshot();
  const clock = useClock();
  const today = useToday();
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
    <Card title="Export" id="settings-export">
      <p className="mb-3 text-sm">
        Lädt alle Datensätze ({count}) als JSON-Datei herunter, auch gelöschte. Adresse und Sync-Schlüssel sind nicht enthalten.
      </p>
      <button
        type="button"
        className={btnSecondary}
        onClick={() => downloadJson(exportFileName(today), buildExport(snapshot, nowInstant(clock)))}
      >
        <Icon name="download" size={18} />
        Daten exportieren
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
  const demo = env.demo;
  if (!demo) return null;
  return (
    <Card title="Demo-Daten" id="settings-demo">
      <p className="mb-3 text-sm">
        Fügt ein paar Beispiel-Projekte, Labels und Aufgaben ein, damit du die Ansichten ausprobieren kannst.
      </p>
      <button type="button" className={btnSecondary} onClick={() => setConfirm(true)}>
        Demo-Daten einfügen
      </button>
      {confirm ? (
        <ConfirmDialog
          title="Demo-Daten einfügen?"
          text={
            status.state === 'unpaired'
              ? 'Die Beispiele werden wie eigene Aufgaben auf diesem Gerät gespeichert. Du kannst sie danach einzeln löschen.'
              : 'Die Beispiele werden wie eigene Aufgaben gespeichert und auf alle gekoppelten Geräte übertragen. Du kannst sie danach einzeln löschen.'
          }
          confirmLabel="Einfügen"
          onConfirm={() =>
            void demo.load().then(
              () => writer.notify('Demo-Daten eingefügt'),
              () => writer.notify('Demo-Daten konnten nicht eingefügt werden.'),
            )
          }
          onClose={() => setConfirm(false)}
        />
      ) : null}
    </Card>
  );
}
