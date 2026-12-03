/** Nachgebildete Browser-Schnittstellen für Tests der Benachrichtigungen (nur in Tests benutzt). */
import type { Completion, Project, Reminder, Task, TimeBlock } from '../../core';
import {
  createAskedFlag,
  createLedger,
  createPermissionStore,
  type KeyValueStorage,
  type NotificationApi,
  type NotificationHandle,
  type NotifyPermission,
  type ShowOptions,
} from './browser';
import type { NotifyEnvironment } from './context';

export class FakeNotification implements NotificationHandle {
  closed = false;
  onclick: ((event: Event) => void) | null = null;
  onclose: ((event: Event) => void) | null = null;
  constructor(
    readonly title: string,
    readonly options: ShowOptions,
  ) {}
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.onclose?.(new Event('close'));
  }
  click(): void {
    this.onclick?.(new Event('click'));
  }
}

/** `Notification` zum Mitschreiben: jede gezeigte Benachrichtigung landet in `shown`. */
export class FakeNotificationApi implements NotificationApi {
  readonly shown: FakeNotification[] = [];
  requests = 0;
  /** Ergebnis der nächsten Abfrage. */
  answer: NotifyPermission = 'granted';
  throwOnShow = false;

  constructor(public state: NotifyPermission = 'granted') {}

  permission(): NotifyPermission {
    return this.state;
  }
  request(): Promise<NotifyPermission> {
    this.requests += 1;
    if (this.state === 'default') this.state = this.answer;
    return Promise.resolve(this.state);
  }
  show(title: string, options: ShowOptions): FakeNotification {
    if (this.throwOnShow) throw new TypeError('Illegal constructor');
    // Wie der Browser: gleiche Kennung ersetzt die alte Benachrichtigung.
    for (const n of this.shown) if (!n.closed && n.options.tag === options.tag) n.closed = true;
    const n = new FakeNotification(title, options);
    this.shown.push(n);
    return n;
  }
  get visible(): FakeNotification[] {
    return this.shown.filter((n) => !n.closed);
  }
}

export function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

export function fakeNotifyEnvironment(
  api: FakeNotificationApi = new FakeNotificationApi(),
  storage: KeyValueStorage = memoryStorage(),
): NotifyEnvironment & { api: FakeNotificationApi } {
  return {
    api,
    permission: createPermissionStore(api),
    asked: createAskedFlag(storage),
    ledger: createLedger(storage),
    exclusive: async (task) => task(),
  };
}

// ---------------------------------------------------------------------------

const T0 = '2026-01-01T00:00:00.000Z';
const base = { createdAt: T0, updatedAt: T0, deleted: false };

export function task(id: string, patch: Partial<Task> = {}): Task {
  return {
    type: 'task',
    id,
    ...base,
    title: id,
    description: '',
    priority: 4,
    projectId: null,
    sectionId: null,
    parentId: null,
    labelIds: [],
    deadlineDate: null,
    deadlineTime: null,
    startDate: null,
    durationMin: null,
    recurrence: null,
    completedAt: null,
    sortOrder: 1024,
    ...patch,
  };
}

export function reminder(id: string, taskId: string, patch: Partial<Reminder> = {}): Reminder {
  return { type: 'reminder', id, ...base, taskId, kind: 'absolute', at: null, offsetMin: null, ...patch };
}

export function project(id: string, name: string): Project {
  return { type: 'project', id, ...base, name, color: 'green', sortOrder: 1024, archived: false, viewMode: 'list' };
}

export function timeBlock(id: string, taskId: string, startAt: string, endAt: string): TimeBlock {
  return { type: 'timeBlock', id, ...base, taskId, startAt, endAt, doneAt: null };
}

export function completion(id: string, taskId: string, completedAt: string): Completion {
  return { type: 'completion', id, ...base, taskId, completedAt, deadlineDate: null };
}
