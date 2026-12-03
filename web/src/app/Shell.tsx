/**
 * Rahmen nach UI-LEITFADEN „Aufbau“: ab 900 px Seitenleiste links (seit AP27 Heute, Demnächst,
 * Planer, Suche; der Eingang als erster Eintrag unter „Projekte“), darunter untere Leiste
 * (Heute · Eingang · Planer · Mehr) und schwebende „+“-Schaltfläche.
 */
import { useMemo, type ReactNode } from 'react';
import { folderCounts, INBOX_COUNT_KEY, todayView } from '../core';
import { ProjectPage } from '../features/projects/ProjectPage';
import { LabelsPage, ProjectsPage } from '../features/projects/ManagePages';
import { SettingsPage } from '../features/settings/SettingsPage';
import { TaskEditorHost } from '../features/tasks/editor/TaskEditor';
import { PageHeader } from '../features/shared/PageHeader';
import { useEditorNav } from '../features/tasks/editorNav';
import { colorVar, useTaskIndex } from '../features/tasks/taskIndex';
import { PlannerPage } from '../features/planner/PlannerPage';
import { FilterPage, FiltersPage, useFilters } from '../features/filters/FilterPages';
import { CompletedPage } from '../features/completed/CompletedPage';
import { TrashPage } from '../features/trash/TrashPage';
import {
  InboxPage,
  LabelPage,
  NotFound,
  SearchPage,
  TodayPage,
  UpcomingPage,
} from '../features/views/ListPages';
import { useClock, useSnapshot, useSyncControl, useSyncStatus, useToday } from './data/context';
import { filterPath, Link, labelPath, navigate, projectPath, useLocation, type Route } from './router';
import { prefillFor, ShortcutsProvider, useCommands } from './shortcuts/ShortcutsProvider';
import { FolderIcon, Icon, type IconName } from './ui/Icon';
import { iconBtn } from './ui/styles';
import { useT } from './i18n';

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
    case 'completed':
      return <CompletedPage />;
    case 'trash':
      return <TrashPage />;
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

