/**
 * Befehlspalette: Dialog mit Suchfeld (Combobox) und Ergebnisliste (Listbox, `aria-activedescendant`).
 * Der Fokus bleibt im Suchfeld; die Auswahl wandert mit den Pfeiltasten.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useFilters } from '../../features/filters/FilterPages';
import { useTaskIndex } from '../../features/tasks/taskIndex';
import { filterPath, labelPath, projectPath } from '../router';
import { Modal } from '../ui/Modal';
import { input } from '../ui/styles';
import { useT } from '../i18n';
import { filterPalette, paletteItems, type PaletteAction } from './commands';

export function CommandPalette({ onClose, onRun }: { onClose: () => void; onRun: (action: PaletteAction) => void }) {
  const index = useTaskIndex();
  const filters = useFilters();
  const t = useT();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (id: string) => `${baseId}-${id}`;

  const all = useMemo(
    () =>
      paletteItems(
        {
          projects: index.activeProjects.map((p) => ({ id: p.id, name: p.name })),
          labels: index.activeLabels.map((l) => ({ id: l.id, name: l.name })),
          filters: filters.map((f) => ({ id: f.id, name: f.name })),
        },
        query.trim() !== '',
        { project: projectPath, label: labelPath, filter: filterPath },
        t,
      ),
    [index, filters, query, t],
  );
  const results = useMemo(() => filterPalette(all, query), [all, query]);
  const current = results[Math.min(active, results.length - 1)];

  useEffect(() => {
    const el = current ? document.getElementById(optionId(current.id)) : null;
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (Math.min(i, results.length - 1) + step + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (current) onRun(current.action);
    }
  };

  return (
    <Modal title={t.shortcuts.paletteTitle} onClose={onClose} initialFocus={inputRef}>
      <label htmlFor={`${baseId}-input`} className="sr-only">
        {t.shortcuts.paletteSearch}
      </label>
      <input
        ref={inputRef}
        id={`${baseId}-input`}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={results.length > 0}
        aria-controls={results.length > 0 ? listId : undefined}
        aria-activedescendant={current ? optionId(current.id) : undefined}
        autoComplete="off"
        spellCheck={false}
        className={input}
        placeholder={t.shortcuts.palettePlaceholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      <p role="status" className={results.length === 0 ? 'py-6 text-center text-sm text-muted' : 'sr-only'}>
        {results.length === 0 ? t.shortcuts.nothingFound : t.completed.entries(results.length)}
      </p>
      {results.length > 0 ? (
        <ul ref={listRef} id={listId} role="listbox" aria-label={t.shortcuts.results} className="mt-2 max-h-[50dvh] overflow-y-auto">
          {results.map((item) => {
            const selected = item === current;
            return (
              <li
                key={item.id}
                id={optionId(item.id)}
                role="option"
                aria-selected={selected}
                className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm ${selected ? 'bg-bg text-accent ring-1 ring-accent' : 'text-text'}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setActive(results.indexOf(item))}
                onClick={() => onRun(item.action)}
              >
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <span className="text-xs text-muted">{t.shortcuts.kinds[item.kind]}</span>
                {item.shortcut ? (
                  <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-xs text-muted">{item.shortcut}</kbd>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Modal>
  );
}
