/** Dialoge „Als Vorlage speichern“ und „Aus Vorlage anlegen“ (O15). */
import { useId, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { isReadableTemplate, templateFromProject, type DataSnapshot, type Id, type Project, type Template } from '../../core';
import { Modal } from '../../app/ui/Modal';
import { useLanguage, useT } from '../../app/i18n';
import { btnPrimary, btnSecondary, errorText, hint, input, label as labelClass } from '../../app/ui/styles';
import { formatKib, RECORD_SAVE_LIMIT_BYTES, RECORD_WARN_BYTES } from '../tasks/editor/validation';
import { describeTemplate, estimateTemplateBytes, templateNameError } from './templates';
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
  const t = useT();
  const lang = useLanguage();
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
  const sizeText = sizeOver ? t.templates.sizeOver(formatKib(bytes, lang)) : t.templates.sizeWarning(formatKib(bytes, lang));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!content) return onClose();
    const nameErr = templateNameError(name, false, t);
    if (nameErr) return setError(nameErr);
    if (sizeOver) {
      nameRef.current?.focus();
      return;
    }
    if (await actions.saveFromContent(name, content)) onClose();
  };

  return (
    <Modal title={t.projects.saveAsTemplate} onClose={onClose} initialFocus={nameRef}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        <NameField
          id={nameId}
          label={t.templates.templateName}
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
          <p>{content ? t.templates.contains(describeTemplate(content, t)) : t.projects.projectGone}</p>
          <p className={hint}>{t.templates.hint}</p>
        </div>
        {sizeWarning ? (
          <p id={sizeId} className={sizeOver ? errorText : 'text-sm'} role={sizeOver ? 'alert' : undefined}>
            {sizeText}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="submit" className={btnPrimary} aria-disabled={sizeOver || !content}>
            {t.common.save}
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
  const t = useT();
  const [templateId, setTemplateId] = useState<Id | undefined>(
    templates.find((x) => x.id === initialTemplateId)?.id ?? templates[0]?.id,
  );
  const selected = templates.find((x) => x.id === templateId);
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
    const nameErr = templateNameError(name, true, t);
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
    <Modal title={t.templates.newFromTitle} onClose={onClose} initialFocus={selectRef}>
      {templates.length === 0 ? (
        <div className="flex flex-col gap-4">
          <p>{t.templates.noneYetDialog}</p>
          <div className="flex justify-end">
            <button type="button" className={btnSecondary} onClick={onClose}>
              {t.common.close}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
          <div>
            <label htmlFor={selectId} className={labelClass}>
              {t.templates.template}
            </label>
            <select
              ref={selectRef}
              id={selectId}
              className={`${input} mt-1`}
              value={templateId}
              aria-describedby={infoId}
              aria-invalid={!readable}
              onChange={(e) => {
                const next = templates.find((x) => x.id === e.target.value);
                setTemplateId(next?.id);
                if (!nameEdited && next) setName(next.name);
              }}
            >
              {templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <p id={infoId} className={`mt-1 ${readable ? 'text-sm text-muted' : errorText}`} role={readable ? undefined : 'alert'}>
              {selected ? (readable ? describeTemplate(selected.content, t) : t.templates.unreadable) : null}
            </p>
          </div>
          <NameField
            id={nameId}
            label={t.templates.projectName}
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
              {t.common.cancel}
            </button>
            <button type="submit" className={btnPrimary} aria-disabled={!readable || busy}>
              {t.common.create}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
