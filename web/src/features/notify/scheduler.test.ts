import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRepository } from '../../app/data/MemoryRepository';
import { createLedger, type KeyValueStorage } from './browser';
import { occurrenceId } from './logic';
import { globalTimers, NotificationScheduler, type SchedulerTimers } from './scheduler';
import { completion, FakeNotificationApi, memoryStorage, project, reminder, task, timeBlock } from './testing';

const ZONE = 'Europe/Berlin';
const START = Date.parse('2026-11-23T10:00:00.000Z'); // Montag, 11:00 in Berlin
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();

/** Zeitgeber eines gedrosselten Hintergrund-Tabs: der lange `setTimeout` kommt nie, der Takt schon. */
const throttledTimers: SchedulerTimers = { ...globalTimers, setTimeout: () => null, clearTimeout: () => undefined };
/** Ruhezustand: gar nichts läuft, bis der Tab ein Ereignis bekommt. */
const frozenTimers: SchedulerTimers = {
  setTimeout: () => null,
  clearTimeout: () => undefined,
  setInterval: () => null,
  clearInterval: () => undefined,
};

interface Tab {
  repo: MemoryRepository;
  api: FakeNotificationApi;
  scheduler: NotificationScheduler;
  doc: EventTarget;
  win: EventTarget;
  opened: string[];
  focused: { count: number };
}

const tabs: Tab[] = [];

function openTab(
  options: { initial?: unknown[]; repo?: MemoryRepository; api?: FakeNotificationApi; storage?: KeyValueStorage; timers?: SchedulerTimers } = {},
): Tab {
  const repo = options.repo ?? new MemoryRepository({ now: () => Date.now(), initial: options.initial ?? [] });
  const api = options.api ?? new FakeNotificationApi('granted');
  const doc = new EventTarget();
  const win = new EventTarget();
  const opened: string[] = [];
  const focused = { count: 0 };
  const scheduler = new NotificationScheduler({
    repository: repo,
    clock: { now: () => Date.now(), zone: ZONE },
    api,
    ledger: createLedger(options.storage ?? memoryStorage()),
    exclusive: async (t) => t(),
    openTask: (id) => opened.push(id),
    focusWindow: () => {
      focused.count += 1;
    },
    doc,
    win,
    ...(options.timers ? { timers: options.timers } : {}),
  });
  scheduler.start();
  const tab = { repo, api, scheduler, doc, win, opened, focused };
  tabs.push(tab);
  return tab;
}

/** Aufgabe „t“ mit fester Erinnerung „r“ in `inMs`. */
function withReminder(inMs: number, taskPatch: Parameters<typeof task>[1] = {}) {
  return [task('t', { title: 'Steuer abgeben', ...taskPatch }), reminder('r', 't', { at: iso(START + inMs) })];
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  for (const t of tabs.splice(0)) t.scheduler.stop();
  vi.useRealTimers();
});

describe('Planen und Auslösen', () => {
  it('zeigt die Erinnerung pünktlich, mit Titel, Text und tag = key', async () => {
    const { api } = openTab({ initial: withReminder(2 * MIN) });
    await vi.advanceTimersByTimeAsync(2 * MIN - SEC);
    expect(api.shown).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(SEC);
    expect(api.shown).toHaveLength(1);
    expect(api.shown[0]).toMatchObject({ title: 'Steuer abgeben', options: { body: 'Eingang', tag: 'r' } });
  });

  it('plant neu, wenn Daten dazukommen (auch durch Abgleich)', async () => {
    const { api, repo } = openTab({ initial: [project('p', 'Büro'), task('t', { title: 'Bericht', projectId: 'p' })] });
    await repo.write([reminder('r', 't', { at: iso(START + 5 * MIN) })]);
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(api.shown.map((n) => [n.title, n.options.body])).toEqual([['Bericht', 'Büro']]);
  });

  it('zeigt nichts, was beim Öffnen der Seite schon vorbei war', async () => {
    const { api } = openTab({ initial: withReminder(-MIN) });
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(api.shown).toHaveLength(0);
  });

  it('zeigt jede Auslösung nur einmal, auch bei weiteren Prüfungen', async () => {
    const { api, win, doc } = openTab({ initial: withReminder(MIN) });
    await vi.advanceTimersByTimeAsync(MIN);
    win.dispatchEvent(new Event('focus'));
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(api.shown).toHaveLength(1);
  });

  it('verschobene Erinnerung: nicht zur alten Zeit, sondern zur neuen; gleiche tag', async () => {
    const { api, repo } = openTab({ initial: withReminder(2 * MIN) });
    await vi.advanceTimersByTimeAsync(MIN);
    const r = repo.getSnapshot().reminders[0];
    await repo.write([{ ...r!, at: iso(START + 10 * MIN) }]);
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect(api.shown).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(7 * MIN);
    expect(api.shown).toHaveLength(1);
    expect(api.shown[0]?.options.tag).toBe('r');
  });

  it('Zeitblock-Erinnerung je Block mit eigenem Schlüssel', async () => {
    const { api } = openTab({
      initial: [
        task('t', { title: 'Lernen' }),
        reminder('r', 't', { kind: 'beforeBlock', offsetMin: 5 }),
        timeBlock('b1', 't', iso(START + 10 * MIN), iso(START + 70 * MIN)),
        timeBlock('b2', 't', iso(START + 2 * HOUR), iso(START + 3 * HOUR)),
      ],
    });
    await vi.advanceTimersByTimeAsync(2 * HOUR);
    expect(api.shown.map((n) => n.options.tag)).toEqual(['r:b1', 'r:b2']);
    expect(api.shown[0]?.options.body).toBe('Zeitblock: Heute 11:10–12:10\nEingang');
  });

  it('weit entfernte Erinnerungen: Zeitgeber höchstens 1 h, Vorausschau rollt mit', async () => {
    const { api } = openTab({ initial: withReminder(3 * 24 * HOUR) });
    await vi.advanceTimersByTimeAsync(3 * 24 * HOUR - MIN);
    expect(api.shown).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(MIN);
    expect(api.shown).toHaveLength(1);
  });
});

