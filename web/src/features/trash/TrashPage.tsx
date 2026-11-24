/**
 * Papierkorb (O18, UI-LEITFADEN „Vorgaben für AP20“): gelöschte Aufgaben und Projekte der letzten
 * 30 Tage, die neuesten zuerst, seitenweise wie „Erledigt“. „Wiederherstellen“ holt die ganze
 * Gruppe zurück (ein Rückgängig-Schritt), „Endgültig löschen“ und „Papierkorb leeren“ machen nach
 * Rückfrage Grabsteine daraus (ohne Rückgängig). Gelöschtes ist nur lesbar, kein Editor.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { deletionGroup, type Id, type LocalDate } from '../../core';
import { nowInstant, useClock, useRepository, useToday } from '../../app/data/context';
import { useWriter } from '../../app/undo';
import { Icon } from '../../app/ui/Icon';
import { btnSecondary } from '../../app/ui/styles';
import { PageHeader } from '../shared/PageHeader';
import { ConfirmDialog } from '../projects/dialogs';
import { colorVar, useTaskIndex } from '../tasks/taskIndex';
import {
  PAGE_SIZE,
  TRASH_EMPTY,
  TRASH_HINT,
  confirmEmptyText,
  confirmPurgeText,
  countText,
  deletedText,
  purgeRefs,
  restorePlan,
  trashRows,
  type TrashRow,
} from './logic';

const PRELOAD_MARGIN = '0px 0px 600px 0px';
const PURGE_FAILED = 'Endgültig löschen hat nicht geklappt. Versuch es noch einmal.';

type Pending = { kind: 'one'; row: TrashRow } | { kind: 'all'; ids: Id[] };

export function TrashPage() {
  const index = useTaskIndex();
  const clock = useClock();
  const today = useToday();
  const repo = useRepository();
  const writer = useWriter();
  const [pages, setPages] = useState(1);
  const [pending, setPending] = useState<Pending | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  // Neu berechnet bei jeder Datenänderung (auch nach dem Abgleich).
  const rows = useMemo(() => trashRows(index.snapshot, nowInstant(clock)), [index, clock]);
  const shown = rows.slice(0, pages * PAGE_SIZE);
  const hasMore = rows.length > shown.length;

  const sentinel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!hasMore || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((r) => r.isIntersecting)) setPages((p) => p + 1);
      },
      { rootMargin: PRELOAD_MARGIN },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, shown.length]);

  const restore = (row: TrashRow) => {
    const { changes, message } = restorePlan(repo.getSnapshot(), row.entry.id);
    void writer.write(changes, message);
  };

  const purge = async (ids: Id[], done: string) => {
    const snapshot = repo.getSnapshot();
    const refs = ids.length === 1 ? deletionGroup(snapshot, ids[0] as Id) : purgeRefs(snapshot, ids);
    try {
      await repo.writeTombstones(refs);
      writer.notify(done);
    } catch {
      writer.notify(PURGE_FAILED);
    }
    // Die Zeile ist weg; der Fokus bleibt auf der Seite statt im Leeren.
    headingRef.current?.focus();
  };

  const confirm = () => {
    if (!pending) return;
    if (pending.kind === 'one') void purge([pending.row.entry.id], 'Endgültig gelöscht');
    else void purge(pending.ids, 'Papierkorb geleert');
  };

  return (
    <>
      <PageHeader title={<span ref={headingRef} tabIndex={-1} className="outline-none">Papierkorb</span>} docTitle="Papierkorb">
        {rows.length > 0 ? (
          <button type="button" className={btnSecondary} onClick={() => setPending({ kind: 'all', ids: rows.map((r) => r.entry.id) })}>
            <Icon name="trash" size={18} />
            Papierkorb leeren
          </button>
        ) : null}
      </PageHeader>
      <p className="mb-4 text-sm text-muted">{TRASH_HINT}</p>
      <p className="sr-only" role="status">
        {rows.length === 1 ? '1 Eintrag' : `${rows.length} Einträge`}
      </p>
      {rows.length === 0 ? <p className="py-10 text-center text-muted">{TRASH_EMPTY}</p> : null}
      {shown.length > 0 ? (
        <ul aria-label="Papierkorb">
          {shown.map((row) => (
            <li key={`${row.entry.kind}:${row.entry.id}`} className="border-b border-line last:border-b-0">
              <TrashRowView row={row} today={today} zone={clock.zone} onRestore={() => restore(row)} onPurge={() => setPending({ kind: 'one', row })} />
            </li>
          ))}
        </ul>
      ) : null}
      {hasMore ? (
        <div className="mt-4 flex justify-center">
          <div ref={sentinel} aria-hidden="true" />
          <button type="button" className={btnSecondary} onClick={() => setPages((p) => p + 1)}>
            Mehr laden
            <span className="sr-only">{`, ${shown.length} von ${rows.length} angezeigt`}</span>
          </button>
        </div>
      ) : null}
      {pending ? (
        <ConfirmDialog
          title={pending.kind === 'one' ? 'Endgültig löschen' : 'Papierkorb leeren'}
          text={pending.kind === 'one' ? confirmPurgeText(pending.row.title) : confirmEmptyText(pending.ids.length)}
          confirmLabel="Endgültig löschen"
          onConfirm={confirm}
          onClose={() => setPending(null)}
        />
      ) : null}
    </>
  );
}

function TrashRowView({
  row,
  today,
  zone,
  onRestore,
  onPurge,
}: {
  row: TrashRow;
  today: LocalDate;
  zone: string;
  onRestore: () => void;
  onPurge: () => void;
}) {
  const isProject = row.entry.kind === 'project';
  const when = deletedText(row.entry.deletedAt, today, zone);
  return (
    <div data-trash-id={row.entry.id} className="flex flex-wrap items-start gap-x-2 gap-y-1 py-2">
      <span className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center text-muted" aria-hidden="true">
        {isProject ? (
          <span className="text-lg" style={{ color: colorVar(row.color ?? 'gray') }}>
            ●
          </span>
        ) : (
          <span className="inline-block size-5 rounded-full border-2 border-current" />
        )}
      </span>
      <div className="min-w-0 flex-1 py-2">
        <span className="block break-words text-base text-muted line-through">
          <span className="sr-only">{isProject ? 'Projekt: ' : 'Aufgabe: '}</span>
          {row.title}
        </span>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted">
          {isProject ? (
            <span>{countText(row.count, 'Aufgabe', 'Aufgaben')}</span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1">
                {row.projectName !== null ? (
                  <>
                    <span className="sr-only">Projekt</span>
                    {row.projectName}
                  </>
                ) : (
                  <>
                    <Icon name="inbox" size={14} />
                    Eingang
                  </>
                )}
              </span>
              {row.parentTitle !== null ? <span className="break-words">in: {row.parentTitle}</span> : null}
              {row.count > 0 ? <span>{`mit ${countText(row.count, 'Unteraufgabe', 'Unteraufgaben')}`}</span> : null}
            </>
          )}
          <span>{when}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1 self-center">
        <button type="button" className="min-h-10 rounded-lg px-3 text-sm font-semibold text-accent hover:bg-bg" aria-label={`Wiederherstellen: ${row.title}`} onClick={onRestore}>
          Wiederherstellen
        </button>
        <button type="button" className="min-h-10 rounded-lg px-3 text-sm text-danger hover:bg-bg" aria-label={`Endgültig löschen: ${row.title}`} onClick={onPurge}>
          Endgültig löschen
        </button>
      </div>
    </div>
  );
}
