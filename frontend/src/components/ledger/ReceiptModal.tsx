'use client';

import { useEffect, useState } from 'react';
import type { LedgerEntry } from '@/types/ledger';
import type { LedgerSelection } from '@/services/ledgerService';
import { fetchLedgerReceipt } from '@/services/ledgerService';
import Modal from './Modal';

type State = { status:'loading' } | { status:'error'; message:string } | { status:'ready'; url:string; type:string };
export default function ReceiptModal({ entry, selection, onClose }: { entry: LedgerEntry; selection: LedgerSelection; onClose: () => void }) {
  const [state, setState] = useState<State>({status:'loading'});
  useEffect(() => {
    const controller = new AbortController(); let active = true; let url: string | undefined;
    fetchLedgerReceipt(selection, entry.id, controller.signal).then(blob => {
      if (!active) return; url = URL.createObjectURL(blob); setState({status:'ready', url, type:blob.type});
    }).catch((cause: unknown) => { if (active) setState({status:'error', message:cause instanceof Error ? cause.message : 'Unable to load receipt.'}); });
    return () => { active = false; controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [entry.id, selection]);
  return <Modal title="Receipt" onClose={onClose}><div className="p-6">
    {state.status === 'loading' ? <p role="status" className="text-sm text-slate-500">Loading receipt…</p> : state.status === 'error' ? <p role="alert" className="text-sm text-red-700">{state.message}</p> : <><p className="mb-3 text-sm text-slate-600">Receipt for {entry.category} · {selection.scope === 'BATCH' ? selection.batchName : selection.facultyName}</p>{state.type === 'application/pdf' ? <iframe title="Receipt PDF" sandbox="" src={state.url} className="h-[min(55dvh,520px)] w-full rounded-xl border border-slate-200" /> : <iframe title="Receipt image" sandbox="" src={state.url} className="h-[min(55dvh,520px)] w-full rounded-xl border border-slate-200" />}<a href={state.url} download="receipt" className="mt-4 inline-block text-sm font-semibold text-cyan-800 underline">Download receipt</a></>}
    <div><button type="button" onClick={onClose} className="mt-6 rounded-xl bg-[#172D49] px-5 py-3 text-sm font-semibold text-white">Close</button></div>
  </div></Modal>;
}