export function Shell() {
  const t = useT();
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
    <ShortcutsProvider>
      <div className="flex min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('main')?.focus();
          }}
        >
          {t.nav.skipToContent}
        </a>
        <Sidebar route={route} />
        {route.name === 'planner' ? (
          // Planer: volle Breite und Höhe, das Raster scrollt selbst (unten Platz für die Leiste).
          <main id="main" tabIndex={-1} className="flex h-dvh min-w-0 flex-1 flex-col pb-[57px] outline-none wide:pb-0">
            <Page route={route} />
          </main>
        ) : (
          <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-28 pt-4 outline-none wide:px-8 wide:pb-10 wide:pt-6">
            {/* Board (O5, W23): volle Breite, Abschnitte als Kacheln in Spalten, die Seite scrollt senkrecht. */}
            <div className={isBoard ? '' : 'mx-auto max-w-3xl'}>
              <Page route={route} />
            </div>
          </main>
        )}
        {route.name === 'planner' || isArchivedProject ? null : (
          <button
            type="button"
            className="fixed bottom-20 right-4 z-30 inline-flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg wide:hidden"
            aria-label={t.nav.newTask}
            onClick={() => editor.openNew(prefillFor(route, today, index))}
          >
            <Icon name="plus" size={28} />
          </button>
        )}
        <BottomNav route={route} />
        <TaskEditorHost />
      </div>
    </ShortcutsProvider>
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
  folder = false,
  dotColor,
  folderColor,
}: {
  to: string;
  active: boolean;
  icon?: IconName;
  children: ReactNode;
  count?: number;
  /** Ordner (Eingang, Projekt): Bildschirmleser hört „Uni, 4 offene Aufgaben“ (W19). */
  folder?: boolean;
  dotColor?: string;
  /** Projekt (W21): Ordner-Symbol in der Projektfarbe statt Farbpunkt. */
  folderColor?: string;
}) {
  const t = useT();
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm ${active ? 'bg-bg font-semibold text-accent' : 'text-text hover:bg-bg'}`}
    >
      {icon ? <Icon name={icon} size={18} /> : null}
      {dotColor ? <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: dotColor }} aria-hidden="true" /> : null}
      {folderColor ? <FolderIcon color={folderColor} /> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && count > 0 ? (
        folder ? (
          <span className="text-xs text-muted">
            <span aria-hidden="true">{count}</span>
            <span className="sr-only">{`, ${t.common.openTasks(count)}`}</span>
          </span>
        ) : (
          <span className="text-xs text-muted">
            {count}
            <span className="sr-only">{t.common.tasksSuffix(count)}</span>
          </span>
        )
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
    // W19: Eingang und Projekte zählen mit `folderCounts` (Eingang gleich lang wie `inboxView`).
    const folders = folderCounts(index.snapshot, today);
    return { today: t.overdue.length + t.today.length, inbox: folders[INBOX_COUNT_KEY] ?? 0, folders };
  }, [index, today, clock.zone]);
}

function Sidebar({ route }: { route: Route }) {
  const index = useTaskIndex();
  const counts = useCounts();
  const filters = useFilters();
  const commands = useCommands();
  const t = useT();

  return (
    <nav aria-label={t.nav.mainNavigation} className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface wide:flex">
      <div className="px-4 pb-2 pt-4 text-lg font-semibold">ToDo-Planer</div>
      <div className="flex-1 overflow-y-auto px-2">
        {/* AP27 (W7): Der Eingang steht als erster Eintrag unter „Projekte“. */}
        <NavLink to="/today" active={isActive(route, 'today')} icon="today" count={counts.today}>
          {t.nav.today}
        </NavLink>
        <NavLink to="/upcoming" active={isActive(route, 'upcoming')} icon="upcoming">
          {t.nav.upcoming}
        </NavLink>
        <NavLink to="/planner" active={isActive(route, 'planner')} icon="planner">
          {t.nav.planner}
        </NavLink>
        <NavLink to="/search" active={isActive(route, 'search')} icon="search">
          {t.nav.search}
        </NavLink>
        {/* Erledigt und Papierkorb stehen seit AP27 (W8) in den Einstellungen. */}

        <div className="mt-4 flex items-center pl-3">
          <Link to="/filters" className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted hover:text-text">
            {t.nav.filters}
          </Link>
          <button type="button" className={iconBtn} aria-label={t.nav.newFilter} onClick={() => commands.openCreate('filter')}>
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
            {t.nav.projects}
          </Link>
          <button type="button" className={iconBtn} aria-label={t.nav.newProject} onClick={() => commands.openCreate('project')}>
            <Icon name="plus" size={18} />
          </button>
        </div>
        <NavLink to="/inbox" active={isActive(route, 'inbox')} icon="inbox" count={counts.inbox} folder>
          {t.nav.inbox}
        </NavLink>
        {index.activeProjects.map((p) => (
          <NavLink
            key={p.id}
            to={projectPath(p.id)}
            active={isActive(route, 'project', p.id)}
            folderColor={colorVar(p.color)}
            count={counts.folders[p.id] ?? 0}
            folder
          >
            {p.name}
          </NavLink>
        ))}
        {index.activeProjects.length === 0 ? <p className="px-3 text-xs text-muted">{t.nav.noProjectsYet}</p> : null}

        <div className="mt-4 flex items-center pl-3">
          <Link to="/labels" className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted hover:text-text">
            {t.nav.labels}
          </Link>
          <button type="button" className={iconBtn} aria-label={t.nav.newLabel} onClick={() => commands.openCreate('label')}>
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
        <NavLink
          to="/settings"
          active={isActive(route, 'settings') || isActive(route, 'completed') || isActive(route, 'trash')}
          icon="settings"
        >
          {t.nav.settings}
        </NavLink>
        <SyncIndicator />
      </div>
    </nav>
  );
}

/**
 * Unauffälliges Sync-Symbol; Text nur bei Fehler oder „nicht gekoppelt“ (AP24, W1):
 * gekoppelt startet ein Klick sofort einen Abgleich (läuft schon einer, passiert nichts weiter),
 * nicht gekoppelt führt er in die Einstellungen.
 */
export function SyncIndicator() {
  const status = useSyncStatus();
  const sync = useSyncControl();
  const t = useT();
  const unpaired = status.state === 'unpaired';
  const text = unpaired
    ? t.sync.notPaired
    : status.state === 'error'
      ? status.lastError
        ? t.sync.failedWith(t.sync.statusErrors[status.lastError])
        : t.sync.failed
      : null;
  const label = text ?? (status.state === 'syncing' ? t.sync.syncing : t.sync.synced);
  const onClick = () => {
    if (unpaired) navigate('/settings');
    else if (status.state !== 'syncing') sync.requestSync();
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-xs hover:bg-bg ${status.state === 'error' ? 'text-danger' : 'text-muted'}`}
      aria-label={unpaired ? t.sync.notPairedOpenSettings : t.sync.syncNowStatus(label)}
      title={unpaired ? undefined : t.sync.syncNow}
    >
      <Icon name={status.state === 'error' ? 'alert' : 'sync'} size={16} className={status.state === 'syncing' ? 'animate-spin' : ''} />
      {text ? <span className="line-clamp-2">{text}</span> : null}
    </button>
  );
}

