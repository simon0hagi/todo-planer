/**
 * Bereitstellung der Browser-Anbindung für die Oberfläche. Ohne `NotifyProvider` gilt die echte
 * Browser-Fassung; Tests setzen eine nachgebildete ein.
 */
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import {
  browserExclusive,
  browserNotificationApi,
  browserStorage,
  createAskedFlag,
  createLedger,
  createPermissionStore,
  watchPermission,
  type AskedFlag,
  type Exclusive,
  type NotificationApi,
  type NotifyPermission,
  type PermissionStore,
  type ShownLedger,
} from './browser';

export interface NotifyEnvironment {
  api: NotificationApi;
  permission: PermissionStore;
  asked: AskedFlag;
  ledger: ShownLedger;
  exclusive: Exclusive;
  /** Zustand nachführen, wenn er sich außerhalb der Seite ändert; Rückgabe: abmelden. */
  watch?: ((store: PermissionStore) => () => void) | undefined;
}

let browserEnv: NotifyEnvironment | null = null;

/** Eine Browser-Fassung je Seite (gemeinsamer Zustand für Einstellungen, Editor und Auslösen). */
export function browserNotifyEnvironment(): NotifyEnvironment {
  if (browserEnv === null) {
    const api = browserNotificationApi();
    const storage = browserStorage();
    browserEnv = {
      api,
      permission: createPermissionStore(api),
      asked: createAskedFlag(storage),
      ledger: createLedger(storage),
      exclusive: browserExclusive(),
      watch: watchPermission,
    };
  }
  return browserEnv;
}

const NotifyContext = createContext<NotifyEnvironment | null>(null);

export function NotifyProvider({ value, children }: { value: NotifyEnvironment | null; children: ReactNode }) {
  return <NotifyContext.Provider value={value}>{children}</NotifyContext.Provider>;
}

export function useNotifyEnvironment(): NotifyEnvironment {
  return useContext(NotifyContext) ?? browserNotifyEnvironment();
}

export function useNotifyPermission(): NotifyPermission {
  const { permission } = useNotifyEnvironment();
  return useSyncExternalStore(permission.subscribe, permission.get, permission.get);
}

export interface NotifyActions {
  /**
   * Beim Anlegen einer Erinnerung: höchstens einmal je Gerät selbst nachfragen. Muss synchron aus
   * dem Klick heraus laufen, sonst lehnt Firefox die Abfrage ab.
   */
  askOnce(): void;
  /** „Erlauben“: fragt, solange der Browser das zulässt; liefert den Zustand danach. */
  allow(): Promise<NotifyPermission>;
}

export function useNotifyActions(): NotifyActions {
  const env = useNotifyEnvironment();
  return useMemo(() => {
    const request = () =>
      env.api.request().then(
        (r) => {
          env.permission.refresh();
          return r;
        },
        () => {
          env.permission.refresh();
          return env.permission.get();
        },
      );
    return {
      askOnce() {
        env.permission.refresh();
        if (env.permission.get() !== 'default' || env.asked.get()) return;
        env.asked.set();
        void request();
      },
      allow() {
        env.asked.set();
        return request();
      },
    };
  }, [env]);
}
