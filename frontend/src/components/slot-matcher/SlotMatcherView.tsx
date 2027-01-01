'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  createMyBusySlot,
  deleteMyBusySlot,
  getMyBusySlots,
  getSlotMatcherConsent,
  searchFreeSlots,
  updateSlotMatcherConsent,
} from '@/services/calendarService';
import { ApiError } from '@/services/api';
import { formatSlotWindow, utcIsoToZonedLocal, zonedLocalToUtcIso } from '@/lib/timezone';
import type {
  BusySlotResponseDto,
  SlotMatchResponseDto,
} from '@/types/calendar';

const DEFAULT_ZONE = 'Asia/Colombo';
const DURATION_PRESETS = [15, 30, 45, 60, 90, 120] as const;

const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

export default function SlotMatcherView() {
  const [mySlots, setMySlots] = useState<BusySlotResponseDto[]>([]);
  const [consented, setConsented] = useState<boolean>(false);
  const [savingConsent, setSavingConsent] = useState<boolean>(false);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(true);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [slotNotice, setSlotNotice] = useState<string | null>(null);

  // Weekly busy slot form
  const [dayOfWeek, setDayOfWeek] = useState<number>(1);
  const [startTime, setStartTime] = useState<string>('09:00');
  const [endTime, setEndTime] = useState<string>('11:00');
  const [addingSlot, setAddingSlot] = useState<boolean>(false);

  // Batch slot search form
  const [fromLocal, setFromLocal] = useState<string>(() => {
    const now = new Date();
    const todayColombo = utcIsoToZonedLocal(now.toISOString(), DEFAULT_ZONE).slice(0, 10);
    return `${todayColombo}T08:00`;
  });
  const [toLocal, setToLocal] = useState<string>(() => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const futureColombo = utcIsoToZonedLocal(future.toISOString(), DEFAULT_ZONE).slice(0, 10);
    return `${futureColombo}T20:00`;
  });
  const [minDurationMinutes, setMinDurationMinutes] = useState<number>(30);
  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<SlotMatchResponseDto | null>(null);
  const searchSeqRef = useRef<number>(0);
  const slotsSeqRef = useRef<number>(0);
  const consentSeqRef = useRef<number>(0);
  const pendingConsentWritesRef = useRef<number>(0);

  const loadMySlots = useCallback(async () => {
    const readSeq = ++slotsSeqRef.current;
    const consentReadSeq = ++consentSeqRef.current;
    setLoadingSlots(true);
    setSlotError(null);
    try {
      const [list, consent] = await Promise.all([getMyBusySlots(), getSlotMatcherConsent()]);
      if (readSeq === slotsSeqRef.current) {
        setMySlots(list);
      }
      if (pendingConsentWritesRef.current === 0 && consentReadSeq === consentSeqRef.current) {
        setConsented(consent.consented);
      }
    } catch (err) {
      if (readSeq === slotsSeqRef.current) {
        if (err instanceof ApiError) {
          setSlotError(err.message);
        } else {
          setSlotError('Unable to load weekly busy slots.');
        }
      }
    } finally {
      if (readSeq === slotsSeqRef.current) {
        setLoadingSlots(false);
      }
    }
  }, []);

  const handleToggleConsent = async () => {
    setSlotError(null);
    setSlotNotice(null);
    setSavingConsent(true);
    pendingConsentWritesRef.current += 1;
    // Invalidate any in-flight search so pre-change results cannot land after consent changes.
    searchSeqRef.current += 1;
    setSearching(false);
    const next = !consented;
    try {
      const updated = await updateSlotMatcherConsent(next);
      consentSeqRef.current += 1;
      searchSeqRef.current += 1;
      setConsented(updated.consented);
      setMatchResult(null);
      setSearchError(null);
      setSearching(false);
      setSlotNotice(
        updated.consented
          ? 'You have opted in to batch slot matching.'
          : 'You have withdrawn from batch slot matching.'
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setSlotError(err.message);
      } else {
        setSlotError('Unable to update matching participation consent.');
      }
    } finally {
      pendingConsentWritesRef.current = Math.max(0, pendingConsentWritesRef.current - 1);
      setSavingConsent(false);
    }
  };

  useEffect(() => {
    void loadMySlots();
  }, [loadMySlots]);

  const handleAddBusySlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSlotError(null);
    setSlotNotice(null);

    if (endTime <= startTime) {
      setSlotError('End time must be after start time.');
      return;
    }

    setAddingSlot(true);
    try {
      const normalizedStart = startTime.length === 5 ? `${startTime}:00` : startTime;
      const normalizedEnd = endTime.length === 5 ? `${endTime}:00` : endTime;
      const created = await createMyBusySlot({
        dayOfWeek,
        startTime: normalizedStart,
        endTime: normalizedEnd,
        zoneId: DEFAULT_ZONE,
        isActive: true,
      });
      setMySlots((prev) => [...prev, created]);
      setSlotNotice('Busy block added.');
    } catch (err) {
      if (err instanceof ApiError) {
        setSlotError(err.message);
      } else {
        setSlotError('Could not add busy block.');
      }
    } finally {
      setAddingSlot(false);
    }
  };

  const handleDeleteBusySlot = async (slotId: string) => {
    setSlotError(null);
    setSlotNotice(null);
    try {
      await deleteMyBusySlot(slotId);
      setMySlots((prev) => prev.filter((s) => s.id !== slotId));
      setSlotNotice('Busy block removed.');
    } catch (err) {
      if (err instanceof ApiError) {
        setSlotError(err.message);
      } else {
        setSlotError('Could not remove busy block.');
      }
    }
  };

  const handleSearchSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    setMatchResult(null);

    const fromIso = zonedLocalToUtcIso(fromLocal, DEFAULT_ZONE);
    const toIso = zonedLocalToUtcIso(toLocal, DEFAULT_ZONE);
    if (!fromIso || !toIso) {
      setSearchError('Please select valid start and end dates.');
      return;
    }
    const fromMs = new Date(fromIso).getTime();
    const toMs = new Date(toIso).getTime();
    if (toMs <= fromMs) {
      setSearchError('End time must be after start time.');
      return;
    }
    const spanDays = (toMs - fromMs) / (1000 * 60 * 60 * 24);
    if (spanDays > 14) {
      setSearchError('Window cannot exceed 14 days.');
      return;
    }
    if (!Number.isFinite(minDurationMinutes) || !Number.isInteger(minDurationMinutes) || minDurationMinutes < 15) {
      setSearchError('Minimum duration must be at least 15 minutes.');
      return;
    }
    if (minDurationMinutes > 1440) {
      setSearchError('Minimum duration must not exceed 1440 minutes.');
      return;
    }

    const searchSeq = ++searchSeqRef.current;
    setSearching(true);
    try {
      const result = await searchFreeSlots({
        from: fromIso,
        to: toIso,
        minDurationMinutes,
        zoneId: DEFAULT_ZONE,
      });
      if (searchSeq !== searchSeqRef.current) {
        return;
      }
      setMatchResult(result);
    } catch (err) {
      if (searchSeq !== searchSeqRef.current) {
        return;
      }
      setMatchResult(null);
      if (err instanceof ApiError) {
        setSearchError(err.message);
      } else {
        setSearchError('Unable to compute free slots.');
      }
    } finally {
      if (searchSeq === searchSeqRef.current) {
        setSearching(false);
      }
    }
  };

  const matchedCount = matchResult?.freeSlots.length ?? 0;

  return (
    <div className="min-h-screen bg-[#f5f8f8] px-5 py-6 font-sans text-[#0f292e] antialiased sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-[#dff1ef] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#00798c]">
              Personal Timetable
            </span>
            <h1 className="mt-2 text-[30px] font-bold leading-tight tracking-[-0.025em] text-[#0b252a]">
              Free Slot Matcher
            </h1>
            <p className="mt-1 text-sm text-[#5c7277]">
              Weekly busy blocks &amp; common batch free slots (max 14 days, min 15 mins).
            </p>
          </div>

          <Link
            href="/dashboard/calendar"
            className="inline-flex h-10 items-center rounded-2xl border border-[#e3eceb] bg-white px-4 text-xs font-semibold text-[#16383e] transition hover:border-[#00798c]/30 hover:bg-[#e3f2f1] hover:text-[#00798c]"
          >
            ← Calendar
          </Link>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          {/* Left Column: Participation Consent + Busy Blocks + Free Slot Search */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            {/* Explicit Participation Consent */}
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#e3eceb] bg-white p-5 shadow-[0_2px_12px_rgba(11,37,42,0.03)]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#64797e]">
                    Batch Matching Participation
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      consented
                        ? 'bg-[#dff1ef] text-[#00798c]'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {consented ? 'Opted In' : 'Not Participating'}
                  </span>
                </div>
                <p className="text-xs text-[#5c7277]">
                  Only batch members who explicitly opt in are included in group slot matching and participant counts. You can withdraw at any time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleConsent()}
                disabled={savingConsent || loadingSlots}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                  consented
                    ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'bg-[#00798c] text-white hover:bg-[#006373]'
                }`}
              >
                {savingConsent
                  ? 'Saving...'
                  : consented
                    ? 'Withdraw Participation'
                    : 'Enable Participation'}
              </button>
            </section>

            {/* Weekly Busy Blocks */}
            <section className="space-y-3.5 rounded-[24px] border border-[#e3eceb] bg-white p-5 shadow-[0_2px_12px_rgba(11,37,42,0.03)]">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#64797e]">
                  Weekly Busy Blocks
                </h2>
                <span className="rounded-full bg-[#e3f2f1] px-2.5 py-0.5 text-[11px] font-semibold text-[#00798c]">
                  {mySlots.length} set
                </span>
              </div>

              {slotError && (
                <div id="slot-matcher-busy-error" role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {slotError}
                </div>
              )}
              <div role="status" aria-atomic="true">
                {slotNotice && (
                  <div className="rounded-xl border border-[#bce0dc] bg-[#e3f2f1] px-3 py-2 text-xs font-medium text-[#006d77]">
                    {slotNotice}
                  </div>
                )}
              </div>

              <form onSubmit={(e) => void handleAddBusySlot(e)} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="slot-matcher-day" className="mb-1 block text-xs font-semibold text-[#16383e]">Day</label>
                    <select
                      id="slot-matcher-day"
                      aria-describedby={slotError ? 'slot-matcher-busy-error' : undefined}
                      value={dayOfWeek}
                      onChange={(e) => setDayOfWeek(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-xs font-medium text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                        <option key={d} value={d}>
                          {DAY_NAMES[d]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="slot-matcher-start" className="mb-1 block text-xs font-semibold text-[#16383e]">Start</label>
                    <input
                      type="time"
                      required
                      id="slot-matcher-start"
                      aria-describedby={slotError ? 'slot-matcher-busy-error' : undefined}
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-xs font-medium text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="slot-matcher-end" className="mb-1 block text-xs font-semibold text-[#16383e]">End</label>
                    <input
                      type="time"
                      required
                      id="slot-matcher-end"
                      aria-describedby={slotError ? 'slot-matcher-busy-error' : undefined}
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-xs font-medium text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={addingSlot}
                  className="rounded-xl bg-[#00798c] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#006373] disabled:opacity-50"
                >
                  {addingSlot ? 'Adding...' : 'Add Busy Block'}
                </button>
              </form>

              <div className="space-y-2 pt-1">
                {loadingSlots ? (
                  <p className="py-3 text-center text-xs text-[#64797e]">Loading...</p>
                ) : mySlots.length === 0 ? (
                  <p className="rounded-xl bg-[#f7fafa] py-3.5 text-center text-xs text-[#64797e]">
                    No busy blocks added yet.
                  </p>
                ) : (
                  mySlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between rounded-xl border border-[#e7f0ef] bg-[#f9fbfb] px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <span className="h-4 w-1 rounded-full bg-[#00798c]" />
                        <span className="text-xs font-semibold text-[#0b252a]">
                          {DAY_NAMES[slot.dayOfWeek]} • {slot.startTime.slice(0, 5)}–{slot.endTime.slice(0, 5)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBusySlot(slot.id)}
                        className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Common Batch Free Slots Search */}
            <section className="space-y-3.5 rounded-[24px] border border-[#e3eceb] bg-white p-5 shadow-[0_2px_12px_rgba(11,37,42,0.03)]">
              <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#00798c]">
                Find Common Free Slots
              </h2>

              {searchError && (
                <div id="slot-matcher-search-error" role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {searchError}
                </div>
              )}

              <form onSubmit={(e) => void handleSearchSlots(e)} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="slot-matcher-from" className="mb-1 block text-xs font-semibold text-[#16383e]">From *</label>
                    <input
                      type="datetime-local"
                      required
                      id="slot-matcher-from"
                      aria-describedby={searchError ? 'slot-matcher-search-error' : undefined}
                      value={fromLocal}
                      onChange={(e) => setFromLocal(e.target.value)}
                      className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-xs font-medium text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="slot-matcher-to" className="mb-1 block text-xs font-semibold text-[#16383e]">
                      To (max 14d) *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      id="slot-matcher-to"
                      aria-describedby={searchError ? 'slot-matcher-search-error' : undefined}
                      value={toLocal}
                      onChange={(e) => setToLocal(e.target.value)}
                      className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-xs font-medium text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="slot-matcher-min-duration"
                    className="block text-xs font-semibold text-[#16383e]"
                  >
                    Min Duration (mins, 15–1440) *
                  </label>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick duration presets">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={minDurationMinutes === preset}
                        onClick={() => setMinDurationMinutes(preset)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                          minDurationMinutes === preset
                            ? 'border-[#00798c] bg-[#00798c] text-white'
                            : 'border-[#d6e4e3] bg-[#f9fbfb] text-[#16383e] hover:border-[#00798c]/50 hover:bg-[#e3f2f1]'
                        }`}
                      >
                        {preset}m
                      </button>
                    ))}
                  </div>
                  <div className="max-w-xs">
                    <input
                      id="slot-matcher-min-duration"
                      aria-describedby={searchError ? 'slot-matcher-search-error' : undefined}
                      type="number"
                      min={15}
                      max={1440}
                      step={1}
                      required
                      value={Number.isNaN(minDurationMinutes) ? '' : minDurationMinutes}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setMinDurationMinutes(raw === '' ? Number.NaN : Number(raw));
                      }}
                      className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-xs font-medium text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={searching}
                  className="rounded-xl bg-[#00798c] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#006373] disabled:opacity-50"
                >
                  {searching ? 'Searching...' : 'Search Free Slots'}
                </button>
              </form>
            </section>
          </div>

          {/* Right Column: Always-filled At a Glance + Matched Free Slots */}
          <aside className="flex flex-col gap-5 lg:col-span-5">
            <div className="rounded-[24px] bg-[#dff1ef] p-6 text-[#0b252a]">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#00798c]">
                At a Glance
              </p>

              <div className="mt-3 border-b border-[#b9ddd9] pb-4">
                <div className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-[#0b252a]">
                  {matchResult ? `${matchedCount} free slots` : `${mySlots.length} busy blocks`}
                </div>
                <p className="mt-1 text-xs text-[#4b676d]">
                  {matchResult
                    ? `${matchResult.participantCount} batch members • Min ${matchResult.minDurationMinutes} mins`
                    : 'Aggregated batch availability only'}
                </p>
              </div>

              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => void loadMySlots()}
                  disabled={loadingSlots}
                  className="w-full rounded-xl bg-[#00798c] px-4 py-3 text-xs font-semibold text-white transition hover:bg-[#006373] disabled:opacity-50"
                >
                  {loadingSlots ? 'Refreshing...' : 'Refresh Availability'}
                </button>
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between rounded-[24px] border border-[#e3eceb] bg-white p-5 shadow-[0_2px_12px_rgba(11,37,42,0.03)]">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#00798c]">
                    Matched Free Slots
                  </h2>
                  <span className="rounded-full bg-[#e3f2f1] px-2.5 py-0.5 text-[11px] font-semibold text-[#00798c]">
                    {matchResult ? `${matchResult.participantCount} members` : 'Ready'}
                  </span>
                </div>

                {!matchResult ? (
                  <div className="flex min-h-[160px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#cde5e2] bg-[#f7fafa] px-4 py-6 text-center">
                    <p className="text-xs font-semibold text-[#16383e]">No search run yet</p>
                    <p className="mt-1 text-[11px] text-[#64797e]">
                      Choose a range and click{' '}
                      <span className="font-semibold text-[#00798c]">Search Free Slots</span> to view
                      common batch slots here.
                    </p>
                  </div>
                ) : matchResult.freeSlots.length === 0 ? (
                  <div className="flex min-h-[160px] flex-col items-center justify-center rounded-2xl bg-[#f7fafa] px-4 py-6 text-center text-xs text-[#64797e]">
                    <p className="font-semibold text-[#16383e]">
                      {matchResult.statusNote || 'No common free slots found for this window.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {matchResult.freeSlots.map((slot, idx) => (
                      <div
                        key={`${slot.startTime}-${slot.endTime}-${idx}`}
                        className="flex items-center justify-between rounded-xl border border-[#cde5e2] bg-[#f7fafa] px-3.5 py-2.5 text-xs"
                      >
                        <span className="font-semibold text-[#0b252a]">
                          {formatSlotWindow(slot.startTime, slot.endTime, matchResult.zoneId)}
                        </span>
                        <span className="rounded-full bg-[#dff1ef] px-2.5 py-0.5 text-[11px] font-semibold text-[#00798c]">
                          {slot.durationMinutes}m
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <p className="mt-4 border-t border-[#edf3f2] pt-3 text-[11px] text-[#7c9095]">
                Timezone: {DEFAULT_ZONE} • Individual schedules stay private
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