describe('Gedrosselte Hintergrund-Tabs und Ruhezustand', () => {
  it('gedrosselt: der 30-s-Takt zeigt die Erinnerung trotzdem, höchstens 30 s zu spät', async () => {
    const { api } = openTab({ initial: withReminder(2 * MIN + 5 * SEC), timers: throttledTimers });
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect(api.shown).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30 * SEC);
    expect(api.shown).toHaveLength(1);
  });

  it('nach Ruhezustand (3 h): beim Sichtbarwerden nachgeholt', async () => {
    const { api, doc } = openTab({ initial: withReminder(10 * MIN), timers: frozenTimers });
    vi.setSystemTime(START + 3 * HOUR);
    expect(api.shown).toHaveLength(0);
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.shown).toHaveLength(1);
  });

  it('nach mehr als 12 h Verspätung still verworfen', async () => {
    const { api, win, scheduler } = openTab({ initial: withReminder(10 * MIN), timers: frozenTimers });
    expect(scheduler.plannedCount).toBe(1);
    vi.setSystemTime(START + 10 * MIN + 12 * HOUR + 1);
    win.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.shown).toHaveLength(0);
    expect(scheduler.plannedCount).toBe(0);
  });

  it('genau 12 h zu spät wird noch gezeigt', async () => {
    const { api, win } = openTab({ initial: withReminder(10 * MIN), timers: frozenTimers });
    vi.setSystemTime(START + 10 * MIN + 12 * HOUR);
    win.dispatchEvent(new Event('pageshow'));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.shown).toHaveLength(1);
  });

  it('nach dem Ruhezustand erledigt: wird nicht mehr gezeigt (Prüfung aus aktuellen Daten)', async () => {
    const { api, repo, win } = openTab({ initial: withReminder(10 * MIN), timers: frozenTimers });
    vi.setSystemTime(START + HOUR);
    // Abgleich bringt „erledigt“ vom Handy, bevor der Tab etwas prüft.
    const t = repo.getSnapshot().tasks[0]!;
    await repo.write([{ ...t, completedAt: iso(START + 20 * MIN) }]);
    win.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.shown).toHaveLength(0);
  });
});

describe('Mehrere Tabs', () => {
  it('zwei Tabs, gemeinsamer Speicher: nur eine Benachrichtigung', async () => {
    const storage = memoryStorage();
    const initial = withReminder(MIN);
    const a = openTab({ initial, storage });
    const b = openTab({ initial, storage });
    await vi.advanceTimersByTimeAsync(MIN);
    expect(a.api.shown.length + b.api.shown.length).toBe(1);
  });

  it('Merkliste räumt alte Einträge auf', async () => {
    const storage = memoryStorage();
    const old = occurrenceId('alt', START - 2 * 24 * HOUR);
    storage.setItem('todo-planer.notify.shown', JSON.stringify({ [old]: START - 2 * 24 * HOUR }));
    openTab({ initial: withReminder(MIN), storage });
    await vi.advanceTimersByTimeAsync(MIN);
    const stored = JSON.parse(storage.getItem('todo-planer.notify.shown') ?? '{}') as Record<string, number>;
    expect(Object.keys(stored)).toEqual([occurrenceId('r', START + MIN)]);
  });

  it('unlesbare Merkliste stört nicht', async () => {
    const storage = memoryStorage();
    storage.setItem('todo-planer.notify.shown', '{kaputt');
    const { api } = openTab({ initial: withReminder(MIN), storage });
    await vi.advanceTimersByTimeAsync(MIN);
    expect(api.shown).toHaveLength(1);
  });

  it('Speicher wirft: dieser Tab zeigt trotzdem genau einmal', async () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error('gesperrt');
      },
      setItem: () => {
        throw new Error('gesperrt');
      },
    };
    const { api, win } = openTab({ initial: withReminder(MIN), storage: broken });
    await vi.advanceTimersByTimeAsync(MIN);
    win.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(MIN);
    expect(api.shown).toHaveLength(1);
  });
});

