/** Abschnitt „Vorlagen“ in der Projekt-Verwaltung: Liste, Umbenennen, Löschen (O15). */
import { useState } from 'react';
import type { Template } from '../../core';
import { Icon } from '../../app/ui/Icon';
import { Menu } from '../../app/ui/Menu';
import { SectionHeading } from '../shared/PageHeader';
import { NameColorDialog } from '../projects/dialogs';
import { describeTemplate, TEMPLATE_NAME_MAX } from './templates';
import { useTemplateActions } from './useTemplateActions';

export function TemplateList({ templates, onCreateFrom }: { templates: readonly Template[]; onCreateFrom: (template: Template) => void }) {
  const actions = useTemplateActions();
  const [renaming, setRenaming] = useState<Template | null>(null);

  return (
    <section aria-labelledby="templates-heading">
      <SectionHeading id="templates-heading">Vorlagen</SectionHeading>
      {templates.length === 0 ? (
        <p className="py-3 text-sm text-muted">Noch keine Vorlagen. Im Menü eines Projekts findest du „Als Vorlage speichern“.</p>
      ) : (
        <ul aria-label="Vorlagen">
          {templates.map((t) => (
            <li key={t.id} className="flex min-h-12 items-center gap-3 border-b border-line px-1">
              <span className="inline-flex text-muted">
                <Icon name="folder" size={18} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="break-words">{t.name}</span>
                <span className="text-sm text-muted">{describeTemplate(t.content)}</span>
              </span>
              <Menu
                label={`Aktionen für Vorlage ${t.name}`}
                items={[
                  { label: 'Projekt daraus anlegen', icon: 'plus', onSelect: () => onCreateFrom(t) },
                  { label: 'Umbenennen', onSelect: () => setRenaming(t) },
                  { label: 'Löschen', icon: 'trash', danger: true, onSelect: () => void actions.remove(t.id) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {renaming ? (
        <NameColorDialog
          title="Vorlage umbenennen"
          submitLabel="Speichern"
          initialName={renaming.name}
          maxLength={TEMPLATE_NAME_MAX}
          onSubmit={(name) => void actions.rename(renaming, name)}
          onClose={() => setRenaming(null)}
        />
      ) : null}
    </section>
  );
}
