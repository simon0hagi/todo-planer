/** Verwaltung: Projekte (mit archivierten), Vorlagen und Labels. */
import { useMemo, useState } from 'react';
import type { Id, Label, Project } from '../../core';
import { useT } from '../../app/i18n';
import { Link, labelPath, navigate, projectPath } from '../../app/router';
import { FolderIcon, Icon } from '../../app/ui/Icon';
import { Menu } from '../../app/ui/Menu';
import { btnPrimary, btnSecondary } from '../../app/ui/styles';
import { PageHeader, SectionHeading } from '../shared/PageHeader';
import { colorVar, useTaskIndex } from '../tasks/taskIndex';
import { NameColorDialog } from './dialogs';
import { projectTaskCount, useDeleteProject } from './ProjectPage';
import { useCatalogActions } from './useCatalogActions';
import { NewFromTemplateDialog } from '../templates/TemplateDialogs';
import { TemplateList } from '../templates/TemplateList';
import { sortedTemplates } from '../templates/templates';

type Editing<T> = { mode: 'new' } | { mode: 'edit'; item: T } | null;

export function ProjectsPage() {
  const index = useTaskIndex();
  const catalog = useCatalogActions();
  const deleter = useDeleteProject();
  const t = useT();
  const [editing, setEditing] = useState<Editing<Project>>(null);
  /** Dialog „Aus Vorlage anlegen“, ggf. mit vorgewählter Vorlage. */
  const [fromTemplate, setFromTemplate] = useState<{ templateId?: Id } | null>(null);
  const templates = useMemo(() => sortedTemplates(index.snapshot.templates), [index.snapshot.templates]);
  const all = [...index.projects.values()].sort((a, b) => a.sortOrder - b.sortOrder);
  const active = all.filter((p) => !p.archived);
  const archived = all.filter((p) => p.archived);

  const row = (p: Project) => (
    <li key={p.id} className="flex items-center gap-2 border-b border-line">
      <Link to={projectPath(p.id)} className="flex min-h-12 flex-1 items-center gap-3 rounded-lg px-1">
        <FolderIcon color={colorVar(p.color)} />
        <span className="flex-1 break-words">{p.name}</span>
        <span className="text-sm text-muted">
          {projectTaskCount(index, p.id)}
          <span className="sr-only">{t.common.tasksSuffix(projectTaskCount(index, p.id))}</span>
        </span>
      </Link>
      <Menu
        label={t.projects.projectActions(p.name)}
        items={[
          { label: t.common.edit, onSelect: () => setEditing({ mode: 'edit', item: p }) },
          p.archived
            ? { label: t.projects.restore, icon: 'archive', onSelect: () => void catalog.updateProject(p, { archived: false }) }
            : { label: t.projects.archive, icon: 'archive', onSelect: () => void catalog.updateProject(p, { archived: true }) },
          { label: t.common.delete, icon: 'trash', danger: true, onSelect: () => deleter.run(p) },
        ]}
      />
    </li>
  );

  return (
    <>
      <PageHeader title={t.nav.projects}>
        {templates.length > 0 ? (
          <button type="button" className={btnSecondary} onClick={() => setFromTemplate({})}>
            <Icon name="folder" size={18} />
            {t.projects.fromTemplateButton}
          </button>
        ) : null}
        <button type="button" className={btnPrimary} onClick={() => setEditing({ mode: 'new' })}>
          <Icon name="plus" size={18} />
          {t.nav.newProject}
        </button>
      </PageHeader>
      {active.length === 0 ? <p className="py-6 text-center text-muted">{t.nav.noProjectsYet}</p> : <ul aria-label={t.nav.projects}>{active.map(row)}</ul>}
      {archived.length > 0 ? (
        <section aria-labelledby="archived-projects">
          <SectionHeading id="archived-projects">{t.projects.archived}</SectionHeading>
          <ul aria-label={t.projects.archivedProjects}>{archived.map(row)}</ul>
        </section>
      ) : null}
      <TemplateList templates={templates} onCreateFrom={(tpl) => setFromTemplate({ templateId: tpl.id })} />
      {editing ? (
        <NameColorDialog
          title={editing.mode === 'new' ? t.nav.newProject : t.projects.editProject}
          submitLabel={editing.mode === 'new' ? t.common.create : t.common.save}
          initialName={editing.mode === 'edit' ? editing.item.name : ''}
          initialColor={editing.mode === 'edit' ? editing.item.color : 'teal'}
          maxLength={120}
          extraAction={
            editing.mode === 'new' && templates.length > 0 ? { label: t.templates.fromTemplate, onSelect: () => setFromTemplate({}) } : undefined
          }
          onSubmit={(name, color) => {
            if (editing.mode === 'edit') void catalog.updateProject(editing.item, { name, color });
            else
              void catalog.createProject(name, color).then((id) => {
                if (id) navigate(projectPath(id));
              });
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {fromTemplate ? (
        <NewFromTemplateDialog
          templates={templates}
          initialTemplateId={fromTemplate.templateId}
          onCreated={(id) => navigate(projectPath(id))}
          onClose={() => setFromTemplate(null)}
        />
      ) : null}
      {deleter.dialog}
    </>
  );
}

export function LabelsPage() {
  const index = useTaskIndex();
  const catalog = useCatalogActions();
  const [editing, setEditing] = useState<Editing<Label>>(null);
  const t = useT();
  const countFor = (id: string) => {
    let n = 0;
    for (const task of index.tasks.values()) if (task.completedAt === null && task.labelIds.includes(id)) n++;
    return n;
  };

  return (
    <>
      <PageHeader title={t.nav.labels}>
        <button type="button" className={btnPrimary} onClick={() => setEditing({ mode: 'new' })}>
          <Icon name="plus" size={18} />
          {t.nav.newLabel}
        </button>
      </PageHeader>
      {index.activeLabels.length === 0 ? (
        <p className="py-6 text-center text-muted">{t.projects.labelsEmpty}</p>
      ) : (
        <ul aria-label={t.nav.labels}>
          {index.activeLabels.map((l) => (
            <li key={l.id} className="flex items-center gap-2 border-b border-line">
              <Link to={labelPath(l.id)} className="flex min-h-12 flex-1 items-center gap-3 rounded-lg px-1">
                <span className="inline-flex" style={{ color: colorVar(l.color) }}>
                  <Icon name="tag" size={18} />
                </span>
                <span className="flex-1 break-words">{l.name}</span>
                <span className="text-sm text-muted">
                  {countFor(l.id)}
                  <span className="sr-only">{t.projects.openTasksSuffix(countFor(l.id))}</span>
                </span>
              </Link>
              <Menu
                label={t.projects.labelActions(l.name)}
                items={[
                  { label: t.common.edit, onSelect: () => setEditing({ mode: 'edit', item: l }) },
                  { label: t.common.delete, icon: 'trash', danger: true, onSelect: () => void catalog.deleteLabel(l.id) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <NameColorDialog
          title={editing.mode === 'new' ? t.nav.newLabel : t.projects.editLabel}
          submitLabel={editing.mode === 'new' ? t.common.create : t.common.save}
          initialName={editing.mode === 'edit' ? editing.item.name : ''}
          initialColor={editing.mode === 'edit' ? editing.item.color : 'blue'}
          maxLength={60}
          onSubmit={(name, color) => {
            if (editing.mode === 'edit') void catalog.updateLabel(editing.item, { name, color });
            else void catalog.createLabel(name, color);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
