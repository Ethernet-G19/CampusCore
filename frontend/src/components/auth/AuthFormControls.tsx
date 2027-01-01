import React from 'react';

// Auth-local controls; shared design-system adoption is coordinated through #58.
export const authInputClassName = 'w-full min-w-0 rounded-xl border border-slate-500 bg-[#f8fafc] px-4 py-3 text-base text-slate-900 placeholder:text-slate-600 focus:border-[#007E9B] focus:bg-white focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-[#007E9B] aria-[invalid=true]:border-red-700';
export const authSubmitClassName = 'w-full rounded-xl bg-[#007E9B] px-4 py-3.5 font-semibold text-white transition-colors hover:bg-[#006677] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007E9B] disabled:cursor-wait disabled:bg-[#006677]';

export function PasswordVisibilityButton({ shown, onToggle, controls, plural = false }: {
  shown: boolean;
  onToggle: () => void;
  controls: string;
  plural?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={`${shown ? 'Hide' : 'Show'} ${plural ? 'passwords' : 'password'}`}
      aria-pressed={shown}
      aria-controls={controls}
      onClick={onToggle}
      className="absolute inset-y-0 right-0 flex min-h-11 min-w-14 items-center justify-center rounded-xl px-3 text-sm font-semibold text-slate-600 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007E9B]"
    >
      {shown ? 'Hide' : 'Show'}
    </button>
  );
}

export function AuthFeedback({ error, status, errorId, errorRef, statusRef }: {
  error?: string;
  status?: string;
  errorId: string;
  errorRef?: React.Ref<HTMLDivElement>;
  statusRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <>
      {error && (
        <div id={errorId} ref={errorRef} role="alert" tabIndex={-1} className="mb-5 rounded-xl border border-red-700 bg-red-50 p-3 text-sm font-medium text-red-700 outline-offset-2">
          {error}
        </div>
      )}
      <div ref={statusRef} role="status" aria-atomic="true" tabIndex={-1} className={status ? 'mb-5 rounded-xl border border-[#007E9B] bg-[#ddf3f3] p-3 text-sm font-medium text-[#005565] outline-offset-2' : 'sr-only'}>
        {status}
      </div>
    </>
  );
}
