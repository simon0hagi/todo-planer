/** Kleine Dialoge: Name (+ Farbe) bearbeiten, Rückfrage. */
import { useId, useRef, useState, type FormEvent } from 'react';
import { COLOR_KEYS } from '../../core';
import { Modal } from '../../app/ui/Modal';
import { btnDanger, btnGhost, btnPrimary, btnSecondary, errorText, input, label as labelClass } from '../../app/ui/styles';
import { COLOR_NAMES, colorVar } from '../tasks/taskIndex';
import { codePointLength } from '../tasks/editor/validation';

interface NameColorDialogProps {
  title: string;
  submitLabel: string;
  initialName: string;
  /** `undefined` → ohne Farbauswahl (Abschnitte). */
  initialColor?: string;
  maxLength: number;
  onSubmit: (name: string, color: string) => void;
  onClose: () => void;
  /** Zusätzliche Schaltfläche links in der Fußzeile (z. B. „Aus Vorlage …“); schließt den Dialog. */
  extraAction?: { label: string; onSelect: () => void } | undefined;
}

export function NameColorDialog({
  title,
  submitLabel,
  initialName,
  initialColor,
  maxLength,
  onSubmit,
  onClose,
  extraAction,
}: NameColorDialogProps) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor ?? 'gray');
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const errorId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const len = codePointLength(trimmed);
    if (len === 0) return setError('Gib einen Namen ein.');
    if (len > maxLength) return setError(`Der Name darf höchstens ${maxLength} Zeichen lang sein.`);
    onSubmit(trimmed, color);
    onClose();
  };

  return (
    <Modal title={title} onClose={onClose} initialFocus={nameRef}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div>
          <label htmlFor={nameId} className={labelClass}>
            Name
          </label>
          <input
            ref={nameRef}
            id={nameId}
            className={`${input} mt-1`}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            aria-invalid={error !== null}
            aria-describedby={error ? errorId : undefined}
          />
          {error ? (
            <p id={errorId} className={`${errorText} mt-1`}>
              {error}
            </p>
          ) : null}
        </div>
        {initialColor !== undefined ? <ColorPicker value={color} onChange={setColor} /> : null}
        <div className="flex flex-wrap justify-end gap-2">
          {extraAction ? (
            <button
              type="button"
              className={`${btnGhost} mr-auto text-accent`}
              onClick={() => {
                onClose();
                extraAction.onSelect();
              }}
            >
              {extraAction.label}
            </button>
          ) : null}
          <button type="button" className={btnSecondary} onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" className={btnPrimary}>
            {submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  return (
    <fieldset>
      <legend className={labelClass}>Farbe</legend>
      <div className="mt-1 flex flex-wrap gap-1">
        {COLOR_KEYS.map((key) => (
          <label
            key={key}
            className={`inline-flex size-10 cursor-pointer items-center justify-center rounded-full border-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${value === key ? 'border-text' : 'border-transparent'}`}
            title={COLOR_NAMES[key]}
          >
            <input
              type="radio"
              name="color"
              value={key}
              checked={value === key}
              onChange={() => onChange(key)}
              className="sr-only"
            />
            <span className="size-6 rounded-full" style={{ backgroundColor: colorVar(key) }} aria-hidden="true" />
            <span className="sr-only">{COLOR_NAMES[key]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      title={title}
      onClose={onClose}
      initialFocus={cancelRef}
      footer={
        <>
          <button ref={cancelRef} type="button" className={btnSecondary} onClick={onClose}>
            Abbrechen
          </button>
          <button
            type="button"
            className={btnDanger}
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p>{text}</p>
    </Modal>
  );
}
