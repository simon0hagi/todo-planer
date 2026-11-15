/**
 * Der Aufgaben-Editor hängt an der Adresse (`?edit=<id>` bzw. `?edit=new&…`), damit die
 * Zurück-Taste ihn schließt.
 */
import { useMemo } from 'react';
import { goBackOr, navigate, useLocation, withParams } from '../../app/router';
import type { Id, LocalDate } from '../../core';

export interface NewTaskPrefill {
  projectId?: Id | null;
  sectionId?: Id | null;
  parentId?: Id | null;
  deadlineDate?: LocalDate | null;
  labelId?: Id | null;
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
    },
  };
}

export function useEditorNav() {
  const { path } = useLocation();
  return useMemo(
    () => ({
      openTask: (id: Id) => navigate(withParams(path, { edit: id })),
      openNew: (prefill: NewTaskPrefill = {}) =>
        navigate(
          withParams(path, {
            edit: 'new',
            project: prefill.projectId,
            section: prefill.sectionId,
            parent: prefill.parentId,
            date: prefill.deadlineDate,
            label: prefill.labelId,
          }),
        ),
      close: () => goBackOr(path),
    }),
    [path],
  );
}
