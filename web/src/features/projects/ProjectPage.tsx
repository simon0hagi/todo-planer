/** Projektansicht (S1, S2): Abschnitte auf-/zuklappbar, Unteraufgaben eingerückt, Umsortieren. */
import { useMemo, useState } from 'react';
import { projectView, type Id, type Project, type Section, type Task } from '../../core';
import { navigate } from '../../app/router';
import { Icon } from '../../app/ui/Icon';
import { Menu, type MenuItem } from '../../app/ui/Menu';
import { btnGhost, btnSecondary } from '../../app/ui/styles';
import { AddTaskButton, PageHeader, SortSelect } from '../shared/PageHeader';
import { useLocalPref } from '../shared/useLocalPref';
import { useEditorNav } from '../tasks/editorNav';
import { sortTasks, type SortMode } from '../tasks/ordering';
import { TaskList } from '../tasks/TaskList';
import { ProjectBoard } from '../board/ProjectBoard';
import { ViewModeToggle } from '../board/ViewModeToggle';
import { colorVar, useTaskIndex, type TaskIndex } from '../tasks/taskIndex';
import { NotFound } from '../views/ListPages';
import { ConfirmDialog, NameColorDialog } from './dialogs';
import { useCatalogActions } from './useCatalogActions';
import { SaveTemplateDialog } from '../templates/TemplateDialogs';

const SORT_MODES: readonly SortMode[] = ['manual', 'priority', 'deadline'];

type DialogState =
  | { kind: 'editProject' }
  | { kind: 'saveTemplate' }
  | { kind: 'newSection' }
  | { kind: 'renameSection'; section: Section }
  | null;

/** Anzahl der nicht gelöschten Aufgaben eines Projekts (auch erledigte). */
export function projectTaskCount(index: TaskIndex, projectId: Id): number {
  let n = 0;
  for (const t of index.tasks.values()) if (t.projectId === projectId) n++;
  return n;
}

export function useDeleteProject() {
  const catalog = useCatalogActions();
  const index = useTaskIndex();
  const [confirm, setConfirm] = useState<{ project: Project; count: number } | null>(null);
  const run = (project: Project) => {
    const count = projectTaskCount(index, project.id);
    const sections = [...index.sections.values()].some((s) => s.projectId === project.id);
    if (count > 0 || sections) setConfirm({ project, count });
    else void doDelete(project);
  };
  const doDelete = async (project: Project) => {
    if (window.location.hash.startsWith(`#/project/${encodeURIComponent(project.id)}`)) navigate('/inbox', { replace: true });
    await catalog.deleteProject(project.id);
  };
  const dialog = confirm ? (
    <ConfirmDialog
      title="Projekt löschen?"
      text={`„${confirm.project.name}“ enthält ${confirm.count === 1 ? '1 Aufgabe' : `${confirm.count} Aufgaben`} und wird mit allen Abschnitten und Aufgaben gelöscht. Danach kannst du es kurz rückgängig machen.`}
      confirmLabel="Löschen"
      onConfirm={() => void doDelete(confirm.project)}
      onClose={() => setConfirm(null)}
    />
  ) : null;
  return { run, dialog };
}

