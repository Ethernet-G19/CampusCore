'use client';

import { useRef, useState } from 'react';
import { createLedgerEntry, validateEntry } from '@/services/ledgerService';
import type { LedgerSelection } from '@/services/ledgerService';
import type { TransactionType } from '@/types/ledger';
import Modal from './Modal';

const input = 'mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-700 focus:ring-2 focus:ring-cyan-100';
export default function EntryModal({ selection, onClose, onCreated }: { selection: LedgerSelection; onClose: () => void; onCreated: () => void }) {
  const [type, setType] = useState<TransactionType>('INCOME');
  const [amount, setAmount] = useState(''); const [category, setCategory] = useState('');
  const [description, setDescription] = useState(''); const [date, setDate] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null); const [pending, setPending] = useState(false); const [error, setError] = useState('');
  const inFlight = useRef(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (inFlight.current) return;
    const request = { ...selection, type, amount:amount.trim(), category, description, transactionDate:date };
    const problem = validateEntry(request, receipt); if (problem) { setError(problem); return; }
    inFlight.current = true; setPending(true); setError('');
    try { await createLedgerEntry(request, receipt); onCreated(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The request could not be confirmed. Check the ledger before retrying.'); inFlight.current = false; setPending(false); }
  }
  return <Modal title="Add an entry" onClose={() => { if (!pending) onClose(); }}>
    <form onSubmit={submit} noValidate className="space-y-5 p-6">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <fieldset disabled={pending} className="space-y-5"><fieldset><legend className="text-sm font-semibold">Transaction type</legend><div className="mt-2 grid grid-cols-2 gap-3">{(['INCOME','EXPENSE'] as const).map(value => <label key={value} className={'flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-semibold transition-colors '+(type === value ? value === 'INCOME' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-rose-300 bg-rose-50 text-rose-800' : 'border-slate-200 text-slate-600')}><input className="accent-cyan-700" type="radio" name="type" checked={type === value} onChange={() => setType(value)} />{value === 'INCOME' ? 'Income' : 'Expense'}</label>)}</div></fieldset>
      <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">Amount<div className="mt-2 flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-cyan-700 focus-within:ring-2 focus-within:ring-cyan-100"><span className="pl-3 text-sm text-slate-500">LKR</span><input className="min-w-0 flex-1 rounded-xl bg-transparent px-3 py-2.5 text-sm outline-none" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required placeholder="0.00" aria-label="Amount in LKR" /></div><span className="mt-1 block text-xs font-normal text-slate-500">Positive amount, up to two decimal places.</span></label><label className="text-sm font-semibold">Transaction date<input className={input} type="date" required value={date} onChange={e => setDate(e.target.value)} /></label></div>
      <label className="block text-sm font-semibold">Category<input className={input} required maxLength={100} value={category} onChange={e => setCategory(e.target.value)} /></label>
      <label className="block text-sm font-semibold">Description<textarea className={input} required maxLength={10000} rows={3} value={description} onChange={e => setDescription(e.target.value)} /></label>
      <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600"><p className="font-semibold">{selection.scope === 'BATCH' ? 'Batch ledger' : 'Faculty ledger'}</p><p className="mt-1">{selection.scope === 'BATCH' ? selection.batchName : selection.facultyName}{selection.scope === 'BATCH' && selection.facultyName && <span className="text-slate-500"> · {selection.facultyName}</span>}</p></div>
      <label className="block text-sm font-semibold">Receipt <span className="font-normal text-slate-500">(optional)</span><input className={input+' file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-cyan-800'} type="file" accept="application/pdf,image/jpeg,image/png" onChange={e => setReceipt(e.target.files?.[0] ?? null)} /><span className="mt-1 block text-xs font-normal text-slate-500">PDF, JPEG or PNG, up to 10 MiB.</span></label></fieldset>
      <div className="flex justify-end gap-3 border-t border-slate-100 pt-4"><button type="button" disabled={pending} onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-semibold">Cancel</button><button disabled={pending} type="submit" className="rounded-xl bg-[#007E9B] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending ? 'Saving…' : 'Save entry'}</button></div>
    </form></Modal>;
}
