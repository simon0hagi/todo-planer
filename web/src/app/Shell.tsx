/**
 * Rahmen nach UI-LEITFADEN „Aufbau“: ab 900 px Seitenleiste links, darunter untere Leiste
 * (Heute · Eingang · Planer · Mehr) und schwebende „+“-Schaltfläche.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { inboxView, todayView } from '../core';
import { NameColorDialog } from '../features/projects/dialogs';
import { ProjectPage } from '../features/projects/ProjectPage';
import { LabelsPage, ProjectsPage } from '../features/projects/ManagePages';
import { useCatalogActions } from '../features/projects/useCatalogActions';
import { SettingsPage } from '../features/settings/SettingsPage';
import { NewFromTemplateDialog } from '../features/templates/TemplateDialogs';
import { sortedTemplates } from '../features/templates/templates';
import { SYNC_STATUS_ERROR_TEXT } from '../features/settings/pairing';
import { TaskEditorHost } from '../features/tasks/editor/TaskEditor';
import { PageHeader } from '../features/shared/PageHeader';
import { useEditorNav, type NewTaskPrefill } from '../features/tasks/editorNav';
import { colorVar, useTaskIndex, type TaskIndex } from '../features/tasks/taskIndex';
import { PlannerPage } from '../features/planner/PlannerPage';
import { prefillFromCriteria } from '../features/filters/criteria';
import { FilterEditorHost, FilterPage, FiltersPage, useFilters } from '../features/filters/FilterPages';
import {
  InboxPage,
  LabelPage,
  NotFound,
  SearchPage,
  TodayPage,
  UpcomingPage,
} from '../features/views/ListPages';
import { useClock, useSnapshot, useSyncStatus, useToday } from './data/context';
import { filterPath, Link, labelPath, navigate, projectPath, useLocation, type Route } from './router';
import { Icon, type IconName } from './ui/Icon';
import { iconBtn } from './ui/styles';

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'today':
      return <TodayPage />;
    case 'inbox':
      return <InboxPage />;
    case 'upcoming':
      return <UpcomingPage />;
    case 'planner':
      return <PlannerPage />;
    case 'search':
      return <SearchPage />;
    case 'projects':
      return <ProjectsPage />;
    case 'labels':
      return <LabelsPage />;
    case 'filters':
      return <FiltersPage />;
    case 'settings':
      return <SettingsPage />;
    case 'more':
      return <MorePage />;
    case 'project':
      return <ProjectPage key={route.id} id={route.id} />;
    case 'label':
      return <LabelPage key={route.id} id={route.id} />;
    case 'filter':
      return <FilterPage key={route.id} id={route.id} />;
    default:
      return <NotFound />;
  }
}

/** Vorbelegung einer neuen Aufgabe aus der aktuellen Ansicht. */
function prefillFor(route: Route, today: string, index: TaskIndex): NewTaskPrefill {
  switch (route.name) {
    case 'today':
    case 'upcoming':
      return { deadlineDate: today };
    case 'project':
      return { projectId: route.id };
    case 'label':
      return { labelId: route.id };
    case 'filter': {
      const filter = index.snapshot.filters.find((f) => f.id === route.id && !f.deleted);
      return filter ? prefillFromCriteria(filter.criteria, index) : {};
    }
    default:
      return {};
  }
}

export function Shell() {
  const { route } = useLocation();
  const today = useToday();
  const editor = useEditorNav();
  const snapshot = useSnapshot();
  const index = useTaskIndex();
  const isBoard =
    route.name === 'project' && snapshot.projects.some((p) => p.id === route.id && !p.deleted && p.viewMode === 'board');

  const isArchivedProject =
    route.name === 'project' && snapshot.projects.some((p) => p.id === route.id && !p.deleted && p.archived);

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Zum Inhalt springen
      </a>
      <Sidebar route={route} />
      {route.name === 'planner' ? (
        // Planer: volle Breite und Höhe, das Raster scrollt selbst (unten Platz für die Leiste).
        <main id="main" tabIndex={-1} className="flex h-dvh min-w-0 flex-1 flex-col pb-[57px] outline-none wide:pb-0">
          <Page route={route} />
        </main>
      ) : (
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-28 pt-4 outline-none wide:px-8 wide:pb-10 wide:pt-6">
          {/* Board (O5): volle Breite, die Spalten scrollen waagerecht. */}
          <div className={isBoard ? '' : 'mx-auto max-w-3xl'}>
            <Page route={route} />
          </div>
        </main>
      )}
      {route.name === 'planner' || isArchivedProject ? null : (
        <button
          type="button"
          className="fixed bottom-20 right-4 z-30 inline-flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg wide:hidden"
          aria-label="Neue Aufgabe"
          onClick={() => editor.openNew(prefillFor(route, today, index))}
        >
          <Icon name="plus" size={28} />
        </button>
      )}
      <BottomNav route={route} />
      <TaskEditorHost />
    </div>
  );
}

