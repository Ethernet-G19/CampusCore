'use client';

import { cloneElement, useId, type AriaAttributes, type ReactElement } from 'react';

type ControlProps = Pick<AriaAttributes, 'aria-describedby' | 'aria-invalid'> & {
  id?: string;
  className?: string;
  required?: boolean;
};

type FieldProps = {
  label: string;
  hint?: string;
  error?: string;
  children: ReactElement<ControlProps, 'input' | 'select' | 'textarea'>;
};

export function Field({ label, hint, error, children }: FieldProps) {
  const generatedId = useId();
  const id = children.props.id || generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error && errorId, hint && hintId, children.props['aria-describedby']]
    .filter(Boolean).join(' ');

  return (
    <div className="min-w-0 space-y-2 font-ui">
      <label htmlFor={id} className="block text-ui-label font-semibold text-ui-ink">
        {label}
        {children.props.required && <span aria-hidden="true" className="ml-1 text-ui-muted">(required)</span>}
      </label>
      {cloneElement(children, {
        id,
        className: ['ui-field-control', 'ui-focus', children.props.className].filter(Boolean).join(' '),
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : children.props['aria-invalid'],
      })}
      {error && <p id={errorId} className="break-words text-ui-label text-ui-error">{error}</p>}
      {hint && <p id={hintId} className="break-words text-ui-label text-ui-muted">{hint}</p>}
    </div>
  );
}
