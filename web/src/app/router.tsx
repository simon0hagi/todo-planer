/**
 * Kleiner Hash-Router (ohne Bibliothek): Adressen wie `#/project/<id>?edit=new`.
 * Hash statt Pfad, damit die Seite auf jedem statischen Hosting ohne Umleitungsregeln läuft.
 * Die Zurück-Taste des Browsers funktioniert, weil jede Navigation einen Verlaufseintrag anlegt.
 */
import { useMemo, useSyncExternalStore, type AnchorHTMLAttributes, type ReactNode } from 'react';

export type Route =
  | { name: 'today' }
  | { name: 'inbox' }
  | { name: 'upcoming' }
  | { name: 'planner' }
  | { name: 'search' }
  | { name: 'projects' }
  | { name: 'labels' }
  | { name: 'filters' }
  | { name: 'completed' }
  | { name: 'trash' }
  | { name: 'settings' }
  | { name: 'more' }
  | { name: 'project'; id: string }
  | { name: 'label'; id: string }
  | { name: 'filter'; id: string }
  | { name: 'notFound' };

export interface AppLocation {
  /** Pfad ohne `#`, z. B. `/project/abc`. */
  path: string;
  params: URLSearchParams;
  route: Route;
}

const SIMPLE: Record<string, Route> = {
  '/today': { name: 'today' },
  '/inbox': { name: 'inbox' },
  '/upcoming': { name: 'upcoming' },
  '/planner': { name: 'planner' },
  '/search': { name: 'search' },
  '/projects': { name: 'projects' },
  '/labels': { name: 'labels' },
  '/filters': { name: 'filters' },
  '/completed': { name: 'completed' },
  '/trash': { name: 'trash' },
  '/settings': { name: 'settings' },
  '/more': { name: 'more' },
};

export function parseRoute(path: string): Route {
  if (path === '' || path === '/') return { name: 'today' };
  const simple = SIMPLE[path];
  if (simple) return simple;
  const match = /^\/(project|label|filter)\/([^/]+)$/.exec(path);
  if (match) {
    let id = match[2] as string;
    try {
      id = decodeURIComponent(id);
    } catch {
      return { name: 'notFound' };
    }
    const kind = match[1] as 'project' | 'label' | 'filter';
    return { name: kind, id };
  }
  return { name: 'notFound' };
}

export function parseHash(hash: string): AppLocation {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const q = raw.indexOf('?');
  const path = q === -1 ? raw : raw.slice(0, q);
  const params = new URLSearchParams(q === -1 ? '' : raw.slice(q + 1));
  return { path: path || '/today', params, route: parseRoute(path) };
}

export function projectPath(id: string): string {
  return `/project/${encodeURIComponent(id)}`;
}

export function labelPath(id: string): string {
  return `/label/${encodeURIComponent(id)}`;
}

export function filterPath(id: string): string {
  return `/filter/${encodeURIComponent(id)}`;
}

/** Pfad mit Abfrageteil; leere Werte entfallen. */
export function withParams(path: string, params: Record<string, string | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') search.set(k, v);
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}

function notify(): void {
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

interface HistoryState {
  /** Von der App selbst angelegter Eintrag (dann darf „Schließen“ zurückgehen). */
  inApp?: boolean;
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const hash = `#${to}`;
  if (window.location.hash === hash) return;
  const state: HistoryState = { inApp: true };
  if (options.replace) window.history.replaceState(window.history.state as unknown, '', hash);
  else window.history.pushState(state, '', hash);
  notify();
}

/** Zurück, wenn der vorige Eintrag aus der App stammt; sonst zur Ausweichadresse ersetzen. */
export function goBackOr(fallback: string): void {
  const state = window.history.state as HistoryState | null;
  if (state?.inApp) window.history.back();
  else navigate(fallback, { replace: true });
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  window.addEventListener('popstate', listener);
  return () => {
    window.removeEventListener('hashchange', listener);
    window.removeEventListener('popstate', listener);
  };
}

const getHash = () => window.location.hash;

export function useLocation(): AppLocation {
  const hash = useSyncExternalStore(subscribe, getHash, () => '');
  return useMemo(() => parseHash(hash), [hash]);
}

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  children: ReactNode;
}

export function Link({ to, children, onClick, ...rest }: LinkProps) {
  return (
    <a
      href={`#${to}`}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
