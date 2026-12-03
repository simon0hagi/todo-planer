/** Filter-Ansicht und Filter-Verwaltung (O6). */
import { useMemo, useState } from 'react';
import { filterView, type Filter, type Id, type Task } from '../../core';
import { nowInstant, useClock, useToday } from '../../app/data/context';
import { filterPath, Link, navigate } from '../../app/router';
import { Icon } from '../../app/ui/Icon';
import { Menu } from '../../app/ui/Menu';
import { btnPrimary } from '../../app/ui/styles';
import { useT } from '../../app/i18n';
import { AddTaskButton, PageHeader, SortSelect } from '../shared/PageHeader';
import { useLocalPref } from '../shared/useLocalPref';
import { useEditorNav } from '../tasks/editorNav';
import { sortTasks, type SortMode } from '../tasks/ordering';
import { TaskList } from '../tasks/TaskList';
import { colorVar, useTaskIndex } from '../tasks/taskIndex';
import { NotFound } from '../views/ListPages';
import { describeCriteria, prefillFromCriteria, sortedFilters } from './criteria';
import { FilterEditor } from './FilterEditor';
import { useFilterActions } from './useFilterActions';

const SORT_MODES: readonly SortMode[] = ['manual', 'priority', 'deadline'];

type Editing = { mode: 'new' } | { mode: 'edit'; filter: Filter } | null;

/** Nicht gelöschte Filter nach `sortOrder`, `id` (für Navigation und Verwaltung). */
export function useFilters(): Filter[] {
  const index = useTaskIndex();
  return useMemo(() => sortedFilters(index.snapshot.filters), [index]);
}

/** Dialog „Neuer Filter“/„Filter bearbeiten“ samt Speichern; `onCreated` z. B. zum Öffnen. */
export function FilterEditorHost({ editing, onClose, onCreated }: { editing: Editing; onClose: () => void; onCreated?: (id: Id) => void }) {
  const index = useTaskIndex();
  const actions = useFilterActions();
  if (!editing) return null;
  return (
    <FilterEditor
      filter={editing.mode === 'edit' ? editing.filter : null}
      index={index}
      onSubmit={(draft) => {
        if (editing.mode === 'edit') void actions.update(editing.filter, draft);
        else
          void actions.create(draft).then((id) => {
            if (id) onCreated?.(id);
          });
      }}
      onClose={onClose}
    />
  );
}

export function FilterPage({ id }: { id: Id }) {
  const index = useTaskIndex();
  const clock = useClock();
  const today = useToday();
  const editor = useEditorNav();
  const actions = useFilterActions();
  const [sort, setSort] = useLocalPref<SortMode>('sort.filter', SORT_MODES, 'manual');
  const [editing, setEditing] = useState<Editing>(null);
  const t = useT();
  const filter = index.snapshot.filters.find((f) => f.id === id && !f.deleted);
  if (!filter) return <NotFound text={t.filters.gone} />;

  // `filterView` liefert sortOrder, id – das ist „Eigene Reihenfolge“.
  const ids = filterView(index.snapshot, filter.criteria, today, nowInstant(clock));
  const tasks = sortTasks(
    ids.map((x) => index.tasks.get(x)).filter((x): x is Task => x !== undefined),
    sort,
  );

  return (
    <>
      <PageHeader
        docTitle={filter.name}
        title={
          <span className="inline-flex items-center gap-2">
            <span className="inline-flex" style={{ color: colorVar(filter.color) }} aria-hidden="true">
              <Icon name="filter" size={20} />
            </span>
            {filter.name}
          </span>
        }
      >
        <Menu
          label={t.filters.actionsFor(filter.name)}
          items={[
            { label: t.filters.editTitle, onSelect: () => setEditing({ mode: 'edit', filter }) },
            {
              label: t.filters.deleteFilter,
              icon: 'trash',
              danger: true,
              onSelect: () => {
                navigate('/filters', { replace: true });
                void actions.remove(filter.id);
              },
            },
          ]}
        />
        <SortSelect value={sort} onChange={setSort} />
        <AddTaskButton onClick={() => editor.openNew(prefillFromCriteria(filter.criteria, index))} />
      </PageHeader>
      <p className="-mt-2 mb-3 text-sm text-muted">{describeCriteria(filter.criteria, t)}</p>
      <p className="sr-only" role="status">
        {t.filters.matches(tasks.length)}
      </p>
      <TaskList tasks={tasks} label={t.filters.tasksInFilter(filter.name)} emptyText={t.filters.emptyFilter} />
      <FilterEditorHost editing={editing} onClose={() => setEditing(null)} />
    </>
  );
}

export function FiltersPage() {
  const index = useTaskIndex();
  const clock = useClock();
  const today = useToday();
  const actions = useFilterActions();
  const filters = useFilters();
  const [editing, setEditing] = useState<Editing>(null);
  const t = useT();
  const now = nowInstant(clock);

  return (
    <>
      <PageHeader title={t.nav.filters}>
        <button type="button" className={btnPrimary} onClick={() => setEditing({ mode: 'new' })}>
          <Icon name="plus" size={18} />
          {t.nav.newFilter}
        </button>
      </PageHeader>
      {filters.length === 0 ? (
        <p className="py-6 text-center text-muted">{t.filters.filtersEmpty}</p>
      ) : (
        <ul aria-label={t.nav.filters}>
          {filters.map((f, i) => {
            const count = filterView(index.snapshot, f.criteria, today, now).length;
            return (
              <li key={f.id} className="flex items-center gap-2 border-b border-line">
                <Link to={filterPath(f.id)} className="flex min-h-12 flex-1 items-center gap-3 rounded-lg px-1 py-1">
                  <span className="inline-flex" style={{ color: colorVar(f.color) }} aria-hidden="true">
                    <Icon name="filter" size={18} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="break-words">{f.name}</span>
                    <span className="text-xs text-muted">{describeCriteria(f.criteria, t)}</span>
                  </span>
                  <span className="text-sm text-muted">
                    {count}
                    <span className="sr-only">{t.projects.openTasksSuffix(count)}</span>
                  </span>
                </Link>
                <Menu
                  label={t.filters.actionsFor(f.name)}
                  items={[
                    { label: t.common.edit, onSelect: () => setEditing({ mode: 'edit', filter: f }) },
                    { label: t.task.moveUp, icon: 'arrowUp', disabled: i === 0, onSelect: () => void actions.move(f.id, -1) },
                    { label: t.task.moveDown, icon: 'arrowDown', disabled: i === filters.length - 1, onSelect: () => void actions.move(f.id, 1) },
                    { label: t.common.delete, icon: 'trash', danger: true, onSelect: () => void actions.remove(f.id) },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
      <FilterEditorHost editing={editing} onClose={() => setEditing(null)} onCreated={(id) => navigate(filterPath(id))} />
    </>
  );
}