describe('Schließen bei Erledigt oder Gelöscht', () => {
  it('erledigt → Benachrichtigung zu', async () => {
    const { api, repo } = openTab({ initial: withReminder(MIN) });
    await vi.advanceTimersByTimeAsync(MIN);
    expect(api.visible).toHaveLength(1);
    const t = repo.getSnapshot().tasks[0]!;
    await repo.write([{ ...t, completedAt: iso(Date.now()) }]);
    expect(api.visible).toHaveLength(0);
  });

  it('gelöscht → Benachrichtigung zu', async () => {
    const { api, repo } = openTab({ initial: withReminder(MIN) });
    await vi.advanceTimersByTimeAsync(MIN);
    const t = repo.getSnapshot().tasks[0]!;
    await repo.write([{ ...t, deleted: true }]);
    expect(api.visible).toHaveLength(0);
  });

  it('Wiederholung erledigt (neuer completion-Eintrag) → zu; andere Änderungen lassen sie offen', async () => {
    const { api, repo } = openTab({
      initial: withReminder(MIN, {
        deadlineDate: '2026-11-23',
        recurrence: { freq: 'daily', interval: 1, weekdays: [], monthDay: null, basis: 'deadline' },
      }),
    });
    await vi.advanceTimersByTimeAsync(MIN);
    const t = repo.getSnapshot().tasks[0]!;
    await repo.write([{ ...t, title: 'Steuer abgeben (neu)' }]);
    expect(api.visible).toHaveLength(1);
    await repo.write([{ ...t, deadlineDate: '2026-11-24' }, completion('c', 't', iso(Date.now()))]);
    expect(api.visible).toHaveLength(0);
  });
});

describe('Erlaubnis und Klick', () => {
  it('ohne Erlaubnis nichts; nach dem Erlauben erscheinen spätere Erinnerungen', async () => {
    const api = new FakeNotificationApi('default');
    openTab({
      api,
      initial: [task('t'), reminder('r1', 't', { at: iso(START + MIN) }), reminder('r2', 't', { at: iso(START + 5 * MIN) })],
    });
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect(api.shown).toHaveLength(0);
    api.state = 'granted';
    await vi.advanceTimersByTimeAsync(3 * MIN);
    expect(api.shown.map((n) => n.options.tag)).toEqual(['r2']);
  });

  it('blockiert: nichts', async () => {
    const api = new FakeNotificationApi('denied');
    openTab({ api, initial: withReminder(MIN) });
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect(api.shown).toHaveLength(0);
  });

  it('Klick: Fenster nach vorn, Benachrichtigung zu, Aufgabe öffnen', async () => {
    const { api, opened, focused } = openTab({ initial: withReminder(MIN) });
    await vi.advanceTimersByTimeAsync(MIN);
    api.shown[0]!.click();
    expect(focused.count).toBe(1);
    expect(opened).toEqual(['t']);
    expect(api.visible).toHaveLength(0);
  });

  it('Browser lehnt das Zeigen ab (z. B. Chrome auf Android): kein Absturz, Planung läuft weiter', async () => {
    const api = new FakeNotificationApi('granted');
    api.throwOnShow = true;
    const { scheduler } = openTab({ api, initial: [task('t'), reminder('r1', 't', { at: iso(START + MIN) }), reminder('r2', 't', { at: iso(START + 2 * MIN) })] });
    await vi.advanceTimersByTimeAsync(MIN);
    expect(scheduler.plannedCount).toBe(1);
    api.throwOnShow = false;
    await vi.advanceTimersByTimeAsync(MIN);
    expect(api.shown.map((n) => n.options.tag)).toEqual(['r2']);
  });

  it('nach stop() nichts mehr', async () => {
    const { api, scheduler } = openTab({ initial: withReminder(MIN) });
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(2 * MIN);
    expect(api.shown).toHaveLength(0);
  });
});
