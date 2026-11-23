/** Dialoge „Als Vorlage speichern“ und „Aus Vorlage anlegen“ (O15). */
import { useId, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { isReadableTemplate, templateFromProject, type DataSnapshot, type Id, type Project, type Template } from '../../core';
import { Modal } from '../../app/ui/Modal';
import { btnPrimary, btnSecondary, errorText, hint, input, label as labelClass } from '../../app/ui/styles';
import { formatKib, RECORD_SAVE_LIMIT_BYTES, RECORD_WARN_BYTES } from '../tasks/editor/validation';
import {
  describeTemplate,
  estimateTemplateBytes,
  TEMPLATE_HINT,
  templateNameError,
  UNREADABLE_TEMPLATE,
} from './templates';
import { useTemplateActions } from './useTemplateActions';

function NameField({
  id,
  label,
  value,
  error,
  errorId,
  describedBy,
  inputRef,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error: string | null;
  errorId: string;
  describedBy?: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (v: string) => void;
}) {
  const ids = [error ? errorId : null, describedBy ?? null].filter(Boolean).join(' ');
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        className={`${input} mt-1`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error !== null}
        aria-describedby={ids || undefined}
      />
      {error ? (
        <p id={errorId} className={`${errorText} mt-1`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Speichert die Struktur des Projekts als Vorlage. Der Inhalt wird beim Öffnen festgehalten. */
export function SaveTemplateDialog({ project, snapshot, onClose }: { project: Project; snapshot: DataSnapshot; onClose: () => void }) {
  const actions = useTemplateActions();
  const content = useMemo(() => templateFromProject(snapshot, project.id), [snapshot, project.id]);
  const [name, setName] = useState(project.name);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const errorId = useId();
  const infoId = useId();
  const sizeId = useId();

  const bytes = content ? estimateTemplateBytes(name, content) : 0;
  const sizeOver = bytes > RECORD_SAVE_LIMIT_BYTES;
  const sizeWarning = bytes >= RECORD_WARN_BYTES;
  const sizeText = sizeOver
    ? `Die Vorlage ist mit ${formatKib(bytes)} KiB zu groß zum Speichern (höchstens 32 KiB). Kürz lange Beschreibungen im Projekt.`
    : `Die Vorlage belegt ${formatKib(bytes)} von 32 KiB. Wird sie größer, lässt sie sich nicht mehr speichern. Sonderzeichen und Emojis zählen mehrfach.`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!content) return onClose();
    const nameErr = templateNameError(name);
    if (nameErr) return setError(nameErr);
    if (sizeOver) {
      nameRef.current?.focus();
      return;
    }
    if (await actions.saveFromContent(name, content)) onClose();
  };

  return (
    <Modal title="Als Vorlage speichern" onClose={onClose} initialFocus={nameRef}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        <NameField
          id={nameId}
          label="Name der Vorlage"
          value={name}
          error={error}
          errorId={errorId}
          describedBy={[infoId, sizeWarning ? sizeId : ''].filter(Boolean).join(' ')}
          inputRef={nameRef}
          onChange={(v) => {
            setName(v);
            setError(null);
          }}
        />
        <div id={infoId} className="flex flex-col gap-1 text-sm">
          <p>{content ? `Enthält ${describeTemplate(content)}.` : 'Dieses Projekt gibt es nicht mehr.'}</p>
          <p className={hint}>{TEMPLATE_HINT}</p>
        </div>
        {sizeWarning ? (
          <p id={sizeId} className={sizeOver ? errorText : 'text-sm'} role={sizeOver ? 'alert' : undefined}>
            {sizeText}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" className={btnPrimary} aria-disabled={sizeOver || !content}>
            Speichern
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Wählt eine Vorlage und legt daraus ein neues Projekt an. */
export function NewFromTemplateDialog({
  templates,
  initialTemplateId,
  onCreated,
  onClose,
}: {
  /** Nicht gelöschte Vorlagen in Anzeige-Reihenfolge. */
  templates: readonly Template[];
  initialTemplateId?: Id | undefined;
  onCreated: (projectId: Id) => void;
  onClose: () => void;
}) {
  const actions = useTemplateActions();
  const [templateId, setTemplateId] = useState<Id | undefined>(
    templates.find((t) => t.id === initialTemplateId)?.id ?? templates[0]?.id,
  );
  const selected = templates.find((t) => t.id === templateId);
  const [name, setName] = useState(selected?.name ?? '');
  const [nameEdited, setNameEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const selectId = useId();
  const infoId = useId();
  const nameId = useId();
  const errorId = useId();
  const readable = selected ? isReadableTemplate(selected.content) : false;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || busy) return;
    if (!readable) {
      selectRef.current?.focus();
      return;
    }
    const nameErr = templateNameError(name, 'Projektnamen');
    if (nameErr) {
      setError(nameErr);
      nameRef.current?.focus();
      return;
    }
    setBusy(true);
    const id = await actions.createProject(selected, name);
    setBusy(false);
    if (id) {
      onClose();
      onCreated(id);
    }
  };

  return (
    <Modal title="Aus Vorlage anlegen" onClose={onClose} initialFocus={selectRef}>
      {templates.length === 0 ? (
        <div className="flex flex-col gap-4">
          <p>Noch keine Vorlagen. Speichere ein Projekt über sein Menü mit „Als Vorlage speichern“.</p>
          <div className="flex justify-end">
            <button type="button" className={btnSecondary} onClick={onClose}>
              Schließen
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
          <div>
            <label htmlFor={selectId} className={labelClass}>
              Vorlage
            </label>
            <select
              ref={selectRef}
              id={selectId}
              className={`${input} mt-1`}
              value={templateId}
              aria-describedby={infoId}
              aria-invalid={!readable}
              onChange={(e) => {
                const next = templates.find((t) => t.id === e.target.value);
                setTemplateId(next?.id);
                if (!nameEdited && next) setName(next.name);
              }}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p id={infoId} className={`mt-1 ${readable ? 'text-sm text-muted' : errorText}`} role={readable ? undefined : 'alert'}>
              {selected ? (readable ? describeTemplate(selected.content) : UNREADABLE_TEMPLATE) : null}
            </p>
          </div>
          <NameField
            id={nameId}
            label="Projektname"
            value={name}
            error={error}
            errorId={errorId}
            inputRef={nameRef}
            onChange={(v) => {
              setName(v);
              setNameEdited(true);
              setError(null);
            }}
          />
          <div className="flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={onClose}>
              Abbrechen
            </button>
            <button type="submit" className={btnPrimary} aria-disabled={!readable || busy}>
              Anlegen
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
