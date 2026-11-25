/**
 * Zentraler Kürzel-Mechanismus: ein Tastenhörer am Fenster (Entscheidung in `rules.ts`), dazu der
 * Zustand von Befehlspalette, Kürzel-Übersicht und den „Neu …“-Dialogen, den auch die Seitenleiste
 * und die Einstellungen nutzen.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Id } from '../../core';
import { useEditorNav, type NewTaskPrefill } from '../../features/tasks/editorNav';
import { prefillFromCriteria } from '../../features/filters/criteria';
import { useTaskIndex, type TaskIndex } from '../../features/tasks/taskIndex';
import { useDuplicateAndOpen, useTaskActions } from '../../features/tasks/useTaskActions';
import { useSnapshot, useToday } from '../data/context';
import { CreateDialogs, type CreateDialog } from '../CreateDialogs';
import { navigate, useLocation, type Route } from '../router';
import { CommandPalette } from './CommandPalette';
import { GO_TARGETS, GO_TIMEOUT_MS, type PaletteAction } from './commands';
import { singleKeysEnabled } from './prefs';
import { shortcutKind } from './rules';
import { ShortcutHelp } from './ShortcutHelp';

interface Commands {
  openPalette: () => void;
  openHelp: () => void;
  openCreate: (what: 'project' | 'label' | 'filter') => void;
}

const CommandsContext = createContext<Commands | null>(null);

export function useCommands(): Commands {
  const c = useContext(CommandsContext);
  if (c === null) throw new Error('ShortcutsProvider fehlt');
  return c;
}

/** Vorbelegung einer neuen Aufgabe aus der aktuellen Ansicht (gilt für „+“, „Aufgabe hinzufügen“ und `q`/`n`). */
export function prefillFor(route: Route, today: string, index: TaskIndex): NewTaskPrefill {
  switch (route.name) {
    case 'today':
    case 'upcoming':
      return { deadlineDate: today };
    case 'project':
      return { projectId: route.id };
    case 'label':
      return { labelId: route.id };
    case 'filter': {
      const filter = index.snapshot.filters.find((f) => f.id === route.id && !f.deleted);
      return filter ? prefillFromCriteria(filter.criteria, index) : {};
    }
    default:
      return {};
  }
}

const TASK_ROW = '[data-task-id]';
const TASK_OPEN = '[data-task-open]';
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);

function taskRows(): HTMLElement[] {
  const root = document.getElementById('main') ?? document.body;
  return [...root.querySelectorAll<HTMLElement>(TASK_ROW)];
}

function focusRow(row: HTMLElement | undefined): void {
  const target = row?.querySelector<HTMLElement>(TASK_OPEN);
  if (!target) return;
  target.focus();
  if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' });
}

function dialogIsOpen(): boolean {
  return document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]') !== null;
}

/** Nach dem Erledigen verschwindet die Zeile oft; dann geht der Fokus an die Nachbarzeile statt ins Leere. */
function keepFocusAfterChange(rowId: string, neighborId: string | null): void {
  let tries = 0;
  const timer = window.setInterval(() => {
    tries += 1;
    const lost = document.activeElement === null || document.activeElement === document.body || !document.contains(document.activeElement);
    if (lost) {
      window.clearInterval(timer);
      const find = (id: string) => taskRows().find((r) => r.getAttribute('data-task-id') === id);
      focusRow(find(rowId) ?? (neighborId ? find(neighborId) : undefined));
    } else if (tries >= 20) {
      window.clearInterval(timer);
    }
  }, 30);
}

