'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { canRequestBookings, canReviewBookings, isBookingDate, localDateInput } from '@/lib/booking-contract';
import { changeBooking, getAvailability, getBookingSession, getFacilities, getMyBookings, getPendingBookings } from '@/services/bookingService';
import { ApiError } from '@/services/api';
import { BuildingLibraryIcon, UserGroupIcon } from '@/components/common/Icons';
import { bookingFailureFeedback, canRetryBookingFailure, type BookingFailure } from '@/lib/booking-feedback';
import type { Availability, Booking, BookingSession, Facility } from '@/types/booking';
import LogoutButton from '@/components/layout/LogoutButton';
import BookingRequestModal from './BookingRequestModal';
import BookingList from './BookingList';

const errorMessage = bookingFailureFeedback;
function Failure({ failure, retry, action = false }: { failure: BookingFailure; retry: () => void; action?: boolean }) {
  const refresh = failure.status === 409 || action;
  return <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{failure.message}
    {(canRetryBookingFailure(failure) || failure.status === 409) && <button onClick={retry} className="ml-3 font-semibold underline">{refresh ? 'Refresh bookings' : 'Retry'}</button>}
    {failure.status === 401 && <Link href="/auth/login" className="ml-3 font-semibold underline">Sign in</Link>}</div>;
}
export default function BookingsWorkspace() {
  const [session, setSession] = useState<BookingSession | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [mine, setMine] = useState<Booking[]>([]);
  const [queue, setQueue] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [queueLoading, setQueueLoading] = useState(false);
  const [errors, setErrors] = useState<Record<'session' | 'catalogue' | 'mine' | 'queue', BookingFailure | null>>({ session: null, catalogue: null, mine: null, queue: null });
  const [reload, setReload] = useState(0);
  const [tab, setTab] = useState<'facilities' | 'mine' | 'queue'>('facilities');
  const [selectedId, setSelectedId] = useState('');
  const [date, setDate] = useState('');
  const [zone, setZone] = useState('UTC');
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [availabilityError, setAvailabilityError] = useState<BookingFailure | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityVersion, setAvailabilityVersion] = useState(0);
  const [search, setSearch] = useState('');
  const [requesting, setRequesting] = useState<Facility | null>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState<BookingFailure | null>(null);
  const [acting, setActing] = useState(false);
  const actionInFlight = useRef(false);
  const reviewAllowed = canReviewBookings(session);
  const selected = facilities.find((item) => item.id === selectedId);
  const visibleTab = tab === 'queue' && !reviewAllowed ? 'facilities' : tab;
  const refresh = () => setReload((value) => value + 1);

  useEffect(() => {
    setDate(localDateInput()); setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    const focus = () => setReload((value) => value + 1);
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setSession(null); setFacilities([]); setMine([]); setQueue([]);
    setErrors({ session: null, catalogue: null, mine: null, queue: null });
    Promise.allSettled([getBookingSession(), getFacilities(), getMyBookings()]).then(([context, catalogue, personal]) => {
      if (!active) return;
      if (context.status === 'fulfilled') setSession(context.value);
      if (catalogue.status === 'fulfilled') {
        setFacilities(catalogue.value);
        setSelectedId((old) => catalogue.value.some((item) => item.id === old) ? old : catalogue.value.find((item) => item.active)?.id || catalogue.value[0]?.id || '');
      }
      if (personal.status === 'fulfilled') setMine(personal.value);
      setErrors({ session: context.status === 'rejected' ? errorMessage(context.reason) : null,
        catalogue: catalogue.status === 'rejected' ? errorMessage(catalogue.reason) : null,
        mine: personal.status === 'rejected' ? errorMessage(personal.reason) : null, queue: null });
      setLoading(false);
    });
    return () => { active = false; };
  }, [reload]);
  useEffect(() => {
    let active = true;
    setQueue([]); setQueueLoading(reviewAllowed);
    if (reviewAllowed) getPendingBookings().then((value) => { if (active) setQueue(value); })
      .catch((cause) => { if (active) setErrors((old) => ({ ...old, queue: errorMessage(cause) })); })
      .finally(() => { if (active) setQueueLoading(false); });
    return () => { active = false; };
  }, [reviewAllowed, session]);
  useEffect(() => {
    let active = true;
    setAvailability(null); setAvailabilityError(null); setAvailabilityLoading(false);
    if (selectedId && isBookingDate(date)) {
      setAvailabilityLoading(true);
      getAvailability(selectedId, date, zone).then((value) => { if (active) setAvailability(value); })
        .catch((cause) => { if (active) setAvailabilityError(errorMessage(cause)); })
        .finally(() => { if (active) setAvailabilityLoading(false); });
    }
    return () => { active = false; };
  }, [selectedId, date, zone, reload, availabilityVersion]);

  async function act(id: string, action: 'approve' | 'reject' | 'cancel'): Promise<boolean> {
    if (actionInFlight.current) return false;
    actionInFlight.current = true; setActing(true); setActionError(null); setNotice('');
    try { await changeBooking(id, action); }
    catch (cause) {
      setActionError(errorMessage(cause, true));
      if (cause instanceof ApiError && [403, 404, 409].includes(cause.status)) refresh();
      actionInFlight.current = false; setActing(false); return false;
    }
    actionInFlight.current = false; setActing(false);
    setNotice(action === 'cancel' ? 'Booking cancelled.' : action === 'approve' ? 'Booking approved.' : 'Booking rejected.');
    refresh(); return true;
  }
  const shown = facilities.filter((item) => `${item.name} ${item.location} ${item.facultyName}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="min-h-screen bg-[#F4F7F9] font-sans text-[#172D49]">
    <a href="#booking-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3">Skip to bookings</a>
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <Link href="/dashboard" className="text-2xl font-bold tracking-tight">Campus<span className="text-[#007E9B]">Core</span></Link>
      <nav aria-label="Workspace" className="order-3 flex w-full gap-5 text-sm font-semibold sm:order-none sm:w-auto">
        <Link href="/dashboard" className="py-2 text-slate-500 hover:text-cyan-800">Dashboard</Link>
        <Link href="/dashboard/notices" className="py-2 text-slate-500 hover:text-cyan-800">Noticeboard</Link>
        <Link href="/dashboard/bookings" aria-current="page" className="border-b-2 border-[#007E9B] py-2 text-cyan-800">Bookings</Link>
      </nav><div className="flex items-center gap-4"><span className="hidden rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold sm:block">{session ? session.role.split('_').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' ') : 'Workspace'}</span><LogoutButton /></div>
    </div></header>
    <main id="booking-content" className="mx-auto max-w-7xl px-5 pb-16 pt-8 sm:px-8 sm:pt-8">
      <div className="flex flex-wrap items-end justify-between gap-6"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-800">Campus spaces</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Facility Booking</h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-500 sm:text-base">Find a space, check the schedule, and bring your campus plans together.</p></div>
        <button onClick={refresh} disabled={loading || acting} className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold disabled:opacity-40">Refresh bookings</button></div>
      <div className="my-7 flex flex-wrap items-center gap-3 text-xs text-slate-500"><span className="rounded-full border border-slate-200 bg-white px-3 py-2">{session?.role === 'SYSTEM_ADMIN' ? 'All faculties' : session?.facultyName || 'Your authorized facilities'}</span><span>Times shown in {zone}</span></div>
      <div aria-live="polite">{notice && <p role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}</div>
      {actionError && <div className="mb-5"><Failure action failure={actionError} retry={() => { setActionError(null); refresh(); }} /></div>}
      {errors.session && <div className="mb-5"><Failure failure={errors.session} retry={refresh} /></div>}
      {session && !canRequestBookings(session) && <p className="mb-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Your account needs an assigned faculty before you can book a facility.</p>}
      <div aria-label="Booking views" className="mb-7 flex flex-wrap gap-2 border-b border-slate-200 pb-4">
        {([['facilities', 'Facilities'], ['mine', `My bookings${loading ? '' : ` (${mine.length})`}`], ...(reviewAllowed ? [['queue', `Approval queue${queueLoading ? '' : ` (${queue.length})`}`]] : [])] as [typeof tab, string][]).map(([value, label]) =>
          <button key={value} onClick={() => setTab(value)} aria-pressed={visibleTab === value} className={`rounded-xl px-4 py-3 text-sm font-semibold ${visibleTab === value ? 'bg-[#172D49] text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}>{label}</button>)}
      </div>
      {visibleTab === 'facilities' ? <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_330px]">
        <section aria-labelledby="catalogue-title" aria-busy={loading} className="min-w-0"><div className="mb-5 flex flex-wrap items-center justify-between gap-4"><h2 id="catalogue-title" className="text-xl font-bold">Find a facility</h2>
          <label className="text-sm"><span className="sr-only">Search facilities</span><input type="search" placeholder="Search spaces or locations" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 sm:w-64" /></label></div>
          {loading ? <p className="rounded-2xl bg-white p-8 text-sm text-slate-500" role="status">Loading facilities…</p> : errors.catalogue ? <Failure failure={errors.catalogue} retry={refresh} />
            : !shown.length ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><h3 className="font-semibold">{search ? 'No matching facilities' : 'No facilities available'}</h3><p className="mt-2 text-sm text-slate-500">{search ? 'Try a different name or location.' : 'Facilities will appear here when your administrator adds them.'}</p></div>
              : <div className="grid gap-4 sm:grid-cols-2">{shown.map((facility) => <article key={facility.id} className={`flex min-w-0 flex-col rounded-2xl border bg-white p-4 transition-shadow hover:shadow-md ${selectedId === facility.id ? 'border-cyan-600 ring-1 ring-cyan-600' : 'border-slate-200'}`}>
                <div className="flex items-start justify-between gap-2"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-50 text-cyan-800" aria-hidden="true"><BuildingLibraryIcon className="h-6 w-6" /></span><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${facility.active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{facility.active ? 'Accepting requests' : 'Unavailable'}</span></div>
                <h3 className="mt-3 break-words text-base font-bold">{facility.name}</h3><p className="mt-1 text-sm text-slate-500">{facility.location}</p>
                <p className="mt-3 flex flex-wrap items-center gap-2 break-words text-xs font-medium text-cyan-800">{facility.facultyName}<span aria-hidden="true">·</span><span className="inline-flex items-center gap-1"><span aria-hidden="true"><UserGroupIcon className="h-4 w-4" /></span>{facility.capacity} people</span></p>
                {facility.description && <p className="mt-3 break-words text-sm leading-6 text-slate-500">{facility.description}</p>}
                <button aria-pressed={selectedId === facility.id} onClick={() => { if (selectedId !== facility.id) { setSelectedId(facility.id); setAvailability(null); } }} aria-label={`Check availability for ${facility.name}`} className="mt-4 min-h-11 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-[#007E9B]">Check availability</button>
              </article>)}</div>}
        </section>
        <aside aria-labelledby="availability-title" className="rounded-2xl border border-slate-200 bg-white p-6 lg:sticky lg:top-6"><p className="text-xs font-semibold uppercase tracking-wider text-cyan-800">Plan your booking</p><h2 id="availability-title" className="mt-2 text-xl font-bold">Check the schedule</h2>
          <label className="mt-5 block text-sm font-semibold">Booking date<input type="date" value={date} onChange={(e) => { setDate(e.target.value); setAvailability(null); }} className="mt-2 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-3" /></label>
          <div className="mt-6 border-t border-slate-100 pt-5" aria-busy={availabilityLoading}><h3 className="break-words font-semibold">{selected?.name || 'Select a facility'}</h3>
            <p className="mt-1 text-xs text-slate-500">Approved bookings · {zone}</p>
            {availabilityLoading ? <p role="status" className="mt-5 text-sm text-slate-500">Loading availability…</p> : availabilityError ? <div className="mt-4"><Failure failure={availabilityError} retry={() => setAvailabilityVersion((v) => v + 1)} /></div>
              : availability ? availability.busyRanges.length ? <ul className="mt-4 space-y-2">{availability.busyRanges.map((range, index) => <li key={index} className="rounded-xl border border-amber-100 bg-amber-50 px-3 py-3 text-sm text-amber-900">{new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(new Date(range.startTime))} — {new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(new Date(range.endTime))}<span className="ml-2 text-xs">Reserved</span></li>)}</ul>
                : <p className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">No approved bookings on this date.</p> : <p className="mt-5 text-sm text-slate-500">Choose a facility and a valid date.</p>}
          </div>
          <p className="mt-5 text-xs leading-5 text-slate-500">Pending requests may still be under review. Availability is checked again when a booking is approved.</p>
          <button disabled={!selected?.active || !canRequestBookings(session) || !isBookingDate(date)} onClick={() => selected && setRequesting(selected)} className="mt-5 w-full rounded-xl bg-[#007E9B] px-4 py-3.5 text-sm font-semibold text-white disabled:opacity-40">Request this space</button>
        </aside>
      </div> : <section aria-labelledby="bookings-list-title" className="min-w-0"><h2 id="bookings-list-title" className="mb-5 text-xl font-bold">{visibleTab === 'queue' ? 'Requests awaiting review' : 'My bookings'}</h2>
        {(visibleTab === 'mine' ? loading : queueLoading) ? <p role="status" className="rounded-2xl bg-white p-8 text-slate-500">Loading bookings…</p>
          : (visibleTab === 'mine' ? errors.mine : errors.queue) ? <Failure failure={(visibleTab === 'mine' ? errors.mine : errors.queue)!} retry={refresh} />
            : <BookingList bookings={visibleTab === 'mine' ? mine : queue} reviewing={visibleTab === 'queue'} busy={acting || !session} zone={zone} onAction={act} />}
      </section>}
      {requesting && <BookingRequestModal facility={requesting} date={date} zone={zone} onClose={() => setRequesting(null)}
        onConflict={() => setAvailabilityVersion((v) => v + 1)} onSubmitted={() => { setRequesting(null); setNotice('Booking request submitted. Awaiting review.'); refresh(); }} />}
    </main>
  </div>;
}
