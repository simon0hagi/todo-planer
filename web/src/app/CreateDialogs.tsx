/**
 * Dialoge „Neues Projekt“, „Aus Vorlage …“, „Neues Label“, „Neuer Filter“. Sie öffnen sich aus der
 * Seitenleiste und aus der Befehlspalette, darum liegt der Zustand in `useCommands()`.
 */
import { useMemo } from 'react';
import { FilterEditorHost } from '../features/filters/FilterPages';
import { NameColorDialog } from '../features/projects/dialogs';
import { useCatalogActions } from '../features/projects/useCatalogActions';
import { NewFromTemplateDialog } from '../features/templates/TemplateDialogs';
import { sortedTemplates } from '../features/templates/templates';
import { useTaskIndex } from '../features/tasks/taskIndex';
import { filterPath, navigate, projectPath } from './router';
import { useT } from './i18n';

export type CreateDialog = 'project' | 'template' | 'label' | 'filter';

export function CreateDialogs({ dialog, setDialog }: { dialog: CreateDialog | null; setDialog: (d: CreateDialog | null) => void }) {
  const index = useTaskIndex();
  const catalog = useCatalogActions();
  const t = useT();
  const templates = useMemo(() => sortedTemplates(index.snapshot.templates), [index.snapshot.templates]);
  return (
    <>
      {dialog === 'project' ? (
        <NameColorDialog
          title={t.nav.newProject}
          submitLabel={t.common.create}
          initialName=""
          initialColor="teal"
          maxLength={120}
          extraAction={templates.length > 0 ? { label: t.templates.fromTemplate, onSelect: () => setDialog('template') } : undefined}
          onSubmit={(name, color) =>
            void catalog.createProject(name, color).then((id) => {
              if (id) navigate(projectPath(id));
            })
          }
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'template' ? (
        <NewFromTemplateDialog templates={templates} onCreated={(id) => navigate(projectPath(id))} onClose={() => setDialog(null)} />
      ) : null}
      <FilterEditorHost
        editing={dialog === 'filter' ? { mode: 'new' } : null}
        onClose={() => setDialog(null)}
        onCreated={(id) => navigate(filterPath(id))}
      />
      {dialog === 'label' ? (
        <NameColorDialog
          title={t.nav.newLabel}
          submitLabel={t.common.create}
          initialName=""
          initialColor="blue"
          maxLength={60}
          onSubmit={(name, color) => void catalog.createLabel(name, color)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}
