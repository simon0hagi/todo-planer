/** Ziehen im Planer – folgt in Schritt 4. Bis dahin ohne Wirkung. */
import type { PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import type { Id } from '../../core/model';
import type { GridTarget, PlannerGeometry } from './logic/geometry';
import type { BlockUi, CandidateUi, PlannerState } from './logic/state';
import type { usePlannerActions } from './usePlannerActions';

export interface PlannerDrag {
  onRowPointerDown?: ((e: ReactPointerEvent<HTMLElement>, candidate: CandidateUi) => void) | undefined;
  onBlockPointerDown?: ((e: ReactPointerEvent<HTMLElement>, block: BlockUi, part: 'body' | 'resize') => void) | undefined;
  draggedTaskId: Id | null;
  draggedBlockId: Id | null;
  target: GridTarget | null;
  floating: ReactNode;
}

export function usePlannerDrag(args: {
  state: PlannerState;
  geometry: PlannerGeometry;
  scrollRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  actions: ReturnType<typeof usePlannerActions>;
}): PlannerDrag {
  void args;
  return { draggedTaskId: null, draggedBlockId: null, target: null, floating: null };
}