export function ShortcutsProvider({ children }: { children: ReactNode }) {
  const { route } = useLocation();
  const today = useToday();
  const index = useTaskIndex();
  const snapshot = useSnapshot();
  const editor = useEditorNav();
  const actions = useTaskActions();
  const duplicate = useDuplicateAndOpen();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [create, setCreate] = useState<CreateDialog | null>(null);

  const newTask = useCallback(() => {
    const archived = route.name === 'project' && snapshot.projects.some((p) => p.id === route.id && !p.deleted && p.archived);
    editor.openNew(archived ? {} : prefillFor(route, today, index));
  }, [route, today, index, snapshot.projects, editor]);

  const commands = useMemo<Commands>(
    () => ({ openPalette: () => setPalette(true), openHelp: () => setHelp(true), openCreate: (what) => setCreate(what) }),
    [],
  );

  const run = useCallback(
    (action: PaletteAction) => {
      setPalette(false);
      switch (action.type) {
        case 'newTask':
          newTask();
          break;
        case 'create':
          setCreate(action.what);
          break;
        case 'go':
          navigate(action.path);
          break;
        case 'help':
          setHelp(true);
          break;
      }
    },
    [newTask],
  );

  // Der Hörer wird einmal angelegt und liest den neuesten Stand über die Referenz.
  const latest = useRef({ route, newTask, actions, duplicate, index, palette });
  useEffect(() => {
    latest.current = { route, newTask, actions, duplicate, index, palette };
  });

  useEffect(() => {
    let pendingG: number | null = null;
    const clearG = () => {
      if (pendingG !== null) window.clearTimeout(pendingG);
      pendingG = null;
    };

    const moveFocus = (delta: 1 | -1) => {
      const rows = taskRows();
      if (rows.length === 0) return;
      const at = document.activeElement instanceof Element ? rows.indexOf(document.activeElement.closest<HTMLElement>(TASK_ROW) as HTMLElement) : -1;
      const next = at === -1 ? (delta === 1 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, at + delta));
      focusRow(rows[next]);
    };

    const toggleDone = () => {
      const rows = taskRows();
      const row = document.activeElement instanceof Element ? document.activeElement.closest<HTMLElement>(TASK_ROW) : null;
      if (!row || row.hasAttribute('data-task-readonly')) return;
      const id = row.getAttribute('data-task-id') as Id;
      const task = latest.current.index.tasks.get(id);
      if (!task) return;
      const at = rows.indexOf(row);
      const neighbor = rows[at + 1] ?? rows[at - 1];
      const neighborId = neighbor?.getAttribute('data-task-id') ?? null;
      const { actions: a } = latest.current;
      void (task.completedAt === null ? a.complete(task) : a.reopen(task)).then((ok) => {
        if (ok) keepFocusAfterChange(id, neighborId);
      });
    };

    /** `c` (W9): fokussierte Aufgabe kopieren und den Editor der Kopie öffnen. */
    const duplicateFocused = () => {
      const row = document.activeElement instanceof Element ? document.activeElement.closest<HTMLElement>(TASK_ROW) : null;
      if (!row || row.hasAttribute('data-task-readonly')) return;
      const id = row.getAttribute('data-task-id') as Id;
      if (!latest.current.index.tasks.has(id)) return;
      void latest.current.duplicate(id);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const kind = shortcutKind(e, {
        singleKeysEnabled: singleKeysEnabled(),
        dialogOpen: dialogIsOpen(),
        paletteOpen: latest.current.palette,
      });
      if (kind === null) {
        if (!MODIFIER_KEYS.has(e.key)) clearG();
        return;
      }
      if (kind === 'palette') {
        // Verhindert z. B. die Suchleiste von Firefox.
        e.preventDefault();
        clearG();
        setPalette((open) => !open);
        return;
      }
      if (MODIFIER_KEYS.has(e.key)) return;

      if (pendingG !== null) {
        clearG();
        const target = GO_TARGETS[e.key];
        if (target) {
          e.preventDefault();
          navigate(target.path);
          return;
        }
      }

      const { route: r, newTask: openNewTask } = latest.current;
      switch (e.key) {
        case 'g':
          e.preventDefault();
          pendingG = window.setTimeout(clearG, GO_TIMEOUT_MS);
          break;
        case 'q':
        case 'n':
          e.preventDefault();
          openNewTask();
          break;
        case '/': {
          e.preventDefault();
          const field = r.name === 'search' ? document.querySelector<HTMLInputElement>('#main input[type="search"]') : null;
          if (field) field.focus();
          else navigate('/search'); // Das Suchfeld der Seite fokussiert sich beim Öffnen selbst.
          break;
        }
        case '?':
          e.preventDefault();
          setHelp(true);
          break;
        case 'j':
          e.preventDefault();
          moveFocus(1);
          break;
        case 'k':
          e.preventDefault();
          moveFocus(-1);
          break;
        case 'e':
          e.preventDefault();
          toggleDone();
          break;
        case 'c':
          e.preventDefault();
          duplicateFocused();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearG();
    };
  }, []);

  return (
    <CommandsContext.Provider value={commands}>
      {children}
      {palette ? <CommandPalette onClose={() => setPalette(false)} onRun={run} /> : null}
      {help ? <ShortcutHelp onClose={() => setHelp(false)} /> : null}
      <CreateDialogs dialog={create} setDialog={setCreate} />
    </CommandsContext.Provider>
  );
}
