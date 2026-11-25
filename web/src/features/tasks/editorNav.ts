/**
 * Der Aufgaben-Editor hängt an der Adresse (`?edit=<id>` bzw. `?edit=new&…`), damit die
 * Zurück-Taste ihn schließt.
 */
import { useMemo } from 'react';
import { goBackOr, navigate, useLocation, withParams } from '../../app/router';
import type { Id, LocalDate, Priority } from '../../core';

export interface NewTaskPrefill {
  projectId?: Id | null;
  sectionId?: Id | null;
  parentId?: Id | null;
  deadlineDate?: LocalDate | null;
  labelId?: Id | null;
  /** Aus einem Filter mit genau einer Priorität (AP15). */
  priority?: Priority | null;
}

export type EditorTarget = { mode: 'edit'; id: Id } | { mode: 'new'; prefill: NewTaskPrefill } | null;

export function editorTarget(params: URLSearchParams): EditorTarget {
  const edit = params.get('edit');
  if (edit === null || edit === '') return null;
  if (edit !== 'new') return { mode: 'edit', id: edit };
  return {
    mode: 'new',
    prefill: {
      projectId: params.get('project'),
      sectionId: params.get('section'),
      parentId: params.get('parent'),
      deadlineDate: params.get('date'),
      labelId: params.get('label'),
      priority: parsePriority(params.get('priority')),
    },
  };
}

function parsePriority(text: string | null): Priority | null {
  return text === '1' || text === '2' || text === '3' || text === '4' ? (Number(text) as Priority) : null;
}

export function useEditorNav() {
  const { path } = useLocation();
  return useMemo(
    () => ({
      /**
       * Öffnet den Editor. `selectTitle`: Titel markiert (Kopie, W9); `replace`: ersetzt einen schon
       * offenen Editor, damit „Zurück“ nicht zu ihm führt.
       */
      openTask: (id: Id, options: { selectTitle?: boolean; replace?: boolean | undefined } = {}) =>
        navigate(withParams(path, { edit: id, select: options.selectTitle ? 'title' : null }), { replace: options.replace === true }),
      openNew: (prefill: NewTaskPrefill = {}) =>
        navigate(
          withParams(path, {
            edit: 'new',
            project: prefill.projectId,
            section: prefill.sectionId,
            parent: prefill.parentId,
            date: prefill.deadlineDate,
            label: prefill.labelId,
            priority: prefill.priority ? String(prefill.priority) : null,
          }),
        ),
      close: () => goBackOr(path),
    }),
    [path],
  );
}
