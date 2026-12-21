'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApiError } from '@/services/api';
import { getLedgerContext, getLedgerEntries, getLedgerSummary } from '@/services/ledgerService';
import type { LedgerSelection, LedgerPage, LedgerSummary } from '@/services/ledgerService';
import type { LedgerContext } from '@/types/ledger-context';
import type { LedgerEntry, LedgerRole, LedgerScope, TransactionType } from '@/types/ledger';
import EntryModal from './EntryModal';
import ReversalModal from './ReversalModal';
import ReceiptModal from './ReceiptModal';

const field = 'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 focus:border-cyan-700 focus:outline-none focus:ring-2 focus:ring-cyan-100';
const button = 'rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-40';
type View = { status:'idle' } | { status:'loading' } | { status:'error'; message:string; code:number } | { status:'ready'; page:LedgerPage; summary:LedgerSummary };
type ContextView = { status:'loading' } | { status:'error'; message:string } | { status:'ready'; context:LedgerContext };
const lkr = (value?:string) => value === undefined ? '—' : 'LKR ' + value;

function SummaryGlyph({ kind }: { kind:'income'|'expense'|'balance' }) {
  const path = kind === 'income' ? 'M12 19V5m0 0L6 11m6-6 6 6' : kind === 'expense' ? 'M12 5v14m0 0 6-6m-6 6-6-6' : 'M4 7h16M4 12h16M4 17h16';
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5"><path strokeLinecap="round" strokeLinejoin="round" d={path}/></svg>;
}

