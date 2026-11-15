/** Verwaltung: Projekte (mit archivierten) und Labels. */
import { useState } from 'react';
import type { Label, Project } from '../../core';
import { Link, labelPath, navigate, projectPath } from '../../app/router';
import { Icon } from '../../app/ui/Icon';
import { Menu } from '../../app/ui/Menu';
import { btnPrimary } from '../../app/ui/styles';
import { PageHeader, SectionHeading } from '../shared/PageHeader';
import { colorVar, useTaskIndex } from '../tasks/taskIndex';
import { NameColorDialog } from './dialogs';
import { projectTaskCount, useDeleteProject } from './ProjectPage';
import { useCatalogActions } from './useCatalogActions';

type Editing<T> = { mode: 'new' } | { mode: 'edit'; item: T } | null;

export function ProjectsPage() {
  const index = useTaskIndex();
  const catalog = useCatalogActions();
  const deleter = useDeleteProject();
  const [editing, setEditing] = useState<Editing<Project>>(null);
  const all = [...index.projects.values()].sort((a, b) => a.sortOrder - b.sortOrder);
  const active = all.filter((p) => !p.archived);
  const archived = all.filter((p) => p.archived);

  const row = (p: Project) => (
    <li key={p.id} className="flex items-center gap-2 border-b border-line">
      <Link to={projectPath(p.id)} className="flex min-h-12 flex-1 items-center gap-3 rounded-lg px-1">
        <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: colorVar(p.color) }} aria-hidden="true" />
        <span className="flex-1 break-words">{p.name}</span>
        <span className="text-sm text-muted">
          {projectTaskCount(index, p.id)}
          <span className="sr-only"> Aufgaben</span>
        </span>
      </Link>
      <Menu
        label={`Aktionen für Projekt ${p.name}`}
        items={[
          { label: 'Bearbeiten', onSelect: () => setEditing({ mode: 'edit', item: p }) },
          p.archived
            ? { label: 'Wiederherstellen', icon: 'archive', onSelect: () => void catalog.updateProject(p, { archived: false }) }
            : { label: 'Archivieren', icon: 'archive', onSelect: () => void catalog.updateProject(p, { archived: true }) },
          { label: 'Löschen', icon: 'trash', danger: true, onSelect: () => deleter.run(p) },
        ]}
      />
    </li>
  );

  return (
    <>
      <PageHeader title="Projekte">
        <button type="button" className={btnPrimary} onClick={() => setEditing({ mode: 'new' })}>
          <Icon name="plus" size={18} />
          Neues Projekt
        </button>
      </PageHeader>
      {active.length === 0 ? <p className="py-6 text-center text-muted">Noch keine Projekte.</p> : <ul aria-label="Projekte">{active.map(row)}</ul>}
      {archived.length > 0 ? (
        <section aria-labelledby="archived-projects">
          <SectionHeading id="archived-projects">Archiviert</SectionHeading>
          <ul aria-label="Archivierte Projekte">{archived.map(row)}</ul>
        </section>
      ) : null}
      {editing ? (
        <NameColorDialog
          title={editing.mode === 'new' ? 'Neues Projekt' : 'Projekt bearbeiten'}
          submitLabel={editing.mode === 'new' ? 'Anlegen' : 'Speichern'}
          initialName={editing.mode === 'edit' ? editing.item.name : ''}
          initialColor={editing.mode === 'edit' ? editing.item.color : 'teal'}
          maxLength={120}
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
      {deleter.dialog}
    </>
  );
}

export function LabelsPage() {
  const index = useTaskIndex();
  const catalog = useCatalogActions();
  const [editing, setEditing] = useState<Editing<Label>>(null);
  const countFor = (id: string) => {
    let n = 0;
    for (const t of index.tasks.values()) if (t.completedAt === null && t.labelIds.includes(id)) n++;
    return n;
  };

  return (
    <>
      <PageHeader title="Labels">
        <button type="button" className={btnPrimary} onClick={() => setEditing({ mode: 'new' })}>
          <Icon name="plus" size={18} />
          Neues Label
        </button>
      </PageHeader>
      {index.activeLabels.length === 0 ? (
        <p className="py-6 text-center text-muted">Noch keine Labels. Mit Labels ordnest du Aufgaben quer über Projekte.</p>
      ) : (
        <ul aria-label="Labels">
          {index.activeLabels.map((l) => (
            <li key={l.id} className="flex items-center gap-2 border-b border-line">
              <Link to={labelPath(l.id)} className="flex min-h-12 flex-1 items-center gap-3 rounded-lg px-1">
                <span className="inline-flex" style={{ color: colorVar(l.color) }}>
                  <Icon name="tag" size={18} />
                </span>
                <span className="flex-1 break-words">{l.name}</span>
                <span className="text-sm text-muted">
                  {countFor(l.id)}
                  <span className="sr-only"> offene Aufgaben</span>
                </span>
              </Link>
              <Menu
                label={`Aktionen für Label ${l.name}`}
                items={[
                  { label: 'Bearbeiten', onSelect: () => setEditing({ mode: 'edit', item: l }) },
                  { label: 'Löschen', icon: 'trash', danger: true, onSelect: () => void catalog.deleteLabel(l.id) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <NameColorDialog
          title={editing.mode === 'new' ? 'Neues Label' : 'Label bearbeiten'}
          submitLabel={editing.mode === 'new' ? 'Anlegen' : 'Speichern'}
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
