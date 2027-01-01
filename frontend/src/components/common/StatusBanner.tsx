import type { ReactNode } from 'react';
import { ArrowPathIcon, CheckCircleIcon, ExclamationTriangleIcon } from './Icons';

type StatusKind = 'success' | 'error' | 'loading' | 'empty';

export type StatusBannerState = {
  kind: StatusKind;
  title?: string;
  message?: string;
  action?: ReactNode;
};

const appearances: Record<StatusKind, string> = {
  success: 'border-ui-success bg-ui-success-surface py-4 text-ui-success',
  error: 'border-ui-error bg-ui-error-surface py-4 text-ui-error',
  loading: 'border-ui-border bg-ui-surface py-10 text-center text-ui-muted',
  empty: 'border-dashed border-ui-control-border bg-ui-surface py-10 text-center text-ui-muted',
};

const icons = {
  success: CheckCircleIcon,
  error: ExclamationTriangleIcon,
  loading: ArrowPathIcon,
  empty: null,
};

export function StatusBanner({ state }: { state: StatusBannerState | null }) {
  const Icon = state ? icons[state.kind] : null;
  const content = state && (
    <div className={`flex items-start gap-2 ${state.kind === 'loading' || state.kind === 'empty' ? 'justify-center' : ''}`}>
      {Icon && (
        <span aria-hidden="true" className="shrink-0">
          <Icon className={state.kind === 'loading' ? 'mt-0.5 size-ui-icon-sm motion-safe:animate-spin' : 'size-ui-icon'} />
        </span>
      )}
      <div className="min-w-0">
        {state.title && <p className="font-semibold">{state.title}</p>}
        {state.message && <p className={state.title ? 'mt-2' : undefined}>{state.message}</p>}
      </div>
    </div>
  );

  return (
    <div className={state ? `rounded-ui-card border px-4 font-ui text-ui-label [overflow-wrap:anywhere] sm:px-6 ${appearances[state.kind]}` : undefined}>
      <div role="status" aria-atomic="true">{state?.kind !== 'error' && content}</div>
      <div role="alert" aria-atomic="true">{state?.kind === 'error' && content}</div>
      {state?.action && <div className="mt-4">{state.action}</div>}
    </div>
  );
}