export default function LedgerDashboardImproved({ role }: { role: LedgerRole }) {
  const [contextView, setContextView] = useState<ContextView>({ status:'loading' });
  const [scope, setScope] = useState<LedgerScope>(role === 'FACULTY_ADMIN' ? 'FACULTY' : 'BATCH');
  const [batchId, setBatchId] = useState('');
  const [selection, setSelection] = useState<LedgerSelection | null>(null);
  const [type, setType] = useState<'' | TransactionType>('');
  const [category, setCategory] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [view, setView] = useState<View>({ status:'idle' });
  const [adding, setAdding] = useState(false);
  const [reversing, setReversing] = useState<LedgerEntry | null>(null);
  const [receipt, setReceipt] = useState<LedgerEntry | null>(null);
  const [notice, setNotice] = useState('');
  const dateError = !!startDate && !!endDate && startDate > endDate;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setContextView({ status:'loading' });
    getLedgerContext(role, controller.signal).then(context => {
      if (!active) return;
      setContextView({ status:'ready', context });
      const initialScope = context.role === 'FACULTY_ADMIN' ? 'FACULTY' : 'BATCH';
      const assigned = context.role === 'FACULTY_ADMIN' ? null : context.batches[0];
      setScope(initialScope);
      setBatchId(assigned?.id ?? context.batches[0]?.id ?? '');
      setSelection(assigned ? { scope:'BATCH', facultyId:context.facultyId, facultyName:context.facultyName,
        batchId:assigned.id, batchName:assigned.name } : { scope:'FACULTY', facultyId:context.facultyId, facultyName:context.facultyName });
    }).catch((error:unknown) => {
      if (active) setContextView({ status:'error', message:error instanceof ApiError ? error.message : 'Unable to load your authorized ledger context.' });
    });
    return () => { active = false; controller.abort(); };
  }, [role]);

  useEffect(() => {
    if (!selection || dateError) return;
    const controller = new AbortController();
    let active = true;
    setView({ status:'loading' });
    Promise.all([
      getLedgerEntries(selection, { type:type || undefined, category, startDate, endDate, page, size:20 }, controller.signal),
      getLedgerSummary(selection, controller.signal),
    ]).then(([result, summary]) => { if (active) setView({ status:'ready', page:result, summary }); })
      .catch((error:unknown) => {
        if (!active) return;
        const code = error instanceof ApiError ? error.status : 0;
        setView({ status:'error', code, message:code === 401 ? 'Your session has expired. Please sign in again.' : code === 403 ? 'You do not have access to this ledger.' : error instanceof ApiError ? error.message : 'Unable to load ledger data. Please try again.' });
      });
    return () => { active = false; controller.abort(); };
  }, [selection, type, category, startDate, endDate, page, reload, dateError]);

  function chooseLedger(value:string) {
    if (!contextView.status || contextView.status !== 'ready') return;
    const context = contextView.context;
    setPage(0);
    if (value === 'FACULTY' && context.role === 'FACULTY_ADMIN') {
      setScope('FACULTY');
      setSelection({ scope:'FACULTY', facultyId:context.facultyId, facultyName:context.facultyName });
      return;
    }
    const batch = context.batches.find(item => item.id === value);
    if (batch) {
      setScope('BATCH'); setBatchId(batch.id);
      setSelection({ scope:'BATCH', facultyId:context.facultyId, facultyName:context.facultyName, batchId:batch.id, batchName:batch.name });
    }
  }
  const ready = !dateError && view.status === 'ready' ? view : null;
  const context = contextView.status === 'ready' ? contextView.context : null;
  const activeRole = context?.role ?? role;
  const canWrite = context !== null && context.role !== 'STUDENT';
  const scopeValue = scope === 'FACULTY' ? 'FACULTY' : batchId;

  return <div className="min-h-screen bg-[#F8FAFC] text-[#172D49]">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-5 sm:px-8"><Link href="/dashboard" className="text-lg font-bold tracking-tight">Campus<span className="text-cyan-700">Core</span></Link><Link href="/dashboard" className="text-sm font-semibold text-slate-500 hover:text-cyan-800">← Back to dashboard</Link></div></header>
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-700">{activeRole === 'STUDENT' ? 'Batch finances' : 'Financial management'}</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{activeRole === 'STUDENT' ? 'Financial Ledger — Read Only' : 'Financial Ledger'}</h1><p className="mt-2 text-sm leading-6 text-slate-500">{activeRole === 'STUDENT' ? 'View-only income, expenses and receipts for your assigned batch.' : 'Income and expenses for your authorized ledger.'}</p></div>{canWrite && <button type="button" disabled={!ready || !selection} onClick={() => setAdding(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#007E9B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#00677E] disabled:cursor-not-allowed disabled:opacity-40"><span aria-hidden="true" className="text-lg leading-none">+</span>Add entry</button>}</div>
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
      <section aria-label={activeRole === 'STUDENT' ? 'Assigned ledger' : 'Authorized ledger'} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{activeRole === 'STUDENT' ? 'Your assigned ledger' : 'Authorized ledger'}</p>{contextView.status === 'loading' && <p role="status" className="mt-1 text-sm text-slate-500">Loading your faculty and batch…</p>}{contextView.status === 'error' && <p role="alert" className="mt-1 text-sm text-red-700">{contextView.message}</p>}{context && <><p className="mt-1 truncate text-lg font-bold">{selection?.scope === 'FACULTY' ? context.facultyName : selection?.batchName ?? 'Choose an assigned batch'}</p><p className="mt-0.5 text-sm text-slate-500">{selection?.scope === 'FACULTY' ? 'Faculty ledger · ' + context.facultyName : selection?.batchName ? context.facultyName + ' · ' + selection.batchName + ' · ' + (context.batches.find(batch => batch.id === selection.batchId)?.degreeName ?? '') + ' · ' + (context.batches.find(batch => batch.id === selection.batchId)?.year ?? '') : 'Batch ledger'}</p></>}</div>
        {context?.role === 'FACULTY_ADMIN' && <label className="w-full text-xs font-semibold text-slate-600 sm:max-w-sm">Ledger scope<select aria-label="Select authorized ledger" className={field} value={scopeValue} onChange={event => chooseLedger(event.target.value)}><option value="FACULTY">{context.facultyName} · Faculty ledger</option>{context.batches.map(batch => <option key={batch.id} value={batch.id}>{batch.name} · {batch.degreeName} · {batch.year}</option>)}</select></label>}
      </section>
      <section aria-label="Ledger summary" className="grid gap-4 md:grid-cols-3">
        {[{title:'Total Income',value:ready?.summary.totalIncome,kind:'income' as const,color:'text-emerald-700',tone:'bg-emerald-50'},{title:'Total Expenses',value:ready?.summary.totalExpenses,kind:'expense' as const,color:'text-rose-700',tone:'bg-rose-50'},{title:activeRole === 'STUDENT' ? 'Batch Balance' : 'Net Balance',value:ready?.summary.netBalance,kind:'balance' as const,color:ready?.summary.netBalance.startsWith('-') ? 'text-rose-700' : 'text-[#007E9B]',tone:'bg-cyan-50'}].map(card => <article key={card.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="flex items-center justify-between"><p className="text-sm font-semibold text-slate-500">{card.title}</p><span className={'inline-flex h-10 w-10 items-center justify-center rounded-xl '+card.tone+' '+card.color}><SummaryGlyph kind={card.kind}/></span></div><p className={'mt-4 text-2xl font-bold tracking-tight '+card.color}>{lkr(card.value)}</p><p className="mt-1 text-xs text-slate-400">{activeRole === 'STUDENT' ? 'Assigned batch · all dates' : 'Selected ledger · all dates'}</p></article>)}
      </section>
        <section aria-labelledby="transactions-title" className={'overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm'+(activeRole === 'STUDENT' ? ' [&_td:last-child>button]:hidden' : '')}>
        <div className="border-b border-slate-100 p-5 sm:p-6"><h2 id="transactions-title" className="text-lg font-bold">Transactions</h2><p className="mt-1 text-sm text-slate-500">Filters apply to transactions. Summary cards show the complete selected ledger.</p><div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><label className="text-xs font-semibold text-slate-600">Transaction type<select className={field} value={type} onChange={event => { setType(event.target.value as '' | TransactionType); setPage(0); }}><option value="">All types</option><option value="INCOME">Income</option><option value="EXPENSE">Expense</option></select></label>{activeRole !== 'STUDENT' && <label className="text-xs font-semibold text-slate-600">Category<input maxLength={100} className={field} value={category} onChange={event => { setCategory(event.target.value); setPage(0); }} placeholder="Filter by category" /></label>}<label className="text-xs font-semibold text-slate-600">From date<input type="date" className={field} value={startDate} onChange={event => { setStartDate(event.target.value); setPage(0); }} aria-invalid={dateError} aria-describedby={dateError ? 'date-error' : undefined} /></label><label className="text-xs font-semibold text-slate-600">To date<input type="date" className={field} value={endDate} onChange={event => { setEndDate(event.target.value); setPage(0); }} aria-invalid={dateError} aria-describedby={dateError ? 'date-error' : undefined} /></label></div>{dateError && <p id="date-error" role="alert" className="mt-3 text-sm text-red-700">The start date must be on or before the end date.</p>}</div>
        {dateError ? null : view.status === 'idle' ? <p className="p-8 text-sm text-slate-500">Choose an authorized ledger to see transactions.</p> : view.status === 'loading' ? <p role="status" className="p-8 text-sm text-slate-500">Loading ledger…</p> : view.status === 'error' ? <div role="alert" className="p-8 text-sm text-red-700"><p>{view.message}</p>{view.code === 401 ? <Link href="/auth/login" className="mt-3 inline-block underline">Sign in</Link> : <button type="button" onClick={() => setReload(n => n + 1)} className="mt-3 underline">Try again</button>}</div> : view.page.content.length === 0 ? <div role="status" className="px-6 py-14 text-center"><h3 className="font-semibold">No transactions found</h3><p className="mt-2 text-sm text-slate-500">There are no transactions for this selection and filters.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[880px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>{['Date','Category','Description','Type','Amount','Receipt','Status'].map(heading => <th key={heading} scope="col" className="px-5 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{view.page.content.map(entry => <tr key={entry.id} className="hover:bg-slate-50/70"><td className="whitespace-nowrap px-5 py-4 text-slate-600">{entry.transactionDate}</td><td className="px-5 py-4 font-medium">{entry.category}</td><td className="max-w-sm px-5 py-4 text-slate-600">{entry.description}</td><td className="px-5 py-4"><span className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold '+(entry.type === 'INCOME' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800')}><span aria-hidden="true">{entry.type === 'INCOME' ? '↑' : '↓'}</span>{entry.type === 'INCOME' ? 'Income' : 'Expense'}</span></td><td className="whitespace-nowrap px-5 py-4 font-semibold">{lkr(entry.amount)}</td><td className="px-5 py-4">{entry.hasReceipt ? <button type="button" onClick={() => setReceipt(entry)} className="font-semibold text-cyan-800 underline">Preview<span className="sr-only"> receipt for {entry.description}</span></button> : <span className="text-slate-400">—</span>}</td><td className="px-5 py-4">{entry.reversesEntryId ? <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">Reversal</span> : entry.hasBeenReversed ? <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Reversed</span> : canWrite ? <button type="button" onClick={() => setReversing(entry)} className="font-semibold text-cyan-800 underline">Reverse<span className="sr-only"> {entry.description}</span></button> : null}</td></tr>)}</tbody></table></div>}
        <nav aria-label="Transaction pages" className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 text-sm text-slate-500"><span>{ready && ready.page.totalPages ? 'Page '+(ready.page.number+1)+' of '+ready.page.totalPages : 'No pages available'}</span><div className="flex gap-2"><button type="button" disabled={!ready || page === 0} onClick={() => setPage(n => n - 1)} className={button}>Previous</button><button type="button" disabled={!ready || page + 1 >= ready.page.totalPages} onClick={() => setPage(n => n + 1)} className={button}>Next</button></div></nav>
      </section>
    </main>
    {canWrite && selection && adding && <EntryModal selection={selection} onClose={() => setAdding(false)} onCreated={() => { setAdding(false); setNotice('Entry created.'); setPage(0); setReload(n => n + 1); }} />}
    {canWrite && selection && reversing && <ReversalModal selection={selection} entry={reversing} onClose={() => setReversing(null)} onReversed={() => { setReversing(null); setNotice('Reversal recorded.'); setPage(0); setReload(n => n + 1); }} />}
    {selection && receipt && <ReceiptModal selection={selection} entry={receipt} onClose={() => setReceipt(null)} />}
  </div>;
}
