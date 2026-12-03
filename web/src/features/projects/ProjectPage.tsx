/** Projektansicht (S1, S2): Abschnitte auf-/zuklappbar, Unteraufgaben eingerückt, Umsortieren. */
import { useMemo, useState } from 'react';
import { projectView, type Id, type Project, type Section, type Task } from '../../core';
import { useT } from '../../app/i18n';
import { navigate } from '../../app/router';
import { FolderIcon, Icon } from '../../app/ui/Icon';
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
  const t = useT();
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
      title={t.projects.deleteProjectTitle}
      text={t.projects.deleteProjectText(confirm.project.name, confirm.count)}
      confirmLabel={t.common.delete}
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
  const t = useT();
  const [sort, setSort] = useLocalPref<SortMode>('sort.project', SORT_MODES, 'manual');
  const [collapsed, setCollapsed] = useState<ReadonlySet<Id>>(new Set());
  const [dialog, setDialog] = useState<DialogState>(null);
  const project = index.projects.get(id);
  const view = useMemo(() => projectView(index.snapshot, id), [index, id]);

  if (!project) return <NotFound text={t.projects.projectGone} />;

  const sections = view.sections
    .map((s) => (s.sectionId === null ? null : index.sections.get(s.sectionId)))
    .filter((s): s is Section => s !== null && s !== undefined);
  const subtaskIds = new Map<Id, Id[]>();
  for (const group of view.sections) for (const t of group.tasks) subtaskIds.set(t.taskId, t.subtaskIds);
  const total = view.sections.reduce((n, s) => n + s.tasks.length, 0);

  const tasksOf = (sectionId: Id | null): Task[] => {
    const group = view.sections.find((s) => s.sectionId === sectionId);
    const tasks = (group?.tasks ?? []).map((g) => index.tasks.get(g.taskId)).filter((x): x is Task => x !== undefined);
    return sortTasks(tasks, sort);
  };

  const readOnly = project.archived;
  const projectMenu: MenuItem[] = [
    { label: t.projects.editProject, onSelect: () => setDialog({ kind: 'editProject' }) },
    ...(readOnly ? [] : [{ label: t.projects.addSection, icon: 'plus' as const, onSelect: () => setDialog({ kind: 'newSection' }) }]),
    // Auch bei archivierten Projekten: Speichern als Vorlage ändert das Projekt nicht (UI-LEITFADEN nach AP16).
    { label: t.projects.saveAsTemplate, icon: 'folder', onSelect: () => setDialog({ kind: 'saveTemplate' }) },
    project.archived
      ? { label: t.projects.restore, icon: 'archive', onSelect: () => void catalog.updateProject(project, { archived: false }) }
      : { label: t.projects.archive, icon: 'archive', onSelect: () => void catalog.updateProject(project, { archived: true }) },
    { label: t.projects.deleteProject, icon: 'trash', danger: true, onSelect: () => deleter.run(project) },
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
            <FolderIcon color={colorVar(project.color)} size={20} />
            {project.name}
          </span>
        }
      >
        <Menu label={t.projects.projectActions(project.name)} items={projectMenu} />
        <ViewModeToggle value={project.viewMode} onChange={(viewMode) => void catalog.updateProject(project, { viewMode })} />
        {project.viewMode === 'board' ? null : <SortSelect value={sort} onChange={setSort} />}
        {readOnly ? null : <AddTaskButton onClick={() => editor.openNew({ projectId: id })} />}
      </PageHeader>

      {project.archived ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-3 text-sm">
          <Icon name="archive" size={18} />
          <span className="flex-1">{t.projects.archivedBanner}</span>
          <button type="button" className={btnSecondary} onClick={() => void catalog.updateProject(project, { archived: false })}>
            {t.projects.restore}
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
      {total === 0 && sections.length === 0 ? <p className="py-6 text-center text-muted">{t.projects.noTasksYet}</p> : null}

      <TaskList
        tasks={unsectioned}
        label={t.projects.tasksWithoutSection(project.name)}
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
          { label: t.page.addTask, icon: 'plus', onSelect: () => editor.openNew({ projectId: id, sectionId: section.id }) },
          { label: t.common.rename, onSelect: () => setDialog({ kind: 'renameSection', section }) },
          { label: t.task.moveUp, icon: 'arrowUp', disabled: i === 0, onSelect: () => void catalog.moveSection(sections, section.id, -1) },
          {
            label: t.task.moveDown,
            icon: 'arrowDown',
            disabled: i === sections.length - 1,
            onSelect: () => void catalog.moveSection(sections, section.id, 1),
          },
          { label: t.projects.deleteSection, icon: 'trash', danger: true, onSelect: () => void catalog.deleteSection(section.id) },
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
                  <span className="sr-only">{t.common.tasksSuffix(tasks.length)}</span>
                </span>
              </button>
              {readOnly ? null : <Menu label={t.projects.sectionActions(section.name)} items={menu} />}
            </div>
            {isCollapsed ? null : (
              <>
                <TaskList
                  tasks={tasks}
                  label={t.projects.tasksIn(section.name)}
                  reorderable={sort === 'manual'}
                  showProject={false}
                  subtaskIds={subtaskIds}
                  emptyText={t.projects.sectionEmpty}
                  readOnly={readOnly}
                />
                {readOnly ? null : (
                  <button
                    type="button"
                    className={`${btnGhost} text-muted`}
                    onClick={() => editor.openNew({ projectId: id, sectionId: section.id })}
                  >
                    <Icon name="plus" size={18} />
                    {t.page.addTask}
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
            {t.projects.addSection}
          </button>
        </div>
      )}
        </>
      )}

      {dialog?.kind === 'editProject' ? (
        <NameColorDialog
          title={t.projects.editProject}
          submitLabel={t.common.save}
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
          title={t.projects.newSection}
          submitLabel={t.common.create}
          initialName=""
          maxLength={120}
          onSubmit={(name) => void catalog.createSection(id, name)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'renameSection' ? (
        <NameColorDialog
          title={t.projects.renameSection}
          submitLabel={t.common.save}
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
