import { useEffect, useId, type ReactNode } from 'react';
import { Icon } from '../../app/ui/Icon';
import { btnPrimary } from '../../app/ui/styles';
import { SORT_LABELS, type SortMode } from '../tasks/ordering';

export function PageHeader({ title, docTitle, children }: { title: ReactNode; docTitle?: string; children?: ReactNode }) {
  const windowTitle = docTitle ?? (typeof title === 'string' ? title : null);
  useEffect(() => {
    if (windowTitle !== null) document.title = `${windowTitle} – ToDo-Planer`;
  }, [windowTitle]);
  return (
    <header className="mb-4 flex flex-wrap items-center gap-2">
      <h1 className="mr-auto min-w-0 break-words text-xl font-semibold">{title}</h1>
      {children}
    </header>
  );
}

/** „Aufgabe hinzufügen“ für breite Fenster (schmal übernimmt die schwebende „+“-Schaltfläche). */
export function AddTaskButton({ onClick, label = 'Aufgabe hinzufügen' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className={`${btnPrimary.replace('inline-flex', '')} hidden wide:inline-flex`} onClick={onClick}>
      <Icon name="plus" size={18} />
      {label}
    </button>
  );
}

export function SortSelect({ value, onChange }: { value: SortMode; onChange: (v: SortMode) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-muted">
        Sortierung
      </label>
      <select
        id={id}
        className="min-h-10 rounded-lg border border-field bg-surface px-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value as SortMode)}
      >
        {(Object.keys(SORT_LABELS) as SortMode[]).map((m) => (
          <option key={m} value={m}>
            {SORT_LABELS[m]}
          </option>
        ))}
      </select>
    </div>
  );
}

export function SectionHeading({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mb-1 mt-6 border-b border-line pb-1 text-sm font-semibold text-muted first:mt-0">
      {children}
    </h2>
  );
}