function BottomNav({ route }: { route: Route }) {
  const t = useT();
  const items: { to: string; name: Route['name']; icon: IconName; label: string; also?: Route['name'][] }[] = [
    { to: '/today', name: 'today', icon: 'today', label: t.nav.today },
    { to: '/inbox', name: 'inbox', icon: 'inbox', label: t.nav.inbox },
    { to: '/planner', name: 'planner', icon: 'planner', label: t.nav.planner },
    {
      to: '/more',
      name: 'more',
      icon: 'more',
      label: t.nav.more,
      also: ['upcoming', 'search', 'projects', 'labels', 'filters', 'completed', 'trash', 'settings', 'project', 'label', 'filter'],
    },
  ];
  return (
    <nav aria-label={t.nav.mainNavigation} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface wide:hidden">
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
  const t = useT();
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
      <PageHeader title={t.nav.more} />
      <ul aria-label={t.nav.moreViews}>
        {row('/upcoming', 'upcoming', t.nav.upcoming)}
        {row('/search', 'search', t.nav.search)}
        {row('/projects', 'folder', t.nav.manageProjects)}
        {row('/labels', 'tag', t.nav.manageLabels)}
        {row('/filters', 'filter', t.nav.manageFilters)}
        {row('/completed', 'check', t.nav.completed)}
        {row('/trash', 'trash', t.nav.trash)}
        {row('/settings', 'settings', t.nav.settings)}
      </ul>
      {index.activeProjects.length > 0 ? (
        <>
          <h2 className="mb-1 mt-6 text-sm font-semibold text-muted">{t.nav.projects}</h2>
          <ul aria-label={t.nav.projects}>
            {index.activeProjects.map((p) => (
              <li key={p.id}>
                <Link to={projectPath(p.id)} className="flex min-h-12 items-center gap-3 border-b border-line px-1">
                  <FolderIcon color={colorVar(p.color)} />
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {index.activeLabels.length > 0 ? (
        <>
          <h2 className="mb-1 mt-6 text-sm font-semibold text-muted">{t.nav.labels}</h2>
          <ul aria-label={t.nav.labels}>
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
          <h2 className="mb-1 mt-6 text-sm font-semibold text-muted">{t.nav.filters}</h2>
          <ul aria-label={t.nav.filters}>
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
