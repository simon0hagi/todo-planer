/**
 * Leiste „… · Rückgängig“ (S7) und Fehlermeldungen beim Speichern.
 * `useWriter().write(changes, message)` speichert und bietet 5 s lang Rückgängig an.
 * Rückgängig schreibt die Fassungen vor der Aktion zurück; dabei neu entstandene Datensätze
 * (z. B. ein `completion`-Eintrag) werden als gelöscht markiert (LOGIC.md Abschnitt 2).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { AppRecord, DataSnapshot } from '../core';
import { useRepository } from './data/context';
import { currentTexts, useT } from './i18n';

export const UNDO_MS = 5000;

interface Notice {
  key: number;
  message: string;
  restore: AppRecord[] | null;
  error?: boolean;
}

interface Writer {
  /** Speichert; mit `undoMessage` zusätzlich Leiste mit Rückgängig. Liefert `false` bei Fehler. */
  write(changes: AppRecord[], undoMessage?: string): Promise<boolean>;
  notify(message: string): void;
}

const WriterContext = createContext<Writer | null>(null);

/**
 * Platz für die Leiste im Seitenfluss. Eine Seite, deren untere Zeilen die schwebende Leiste
 * verdecken würde (Planer mit Einplan-Liste), setzt `<NoticeSlot />`; solange er da ist, steht die
 * Leiste dort und nimmt Platz ein, statt etwas zu verdecken (UI-LEITFADEN, Vorgaben für AP22).
 */
const NoticeSlotContext = createContext<(el: HTMLElement | null) => void>(() => {});

export function NoticeSlot() {
  const register = useContext(NoticeSlotContext);
  return <div ref={register} data-notice-slot="" className="shrink-0" />;
}

function findPrevious(snapshot: DataSnapshot, record: AppRecord): AppRecord | undefined {
  if (record.type === 'settings') return snapshot.settings ?? undefined;
  const lists: Record<string, readonly AppRecord[]> = {
    project: snapshot.projects,
    section: snapshot.sections,
    task: snapshot.tasks,
    label: snapshot.labels,
    reminder: snapshot.reminders,
    timeBlock: snapshot.timeBlocks,
    completion: snapshot.completions,
    filter: snapshot.filters,
    template: snapshot.templates,
  };
  return lists[record.type]?.find((r) => r.id === record.id);
}

/** Fassungen, die eine Änderung rückgängig machen. */
export function inverseOf(snapshot: DataSnapshot, changes: readonly AppRecord[]): AppRecord[] {
  return changes.map((c) => findPrevious(snapshot, c) ?? ({ ...c, deleted: true } as AppRecord));
}

export function WriterProvider({ children }: { children: ReactNode }) {
  const repo = useRepository();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const counter = useRef(0);

  const show = useCallback((n: Omit<Notice, 'key'>) => {
    counter.current += 1;
    setNotice({ ...n, key: counter.current });
  }, []);

  const writer = useMemo<Writer>(
    () => ({
      write: async (changes, undoMessage) => {
        if (changes.length === 0) return true;
        const restore = undoMessage ? inverseOf(repo.getSnapshot(), changes) : null;
        try {
          await repo.write(changes);
        } catch {
          show({ message: currentTexts().common.saveFailed, restore: null, error: true });
          return false;
        }
        if (undoMessage && restore) show({ message: undoMessage, restore });
        return true;
      },
      notify: (message) => show({ message, restore: null }),
    }),
    [repo, show],
  );

  const dismiss = useCallback(() => setNotice(null), []);

  const undo = async (n: Notice) => {
    setNotice(null);
    if (!n.restore) return;
    try {
      await repo.write(n.restore);
    } catch {
      show({ message: currentTexts().common.undoFailed, restore: null, error: true });
    }
  };

  const bar = notice ? <NoticeBar key={notice.key} notice={notice} onUndo={undo} onDone={dismiss} /> : null;

  return (
    <WriterContext.Provider value={writer}>
      <NoticeSlotContext.Provider value={setSlot}>{children}</NoticeSlotContext.Provider>
      {slot ? (
        createPortal(
          <div role="status" aria-live="polite">
            {bar ? <div className="flex justify-center border-t border-line bg-bg px-2 py-2">{bar}</div> : null}
          </div>,
          slot,
        )
      ) : (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 wide:bottom-6">
          <div role="status" aria-live="polite" className="contents">
            {bar}
          </div>
        </div>
      )}
    </WriterContext.Provider>
  );
}

function NoticeBar({
  notice,
  onUndo,
  onDone,
}: {
  notice: Notice;
  onUndo: (n: Notice) => void;
  onDone: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const t = useT();
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(onDone, notice.error ? UNDO_MS * 2 : UNDO_MS);
    return () => clearTimeout(timer);
  }, [paused, notice, onDone]);

  return (
    <div
      className={`pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-lg border px-4 py-2 shadow-lg bg-surface-raised ${notice.error ? 'border-danger text-danger' : 'border-line text-text'}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="flex-1 text-sm">{notice.message}</span>
      {notice.restore ? (
        <button type="button" className="min-h-10 rounded-lg px-3 text-sm font-semibold text-accent hover:bg-bg" onClick={() => onUndo(notice)}>
          {t.common.undo}
        </button>
      ) : null}
    </div>
  );
}

export function useWriter(): Writer {
  const w = useContext(WriterContext);
  if (w === null) throw new Error('WriterProvider fehlt');
  return w;
}
