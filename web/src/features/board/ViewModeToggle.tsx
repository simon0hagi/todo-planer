/** Umschalter Liste/Board im Projektkopf; gespeichert in `project.viewMode` (wird synchronisiert). */
import type { Project } from '../../core';
import { Icon, type IconName } from '../../app/ui/Icon';

const MODES: readonly { value: Project['viewMode']; label: string; icon: IconName }[] = [
  { value: 'list', label: 'Liste', icon: 'more' },
  { value: 'board', label: 'Board', icon: 'board' },
];

export function ViewModeToggle({ value, onChange }: { value: Project['viewMode']; onChange: (v: Project['viewMode']) => void }) {
  return (
    <div role="group" aria-label="Ansicht" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
      {MODES.map((m) => {
        const active = value === m.value;
        return (
          <button
            key={m.value}
            type="button"
            aria-pressed={active}
            className={`inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-sm ${active ? 'bg-accent text-on-accent' : 'text-text hover:bg-bg'}`}
            onClick={() => {
              if (!active) onChange(m.value);
            }}
          >
            <Icon name={m.icon} size={16} />
            {m.label}
          </button>
        );
      })}
    </div>
  );
}
