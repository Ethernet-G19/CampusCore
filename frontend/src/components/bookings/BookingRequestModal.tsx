'use client';

import { useEffect, useRef, useState } from 'react';
import type { Facility } from '@/types/booking';
import { localBookingInput, localDateInput, localDateTimeInput } from '@/lib/booking-contract';
import { requestBooking } from '@/services/bookingService';
import { ApiError } from '@/services/api';

const field = 'mt-2 block w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 focus:border-cyan-700 focus:outline-cyan-700';
export default function BookingRequestModal({ facility, date, zone, onClose, onSubmitted, onConflict }: {
  facility: Facility; date: string; zone: string; onClose: () => void; onSubmitted: () => void; onConflict: () => void;
}) {
  const tomorrow = new Date(Date.now() + 86400000);
  const initialStart = date === localDateInput() ? localDateTimeInput(new Date(Math.ceil((Date.now() + 60000) / 1800000) * 1800000))
    : `${date || localDateInput(tomorrow)}T10:00`;
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(() => localDateTimeInput(new Date(new Date(initialStart).getTime() + 3600000)));
  const [purpose, setPurpose] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    const node = dialog.current!;
    node.showModal();
    return () => { node.close(); if (opener instanceof HTMLElement) opener.focus(); };
  }, []);
  function fail(message: string) { setError(message); requestAnimationFrame(() => errorBox.current?.focus()); }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    const input = localBookingInput(facility.id, start, end, purpose);
    if (!input) { fail('Enter a purpose, a future start and a later end. Check that the local times exist.'); return; }
    inFlight.current = true; setPending(true); setError('');
    try { await requestBooking(input); }
    catch (cause) {
      fail(cause instanceof ApiError ? cause.message : 'Unable to request this booking. Please retry.');
      if (cause instanceof ApiError && cause.status === 409) onConflict();
      inFlight.current = false; setPending(false); return;
    }
    inFlight.current = false; onSubmitted();
  }
  function containFocus(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)'))
      .filter((item) => item.getClientRects().length > 0);
    if (!items.length) { event.preventDefault(); return; }
    const first = items[0]; const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  return <dialog ref={dialog} aria-labelledby="request-title" aria-describedby="request-description"
    onKeyDown={containFocus}
    onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget && !pending) onClose(); }}
    className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl bg-white p-0 text-[#172D49] shadow-2xl backdrop:bg-slate-950/50">
    <div className="p-6 sm:p-8">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-cyan-800">Booking request</p>
        <h2 id="request-title" className="mt-2 text-2xl font-bold">{facility.name}</h2></div>
        <button type="button" aria-label="Close booking request" disabled={pending} onClick={onClose} className="rounded-lg px-3 py-2 text-xl hover:bg-slate-100 disabled:opacity-40">×</button></div>
      <p id="request-description" className="mt-3 text-sm leading-6 text-slate-600">{facility.location} · {facility.facultyName}. Your request will await an administrator’s approval.</p>
      <form onSubmit={submit} noValidate className="mt-6 space-y-5">
        {error && <div ref={errorBox} tabIndex={-1} role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{error}</div>}
        <fieldset disabled={pending} className="min-w-0 space-y-5">
          <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Times are entered in {zone} and saved as absolute times.</p>
          <div className="text-sm font-semibold"><label htmlFor="booking-start">Start time</label><input id="booking-start" className={field} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} required /></div>
          <div className="text-sm font-semibold"><label htmlFor="booking-end">End time</label><input id="booking-end" className={field} type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} required /></div>
          <div className="text-sm font-semibold"><label htmlFor="booking-purpose">Purpose</label><textarea id="booking-purpose" className={field} rows={3} maxLength={2000} required placeholder="What will you use the space for?" value={purpose} onChange={(e) => setPurpose(e.target.value)} /></div>
          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold">Keep browsing</button>
            <button type="submit" className="rounded-xl bg-[#007E9B] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{pending ? 'Submitting…' : 'Submit request'}</button>
          </div>
        </fieldset>
      </form>
    </div>
  </dialog>;
}