export function ProjectPage({ id }: { id: Id }) {
  const index = useTaskIndex();
  const editor = useEditorNav();
  const catalog = useCatalogActions();
  const deleter = useDeleteProject();
  const [sort, setSort] = useLocalPref<SortMode>('sort.project', SORT_MODES, 'manual');
  const [collapsed, setCollapsed] = useState<ReadonlySet<Id>>(new Set());
  const [dialog, setDialog] = useState<DialogState>(null);
  const project = index.projects.get(id);
  const view = useMemo(() => projectView(index.snapshot, id), [index, id]);

  if (!project) return <NotFound text="Dieses Projekt gibt es nicht mehr." />;

  const sections = view.sections
    .map((s) => (s.sectionId === null ? null : index.sections.get(s.sectionId)))
    .filter((s): s is Section => s !== null && s !== undefined);
  const subtaskIds = new Map<Id, Id[]>();
  for (const group of view.sections) for (const t of group.tasks) subtaskIds.set(t.taskId, t.subtaskIds);
  const total = view.sections.reduce((n, s) => n + s.tasks.length, 0);

  const tasksOf = (sectionId: Id | null): Task[] => {
    const group = view.sections.find((s) => s.sectionId === sectionId);
    const tasks = (group?.tasks ?? []).map((t) => index.tasks.get(t.taskId)).filter((t): t is Task => t !== undefined);
    return sortTasks(tasks, sort);
  };

  const readOnly = project.archived;
  const projectMenu: MenuItem[] = [
    { label: 'Projekt bearbeiten', onSelect: () => setDialog({ kind: 'editProject' }) },
    ...(readOnly ? [] : [{ label: 'Abschnitt hinzufügen', icon: 'plus' as const, onSelect: () => setDialog({ kind: 'newSection' }) }]),
    project.archived
      ? { label: 'Wiederherstellen', icon: 'archive', onSelect: () => void catalog.updateProject(project, { archived: false }) }
      : { label: 'Archivieren', icon: 'archive', onSelect: () => void catalog.updateProject(project, { archived: true }) },
    // UI-LEITFADEN „Festlegungen nach AP14“: Menü archivierter Projekte nur Bearbeiten, Wiederherstellen, Löschen.
    ...(readOnly ? [] : [{ label: 'Als Vorlage speichern', icon: 'folder' as const, onSelect: () => setDialog({ kind: 'saveTemplate' }) }]),
    { label: 'Projekt löschen', icon: 'trash', danger: true, onSelect: () => deleter.run(project) },
  ];

  const toggle = (sectionId: Id) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });

  const unsectioned = tasksOf(null);

  return (
    <>
      <PageHeader
        docTitle={project.name}
        title={
          <span className="inline-flex items-center gap-2">
            <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: colorVar(project.color) }} aria-hidden="true" />
            {project.name}
          </span>
        }
      >
        <Menu label={`Aktionen für Projekt ${project.name}`} items={projectMenu} />
        <ViewModeToggle value={project.viewMode} onChange={(viewMode) => void catalog.updateProject(project, { viewMode })} />
        {project.viewMode === 'board' ? null : <SortSelect value={sort} onChange={setSort} />}
        {readOnly ? null : <AddTaskButton onClick={() => editor.openNew({ projectId: id })} />}
      </PageHeader>

      {project.archived ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-3 text-sm">
          <Icon name="archive" size={18} />
          <span className="flex-1">Dieses Projekt ist archiviert und erscheint nicht in der Navigation.</span>
          <button type="button" className={btnSecondary} onClick={() => void catalog.updateProject(project, { archived: false })}>
            Wiederherstellen
          </button>
        </div>
      ) : null}

      {project.viewMode === 'board' ? (
        <ProjectBoard
          project={project}
          index={index}
          onNewSection={() => setDialog({ kind: 'newSection' })}
          onRenameSection={(section) => setDialog({ kind: 'renameSection', section })}
          onMoveSection={(list, sectionId, direction) => void catalog.moveSection(list, sectionId, direction)}
          onDeleteSection={(sectionId) => void catalog.deleteSection(sectionId)}
        />
      ) : (
        <>
      {total === 0 && sections.length === 0 ? <p className="py-6 text-center text-muted">Noch keine Aufgaben in diesem Projekt.</p> : null}

      <TaskList
        tasks={unsectioned}
        label={`Aufgaben in ${project.name} ohne Abschnitt`}
        reorderable={sort === 'manual'}
        showProject={false}
        subtaskIds={subtaskIds}
        readOnly={readOnly}
      />

      {sections.map((section, i) => {
        const tasks = tasksOf(section.id);
        const isCollapsed = collapsed.has(section.id);
        const headingId = `section-${section.id}`;
        const menu: MenuItem[] = readOnly ? [] : [
          { label: 'Aufgabe hinzufügen', icon: 'plus', onSelect: () => editor.openNew({ projectId: id, sectionId: section.id }) },
          { label: 'Umbenennen', onSelect: () => setDialog({ kind: 'renameSection', section }) },
          { label: 'Nach oben', icon: 'arrowUp', disabled: i === 0, onSelect: () => void catalog.moveSection(sections, section.id, -1) },
          {
            label: 'Nach unten',
            icon: 'arrowDown',
            disabled: i === sections.length - 1,
            onSelect: () => void catalog.moveSection(sections, section.id, 1),
          },
          { label: 'Abschnitt löschen', icon: 'trash', danger: true, onSelect: () => void catalog.deleteSection(section.id) },
        ];
        return (
          <section key={section.id} aria-labelledby={headingId} className="mt-6">
            <div className="flex items-center gap-1 border-b border-line">
              <button
                type="button"
                className="inline-flex min-h-10 flex-1 items-center gap-2 text-left"
                aria-expanded={!isCollapsed}
                onClick={() => toggle(section.id)}
              >
                <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={18} />
                <h2 id={headingId} className="font-semibold">
                  {section.name}
                </h2>
                <span className="text-sm text-muted">
                  {tasks.length}
                  <span className="sr-only"> Aufgaben</span>
                </span>
              </button>
              {readOnly ? null : <Menu label={`Aktionen für Abschnitt ${section.name}`} items={menu} />}
            </div>
            {isCollapsed ? null : (
              <>
                <TaskList
                  tasks={tasks}
                  label={`Aufgaben in ${section.name}`}
                  reorderable={sort === 'manual'}
                  showProject={false}
                  subtaskIds={subtaskIds}
                  emptyText="Keine Aufgaben in diesem Abschnitt."
                  readOnly={readOnly}
                />
                {readOnly ? null : (
                  <button
                    type="button"
                    className={`${btnGhost} text-muted`}
                    onClick={() => editor.openNew({ projectId: id, sectionId: section.id })}
                  >
                    <Icon name="plus" size={18} />
                    Aufgabe hinzufügen
                  </button>
                )}
              </>
            )}
          </section>
        );
      })}

      {readOnly ? null : (
        <div className="mt-6">
          <button type="button" className={`${btnGhost} text-muted`} onClick={() => setDialog({ kind: 'newSection' })}>
            <Icon name="plus" size={18} />
            Abschnitt hinzufügen
          </button>
        </div>
      )}
        </>
      )}

      {dialog?.kind === 'editProject' ? (
        <NameColorDialog
          title="Projekt bearbeiten"
          submitLabel="Speichern"
          initialName={project.name}
          initialColor={project.color}
          maxLength={120}
          onSubmit={(name, color) => void catalog.updateProject(project, { name, color })}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'saveTemplate' ? (
        <SaveTemplateDialog project={project} snapshot={index.snapshot} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === 'newSection' ? (
        <NameColorDialog
          title="Neuer Abschnitt"
          submitLabel="Anlegen"
          initialName=""
          maxLength={120}
          onSubmit={(name) => void catalog.createSection(id, name)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'renameSection' ? (
        <NameColorDialog
          title="Abschnitt umbenennen"
          submitLabel="Speichern"
          initialName={dialog.section.name}
          maxLength={120}
          onSubmit={(name) => void catalog.renameSection(dialog.section, name)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {deleter.dialog}
    </>
  );
}
