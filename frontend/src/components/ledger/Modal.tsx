'use client';

import { useEffect, useRef } from 'react';

export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} onCancel={(event) => { event.preventDefault(); onClose(); }} aria-labelledby="ledger-modal-title"
    className="m-auto max-h-[calc(100dvh-2rem)] w-[min(94vw,580px)] overflow-hidden rounded-3xl bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-slate-950/50">
    <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4 sm:px-6 sm:py-5"><h2 id="ledger-modal-title" className="min-w-0 break-words text-lg font-bold sm:text-xl">{title}</h2><button type="button" onClick={onClose} aria-label="Close dialog" className="shrink-0 rounded-lg px-3 py-1 text-xl text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-700">×</button></div>
    <div className="max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain">{children}</div>
  </dialog>;
}
