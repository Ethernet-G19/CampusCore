'use client';

import { useRef, useState } from 'react';
import type { LedgerEntry } from '@/types/ledger';
import type { LedgerSelection } from '@/services/ledgerService';
import { reverseLedgerEntry } from '@/services/ledgerService';
import Modal from './Modal';

export default function ReversalModal({ entry, selection, onClose, onReversed }: { entry: LedgerEntry; selection: LedgerSelection; onClose: () => void; onReversed: () => void }) {
  const [reason, setReason] = useState(''); const [pending, setPending] = useState(false); const [error, setError] = useState(''); const inFlight = useRef(false);
  async function submit(event: React.FormEvent) { event.preventDefault(); if (inFlight.current) return; inFlight.current = true; setPending(true); setError('');
    try { await reverseLedgerEntry(selection, entry.id, reason); onReversed(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The request could not be confirmed. Check the ledger before retrying.'); inFlight.current = false; setPending(false); }
  }
  return <Modal title="Reverse transaction" onClose={() => { if (!pending) onClose(); }}><form onSubmit={submit} className="space-y-5 p-6">
    <p className="text-sm leading-6 text-slate-600">A reversal creates an opposite entry for <strong className="text-slate-800">LKR {entry.amount}</strong>. The original record stays in the ledger.</p>
    <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600"><p className="font-semibold">{selection.scope === 'BATCH' ? selection.batchName : selection.facultyName}</p><p className="mt-1">{entry.category} · {entry.transactionDate}</p></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <label className="block text-sm font-semibold">Reason <span className="font-normal text-slate-500">(optional)</span><textarea disabled={pending} maxLength={1000} rows={3} value={reason} onChange={e => setReason(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-cyan-700" /></label>
    <div className="flex justify-end gap-3"><button type="button" disabled={pending} onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={pending} className="rounded-xl bg-[#007E9B] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending ? 'Reversing…' : 'Confirm reversal'}</button></div>
  </form></Modal>;
}
