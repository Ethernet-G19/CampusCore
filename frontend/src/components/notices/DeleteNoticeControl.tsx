'use client';

import { useEffect, useRef, useState } from 'react';
import type { NoticeResponseDto } from '@/types/notice';
import { ApiError } from '@/services/api';

export default function DeleteNoticeControl({ notice, onDelete }: {
  notice: NoticeResponseDto;
  onDelete: (notice: NoticeResponseDto) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const deleteButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
  }, [confirming]);

  function cancel() {
    setConfirming(false); setError('');
    requestAnimationFrame(() => deleteButton.current?.focus());
  }

  async function confirmDelete() {
    setBusy(true); setError('');
    try {
      await onDelete(notice);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not delete this notice. Please try again.');
      setBusy(false);
    }
  }

  if (!confirming) {
    return (
      <div className="mt-3 flex justify-end">
        <button ref={deleteButton} type="button" onClick={() => setConfirming(true)}
          className="min-h-11 rounded-xl px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600">
          Delete notice
        </button>
      </div>
    );
  }

  return (
    <div role="group" aria-label="Confirm notice deletion" className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-4">
      <p className="text-sm font-semibold text-red-900">Delete this notice?</p>
      <p className="mt-1 text-xs leading-6 text-red-800">
        {notice.authorName ? `Written by ${notice.authorName}. ` : ''}{notice.poll ? 'The poll and all its votes will be removed too. ' : ''}Deletion is permanent. This cannot be undone.
      </p>
      {error && <p role="alert" className="mt-2 text-xs text-red-900">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button ref={cancelButton} type="button" disabled={busy} onClick={cancel}
          className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#172D49] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60">
          Cancel
        </button>
        <button type="button" disabled={busy} onClick={confirmDelete}
          className="min-h-11 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-60">
          {busy ? 'Deleting...' : 'Yes, delete'}
        </button>
      </div>
    </div>
  );
}