/** Abschnitt „Vorlagen“ in der Projekt-Verwaltung: Liste, Umbenennen, Löschen (O15). */
import { useState } from 'react';
import type { Template } from '../../core';
import { Icon } from '../../app/ui/Icon';
import { Menu } from '../../app/ui/Menu';
import { useT } from '../../app/i18n';
import { SectionHeading } from '../shared/PageHeader';
import { NameColorDialog } from '../projects/dialogs';
import { describeTemplate, TEMPLATE_NAME_MAX } from './templates';
import { useTemplateActions } from './useTemplateActions';

export function TemplateList({ templates, onCreateFrom }: { templates: readonly Template[]; onCreateFrom: (template: Template) => void }) {
  const actions = useTemplateActions();
  const t = useT();
  const [renaming, setRenaming] = useState<Template | null>(null);

  return (
    <section aria-labelledby="templates-heading">
      <SectionHeading id="templates-heading">{t.nav.templates}</SectionHeading>
      {templates.length === 0 ? (
        <p className="py-3 text-sm text-muted">{t.templates.listEmpty}</p>
      ) : (
        <ul aria-label={t.nav.templates}>
          {templates.map((tpl) => (
            <li key={tpl.id} className="flex min-h-12 items-center gap-3 border-b border-line px-1">
              <span className="inline-flex text-muted">
                <Icon name="folder" size={18} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="break-words">{tpl.name}</span>
                <span className="text-sm text-muted">{describeTemplate(tpl.content, t)}</span>
              </span>
              <Menu
                label={t.templates.actionsFor(tpl.name)}
                items={[
                  { label: t.templates.createProjectFrom, icon: 'plus', onSelect: () => onCreateFrom(tpl) },
                  { label: t.common.rename, onSelect: () => setRenaming(tpl) },
                  { label: t.common.delete, icon: 'trash', danger: true, onSelect: () => void actions.remove(tpl.id) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {renaming ? (
        <NameColorDialog
          title={t.templates.renameTitle}
          submitLabel={t.common.save}
          initialName={renaming.name}
          maxLength={TEMPLATE_NAME_MAX}
          onSubmit={(name) => void actions.rename(renaming, name)}
          onClose={() => setRenaming(null)}
        />
      ) : null}
    </section>
  );
}