// ---------------------------------------------------------------------------

function isActive(route: Route, name: Route['name'], id?: string): boolean {
  if (route.name !== name) return false;
  return id === undefined || ('id' in route && route.id === id);
}

function NavLink({
  to,
  active,
  icon,
  children,
  count,
  dotColor,
}: {
  to: string;
  active: boolean;
  icon?: IconName;
  children: ReactNode;
  count?: number;
  dotColor?: string;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm ${active ? 'bg-bg font-semibold text-accent' : 'text-text hover:bg-bg'}`}
    >
      {icon ? <Icon name={icon} size={18} /> : null}
      {dotColor ? <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: dotColor }} aria-hidden="true" /> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && count > 0 ? (
        <span className="text-xs text-muted">
          {count}
          <span className="sr-only"> Aufgaben</span>
        </span>
      ) : null}
    </Link>
  );
}

function useCounts() {
  const index = useTaskIndex();
  const clock = useClock();
  const today = useToday();
  return useMemo(() => {
    const t = todayView(index.snapshot, today, clock.zone);
    return { today: t.overdue.length + t.today.length, inbox: inboxView(index.snapshot).length };
  }, [index, today, clock.zone]);
}

function Sidebar({ route }: { route: Route }) {
  const index = useTaskIndex();
  const counts = useCounts();
  const catalog = useCatalogActions();
  const filters = useFilters();
  const [dialog, setDialog] = useState<'project' | 'template' | 'label' | 'filter' | null>(null);
  const templates = useMemo(() => sortedTemplates(index.snapshot.templates), [index.snapshot.templates]);

  return (
    <nav aria-label="Hauptnavigation" className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface wide:flex">
      <div className="px-4 pb-2 pt-4 text-lg font-semibold">ToDo-Planer</div>
      <div className="flex-1 overflow-y-auto px-2">
        <NavLink to="/inbox" active={isActive(route, 'inbox')} icon="inbox" count={counts.inbox}>
          Eingang
        </NavLink>
        <NavLink to="/today" active={isActive(route, 'today')} icon="today" count={counts.today}>
          Heute
        </NavLink>
        <NavLink to="/upcoming" active={isActive(route, 'upcoming')} icon="upcoming">
          Demnächst
        </NavLink>
        <NavLink to="/planner" active={isActive(route, 'planner')} icon="planner">
          Planer
        </NavLink>
        <NavLink to="/search" active={isActive(route, 'search')} icon="search">
          Suche
        </NavLink>

        <div className="mt-4 flex items-center pl-3">
          <Link to="/filters" className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted hover:text-text">
            Filter
          </Link>
          <button type="button" className={iconBtn} aria-label="Neuer Filter" onClick={() => setDialog('filter')}>
            <Icon name="plus" size={18} />
          </button>
        </div>
        {filters.map((f) => (
          <NavLink key={f.id} to={filterPath(f.id)} active={isActive(route, 'filter', f.id)} dotColor={colorVar(f.color)}>
            {f.name}
          </NavLink>
        ))}

        <div className="mt-4 flex items-center pl-3">
          <Link to="/projects" className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted hover:text-text">
            Projekte
          </Link>
          <button type="button" className={iconBtn} aria-label="Neues Projekt" onClick={() => setDialog('project')}>
            <Icon name="plus" size={18} />
          </button>
        </div>
        {index.activeProjects.map((p) => (
          <NavLink key={p.id} to={projectPath(p.id)} active={isActive(route, 'project', p.id)} dotColor={colorVar(p.color)}>
            {p.name}
          </NavLink>
        ))}
        {index.activeProjects.length === 0 ? <p className="px-3 text-xs text-muted">Noch keine Projekte.</p> : null}

        <div className="mt-4 flex items-center pl-3">
          <Link to="/labels" className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted hover:text-text">
            Labels
          </Link>
          <button type="button" className={iconBtn} aria-label="Neues Label" onClick={() => setDialog('label')}>
            <Icon name="plus" size={18} />
          </button>
        </div>
        {index.activeLabels.map((l) => (
          <NavLink key={l.id} to={labelPath(l.id)} active={isActive(route, 'label', l.id)} dotColor={colorVar(l.color)}>
            {l.name}
          </NavLink>
        ))}
      </div>
      <div className="border-t border-line p-2">
        <NavLink to="/settings" active={isActive(route, 'settings')} icon="settings">
          Einstellungen
        </NavLink>
        <SyncIndicator />
      </div>
      {dialog === 'project' ? (
        <NameColorDialog
          title="Neues Projekt"
          submitLabel="Anlegen"
          initialName=""
          initialColor="teal"
          maxLength={120}
          extraAction={templates.length > 0 ? { label: 'Aus Vorlage …', onSelect: () => setDialog('template') } : undefined}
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
          title="Neues Label"
          submitLabel="Anlegen"
          initialName=""
          initialColor="blue"
          maxLength={60}
          onSubmit={(name, color) => void catalog.createLabel(name, color)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </nav>
  );
}

/** Unauffälliges Sync-Symbol; Text nur bei Fehler oder „nicht gekoppelt“. */
export function SyncIndicator() {
  const status = useSyncStatus();
  const text =
    status.state === 'unpaired'
      ? 'Nicht gekoppelt'
      : status.state === 'error'
        ? status.lastError
          ? `Abgleich fehlgeschlagen. ${SYNC_STATUS_ERROR_TEXT[status.lastError]}`
          : 'Abgleich fehlgeschlagen.'
        : null;
  const label = text ?? (status.state === 'syncing' ? 'Gleicht ab' : 'Abgeglichen');
  return (
    <Link
      to="/settings"
      className={`mt-1 flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs hover:bg-bg ${status.state === 'error' ? 'text-danger' : 'text-muted'}`}
      aria-label={`Sync-Status: ${label}`}
    >
      <Icon name={status.state === 'error' ? 'alert' : 'sync'} size={16} className={status.state === 'syncing' ? 'animate-spin' : ''} />
      {text ? <span className="line-clamp-2">{text}</span> : null}
    </Link>
  );
}

function BottomNav({ route }: { route: Route }) {
  const items: { to: string; name: Route['name']; icon: IconName; label: string; also?: Route['name'][] }[] = [
    { to: '/today', name: 'today', icon: 'today', label: 'Heute' },
    { to: '/inbox', name: 'inbox', icon: 'inbox', label: 'Eingang' },
    { to: '/planner', name: 'planner', icon: 'planner', label: 'Planer' },
    {
      to: '/more',
      name: 'more',
      icon: 'more',
      label: 'Mehr',
      also: ['upcoming', 'search', 'projects', 'labels', 'filters', 'settings', 'project', 'label', 'filter'],
    },
  ];
  return (
    <nav aria-label="Hauptnavigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface wide:hidden">
      <ul className="mx-auto flex max-w-lg">
        {items.map((item) => {
          const active = route.name === item.name || (item.also?.includes(route.name) ?? false);
          return (
            <li key={item.to} className="flex-1">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${active ? 'font-semibold text-accent' : 'text-muted'}`}
              >
                <Icon name={item.icon} size={22} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function MorePage() {
  const index = useTaskIndex();
  const filters = useFilters();
  const row = (to: string, icon: IconName, label: string) => (
    <li>
      <Link to={to} className="flex min-h-12 items-center gap-3 border-b border-line px-1">
        <Icon name={icon} />
        <span className="flex-1">{label}</span>
        <Icon name="chevronRight" size={18} className="text-muted" />
      </Link>
    </li>
  );
  return (
    <>
      <PageHeader title="Mehr" />
      <ul aria-label="Weitere Ansichten">
        {row('/upcoming', 'upcoming', 'Demnächst')}
        {row('/search', 'search', 'Suche')}
        {row('/projects', 'folder', 'Projekte verwalten')}
        {row('/labels', 'tag', 'Labels verwalten')}
        {row('/filters', 'filter', 'Filter verwalten')}
        {row('/settings', 'settings', 'Einstellungen')}
      </ul>
      {index.activeProjects.length > 0 ? (
        <>
          <h2 className="mb-1 mt-6 text-sm font-semibold text-muted">Projekte</h2>
          <ul aria-label="Projekte">
            {index.activeProjects.map((p) => (
              <li key={p.id}>
                <Link to={projectPath(p.id)} className="flex min-h-12 items-center gap-3 border-b border-line px-1">
                  <span className="size-3 rounded-full" style={{ backgroundColor: colorVar(p.color) }} aria-hidden="true" />
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {index.activeLabels.length > 0 ? (
        <>
          <h2 className="mb-1 mt-6 text-sm font-semibold text-muted">Labels</h2>
          <ul aria-label="Labels">
            {index.activeLabels.map((l) => (
              <li key={l.id}>
                <Link to={labelPath(l.id)} className="flex min-h-12 items-center gap-3 border-b border-line px-1">
                  <span className="inline-flex" style={{ color: colorVar(l.color) }}>
                    <Icon name="tag" size={18} />
                  </span>
                  {l.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {filters.length > 0 ? (
        <>
          <h2 className="mb-1 mt-6 text-sm font-semibold text-muted">Filter</h2>
          <ul aria-label="Filter">
            {filters.map((f) => (
              <li key={f.id}>
                <Link to={filterPath(f.id)} className="flex min-h-12 items-center gap-3 border-b border-line px-1">
                  <span className="inline-flex" style={{ color: colorVar(f.color) }}>
                    <Icon name="filter" size={18} />
                  </span>
                  {f.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="mt-6">
        <SyncIndicator />
      </div>
    </>
  );
}
