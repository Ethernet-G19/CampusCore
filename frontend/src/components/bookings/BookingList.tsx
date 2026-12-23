'use client';

import { useEffect, useState } from 'react';
import type { Booking, BookingStatus } from '@/types/booking';
import { canCancelBooking, isExpiredPendingBooking } from '@/lib/booking-contract';
import { BuildingLibraryIcon } from '@/components/common/Icons';

const statusStyle: Record<BookingStatus, string> = { PENDING: 'border-amber-200 bg-amber-50 text-amber-900',
  APPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-900', REJECTED: 'border-rose-200 bg-rose-50 text-rose-900', CANCELLED: 'border-slate-200 bg-slate-100 text-slate-600' };
export const formatBookingTime = (value: string, zone: string) => new Intl.DateTimeFormat(undefined,
  { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: zone }).format(new Date(value));

export default function BookingList({ bookings, reviewing = false, busy, zone, onAction }: {
  bookings: Booking[]; reviewing?: boolean; busy: boolean; zone: string;
  onAction: (id: string, action: 'approve' | 'reject' | 'cancel') => Promise<boolean>;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!bookings.length) return <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
    <h3 className="font-semibold">{reviewing ? 'No requests to review' : 'No bookings yet'}</h3>
    <p className="mt-2 text-sm text-slate-500">{reviewing ? 'New requests in your authorized scope will appear here.' : 'Choose a facility to make your first booking request.'}</p></div>;
  return <div className="grid items-start gap-3 xl:grid-cols-2">{bookings.map((booking) => {
    const expired = isExpiredPendingBooking(booking, now);
    return <article key={booking.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="hidden shrink-0 rounded-xl bg-cyan-50 p-2 text-cyan-800 sm:block"><BuildingLibraryIcon /></span>
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="break-words text-base font-bold">{booking.facilityName}</h3>
          <span className={`w-fit shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusStyle[booking.status]}`}>{expired ? 'Expired pending' : booking.status.charAt(0) + booking.status.slice(1).toLowerCase()}</span>
        </div>
          <p className="mt-1.5 text-sm text-slate-600">{formatBookingTime(booking.startTime, zone)} — {formatBookingTime(booking.endTime, zone)}</p>
          {reviewing && <p className="mt-2 break-words text-sm text-slate-600">Requested by <span className="font-semibold text-slate-800">{booking.requesterName || 'Name unavailable'}</span></p>}
          <p className="mt-2 break-words whitespace-pre-wrap text-sm text-slate-700">{booking.purpose}</p>
          <p className="mt-2 text-xs text-slate-500">Requested {formatBookingTime(booking.createdAt, zone)}</p>
        </div>
      </div>
      {expired && <p id={`expired-${booking.id}`} className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">Start time has passed. {reviewing ? 'Approval is unavailable; you can still reject this request.' : 'Submit a new request for a future time.'}</p>}
      {reviewing ? <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
        <button aria-label={`Reject ${booking.facilityName}`} disabled={busy} onClick={() => void onAction(booking.id, 'reject')} className="min-h-11 rounded-xl border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-800 disabled:opacity-40">Reject</button>
        <button aria-label={`Approve ${booking.facilityName}`} aria-describedby={expired ? `expired-${booking.id}` : undefined} disabled={busy || expired}
          onClick={() => { if (isExpiredPendingBooking(booking)) { setNow(Date.now()); return; } void onAction(booking.id, 'approve'); }}
          className="min-h-11 rounded-xl bg-[#007E9B] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Approve</button>
      </div> : canCancelBooking(booking, now) && <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
        {confirm === booking.id ? <><span className="mr-auto text-sm text-slate-600">Cancel this booking?</span>
          <button disabled={busy} onClick={() => setConfirm(null)} className="min-h-11 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40">Keep booking</button>
          <button disabled={busy} onClick={async () => { if (await onAction(booking.id, 'cancel')) setConfirm(null); }} className="min-h-11 rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Confirm cancellation</button></>
          : <button disabled={busy} onClick={() => setConfirm(booking.id)} className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 disabled:opacity-40">Cancel booking</button>}
      </div>}
    </article>;
  })}</div>;
}
