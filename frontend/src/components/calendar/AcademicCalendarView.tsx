'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarContext,
  getCalendarEvents,
  updateCalendarEvent,
} from '@/services/calendarService';
import { ApiError } from '@/services/api';
import {
  addDaysToDateKey,
  eachZonedDayKeyInRange,
  formatZonedDateKeyLabel,
  formatZonedInstantLabel,
  getZonedFetchRange,
  getZonedMonthCells,
  getZonedWeekKeys,
  resolveZonedLocalOccurrences,
  startOfWeekMondayKey,
  stepMonthDateKey,
  utcIsoToZonedLocal,
  zonedDateKey,
  zonedLocalToUtcIso,
} from '@/lib/timezone';
import type {
  CalendarContextDto,
  CalendarEventResponseDto,
  EventScope,
  EventType,
} from '@/types/calendar';

type CalendarViewMode = 'MONTH' | 'WEEK' | 'AGENDA';

const DEFAULT_ZONE = 'Asia/Colombo';

const EVENT_TYPE_BADGES: Record<EventType, { label: string; classes: string }> = {
  EXAM: {
    label: 'Exam',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  LECTURE: {
    label: 'Lecture',
    classes: 'bg-[#dff1ef] text-[#006d77] border-[#b6ded9]',
  },
  EVENT: {
    label: 'Event',
    classes: 'bg-[#e6f4f2] text-[#00798c] border-[#bce0dc]',
  },
  DEADLINE: {
    label: 'Deadline',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const SCOPE_LABELS: Record<EventScope, string> = {
  GENERAL: 'General (Campus-Wide)',
  FACULTY: 'Faculty',
  DEGREE: 'Degree',
  BATCH: 'Batch',
};

function formatTimeRange(startIso: string, endIso: string, zoneId: string): string {
  const tz = zoneId || DEFAULT_ZONE;
  return `${formatZonedInstantLabel(startIso, tz, { hour: '2-digit', minute: '2-digit' }, 'en-GB')} – ${formatZonedInstantLabel(
    endIso,
    tz,
    { hour: '2-digit', minute: '2-digit' },
    'en-GB'
  )}`;
}

function formatShortTime(startIso: string, zoneId: string): string {
  return formatZonedInstantLabel(startIso, zoneId || DEFAULT_ZONE, { hour: '2-digit', minute: '2-digit' }, 'en-GB');
}

function resolveCascadingHierarchy(
  ctx: CalendarContextDto | null,
  preferredFacultyId?: string | null,
  preferredDegreeId?: string | null,
  preferredBatchId?: string | null
): { facultyId: string; degreeId: string; batchId: string } {
  if (!ctx) return { facultyId: '', degreeId: '', batchId: '' };

  const faculties = ctx.faculties ?? [];
  const degrees = ctx.degrees ?? [];
  const batches = ctx.batches ?? [];

  const facultyId =
    (preferredFacultyId && faculties.some((f) => f.id === preferredFacultyId) ? preferredFacultyId : null) ??
    (ctx.facultyId && faculties.some((f) => f.id === ctx.facultyId) ? ctx.facultyId : null) ??
    faculties[0]?.id ??
    '';

  const matchingDegrees = degrees.filter((d) => !facultyId || d.facultyId === facultyId);
  const degreeId =
    (preferredDegreeId && matchingDegrees.some((d) => d.id === preferredDegreeId) ? preferredDegreeId : null) ??
    (ctx.degreeId && matchingDegrees.some((d) => d.id === ctx.degreeId) ? ctx.degreeId : null) ??
    matchingDegrees[0]?.id ??
    '';

  const matchingBatches = batches.filter((b) => !degreeId || b.degreeId === degreeId);
  const batchId =
    (preferredBatchId && matchingBatches.some((b) => b.id === preferredBatchId) ? preferredBatchId : null) ??
    (ctx.batchId && matchingBatches.some((b) => b.id === ctx.batchId) ? ctx.batchId : null) ??
    matchingBatches[0]?.id ??
    '';

  return { facultyId, degreeId, batchId };
}

export default function AcademicCalendarView() {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('MONTH');
  const [anchorKey, setAnchorKey] = useState<string>(() => zonedDateKey(new Date(), DEFAULT_ZONE));
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => zonedDateKey(new Date(), DEFAULT_ZONE));
  const [events, setEvents] = useState<CalendarEventResponseDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [calendarContext, setCalendarContext] = useState<CalendarContextDto | null>(null);
  const requestSeqRef = useRef<number>(0);
  const navigationSeqRef = useRef<number>(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  // Event creation / editing modal state
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEventResponseDto | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [eventType, setEventType] = useState<EventType>('EVENT');
  const [scope, setScope] = useState<EventScope>('BATCH');
  const [facultyId, setFacultyId] = useState<string>('');
  const [degreeId, setDegreeId] = useState<string>('');
  const [batchId, setBatchId] = useState<string>('');
  const [startLocal, setStartLocal] = useState<string>(() => `${zonedDateKey(new Date(), DEFAULT_ZONE)}T10:00`);
  const [endLocal, setEndLocal] = useState<string>(() => `${zonedDateKey(new Date(), DEFAULT_ZONE)}T11:00`);
  const [startOccurrence, setStartOccurrence] = useState<'earlier' | 'later'>('earlier');
  const [endOccurrence, setEndOccurrence] = useState<'earlier' | 'later'>('earlier');
  const [initialEditStartLocal, setInitialEditStartLocal] = useState<string>('');
  const [initialEditEndLocal, setInitialEditEndLocal] = useState<string>('');
  const [timezone, setTimezone] = useState<string>(DEFAULT_ZONE);

  const loadEvents = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setErrorMsg(null);
    try {
      const { from, to } = getZonedFetchRange(anchorKey, viewMode, DEFAULT_ZONE);
      const data = await getCalendarEvents(from, to);
      if (seq !== requestSeqRef.current) return;
      setEvents(data);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to load calendar events.');
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [anchorKey, viewMode]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    let active = true;
    getCalendarContext()
      .then((ctx) => {
        if (!active) return;
        setCalendarContext(ctx);
        if (ctx.allowedScopes.length > 0) {
          setScope((prev) =>
            ctx.allowedScopes.includes(prev) ? prev : ctx.allowedScopes[ctx.allowedScopes.length - 1]
          );
        }
        const resolved = resolveCascadingHierarchy(ctx);
        setFacultyId(resolved.facultyId);
        setDegreeId(resolved.degreeId);
        setBatchId(resolved.batchId);
      })
      .catch(() => {
        // Fail closed: controls stay hidden if context cannot be loaded
      });
    return () => {
      active = false;
    };
  }, []);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
    setEditingEvent(null);
    const trigger = lastFocusedRef.current;
    lastFocusedRef.current = null;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => trigger.focus());
    }
  }, []);

  useEffect(() => {
    if (!isModalOpen) return;
    requestAnimationFrame(() => {
      titleInputRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, closeModal]);

  const openCreateModal = () => {
    lastFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingEvent(null);
    setFormError(null);
    setTitle('');
    setDescription('');
    setEventType('EVENT');
    const defaultScope =
      calendarContext?.allowedScopes[calendarContext.allowedScopes.length - 1] ?? 'BATCH';
    setScope(defaultScope);
    const resolved = resolveCascadingHierarchy(calendarContext);
    setFacultyId(resolved.facultyId);
    setDegreeId(resolved.degreeId);
    setBatchId(resolved.batchId);
    const tz = DEFAULT_ZONE;
    setTimezone(tz);
    const dayPrefix = selectedDayKey || zonedDateKey(new Date(), tz);
    setStartLocal(`${dayPrefix}T10:00`);
    setEndLocal(`${dayPrefix}T11:00`);
    setStartOccurrence('earlier');
    setEndOccurrence('earlier');
    setInitialEditStartLocal('');
    setInitialEditEndLocal('');
    setIsModalOpen(true);
  };

  const openEditModal = (ev: CalendarEventResponseDto) => {
    lastFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingEvent(ev);
    setFormError(null);
    setTitle(ev.title);
    setDescription(ev.description ?? '');
    setEventType(ev.eventType);
    setScope(ev.scope);
    const resolved = resolveCascadingHierarchy(calendarContext, ev.facultyId, ev.degreeId, ev.batchId);
    setFacultyId(resolved.facultyId);
    setDegreeId(resolved.degreeId);
    setBatchId(resolved.batchId);
    const tz = ev.timezone || DEFAULT_ZONE;
    setTimezone(tz);
    const startVal = utcIsoToZonedLocal(ev.startTime, tz);
    const endVal = utcIsoToZonedLocal(ev.endTime, tz);
    setStartLocal(startVal);
    setEndLocal(endVal);
    setInitialEditStartLocal(startVal);
    setInitialEditEndLocal(endVal);
    const startOccurrences = resolveZonedLocalOccurrences(startVal, tz);
    const endOccurrences = resolveZonedLocalOccurrences(endVal, tz);
    const evStartMs = new Date(ev.startTime).getTime();
    const evEndMs = new Date(ev.endTime).getTime();
    setStartOccurrence(
      startOccurrences.length > 1 && new Date(startOccurrences[1]).getTime() === evStartMs ? 'later' : 'earlier'
    );
    setEndOccurrence(
      endOccurrences.length > 1 && new Date(endOccurrences[1]).getTime() === evEndMs ? 'later' : 'earlier'
    );
    setIsModalOpen(true);
  };

  const handleNavigate = (direction: 'PREV' | 'TODAY' | 'NEXT') => {
    navigationSeqRef.current += 1;
    setStatusMsg(null);
    if (direction === 'TODAY') {
      const today = zonedDateKey(new Date(), DEFAULT_ZONE);
      setAnchorKey(today);
      setSelectedDayKey(today);
      return;
    }
    const delta = direction === 'NEXT' ? 1 : -1;
    setAnchorKey((prev) => {
      if (viewMode === 'MONTH') {
        return stepMonthDateKey(prev, delta);
      }
      if (viewMode === 'WEEK') {
        return addDaysToDateKey(prev, delta * 7);
      }
      return addDaysToDateKey(prev, delta * 14);
    });
  };

  const handleViewModeChange = (mode: CalendarViewMode) => {
    navigationSeqRef.current += 1;
    setViewMode(mode);
  };

  const handleSubmitEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setStatusMsg(null);

    const effectiveZone = timezone.trim() || DEFAULT_ZONE;
    const preserveStart =
      editingEvent !== null &&
      effectiveZone === (editingEvent.timezone || DEFAULT_ZONE) &&
      startLocal === initialEditStartLocal;
    const preserveEnd =
      editingEvent !== null &&
      effectiveZone === (editingEvent.timezone || DEFAULT_ZONE) &&
      endLocal === initialEditEndLocal;

    const startIso = preserveStart
      ? editingEvent!.startTime
      : zonedLocalToUtcIso(startLocal, effectiveZone, startOccurrence);
    const endIso = preserveEnd
      ? editingEvent!.endTime
      : zonedLocalToUtcIso(endLocal, effectiveZone, endOccurrence);
    if (!startIso || !endIso) {
      setFormError('Please provide valid start/end date/times (excluding nonexistent DST gap times) and a valid timezone.');
      return;
    }
    if (new Date(endIso) <= new Date(startIso)) {
      setFormError('End time must be after start time.');
      return;
    }

    const payload = {
      title: title.trim(),
      description: description.trim() || undefined,
      eventType,
      scope,
      facultyId:
        scope === 'FACULTY' || scope === 'DEGREE' || scope === 'BATCH'
          ? facultyId.trim() || undefined
          : undefined,
      degreeId:
        scope === 'DEGREE' || scope === 'BATCH' ? degreeId.trim() || undefined : undefined,
      batchId: scope === 'BATCH' ? batchId.trim() || undefined : undefined,
      startTime: startIso,
      endTime: endIso,
      timezone: effectiveZone,
    };

    const savedNavSeq = navigationSeqRef.current;
    setSubmitting(true);
    try {
      if (editingEvent) {
        await updateCalendarEvent(editingEvent.id, payload);
        setStatusMsg('Calendar event updated.');
      } else {
        await createCalendarEvent(payload);
        setStatusMsg('Calendar event created.');
      }
      closeModal();
      if (savedNavSeq === navigationSeqRef.current) {
        await loadEvents();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.details?.length ? `${err.message}: ${err.details.join(', ')}` : err.message);
      } else {
        setFormError(editingEvent ? 'Failed to update event.' : 'Failed to create event.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteCalendarEvent(eventId);
      setEvents((prev) => prev.filter((item) => item.id !== eventId));
      setStatusMsg('Calendar event deleted.');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to delete event.');
      }
    }
  };

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEventResponseDto[]>();
    for (const ev of events) {
      const keys = eachZonedDayKeyInRange(ev.startTime, ev.endTime, DEFAULT_ZONE);
      for (const key of keys) {
        const list = map.get(key) ?? [];
        if (!list.some((existing) => existing.id === ev.id)) {
          list.push(ev);
        }
        map.set(key, list);
      }
    }
    return map;
  }, [events]);

  const monthCells = useMemo(() => getZonedMonthCells(anchorKey), [anchorKey]);

  const weekDayKeys = useMemo(() => getZonedWeekKeys(anchorKey), [anchorKey]);

  const upcomingWeekEvents = useMemo(() => {
    const weekStartKey = startOfWeekMondayKey(anchorKey);
    const { from, to } = getZonedFetchRange(weekStartKey, 'WEEK', DEFAULT_ZONE);
    const weekStartMs = new Date(from).getTime();
    const weekEndMs = new Date(to).getTime();

    return [...events]
      .filter((ev) => {
        const t = new Date(ev.startTime).getTime();
        return t >= weekStartMs && t <= weekEndMs;
      })
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
      .slice(0, 5);
  }, [anchorKey, events]);

  const periodHeading = useMemo(() => {
    if (viewMode === 'MONTH') {
      return formatZonedDateKeyLabel(anchorKey, DEFAULT_ZONE, { month: 'long', year: 'numeric' });
    }
    if (viewMode === 'WEEK') {
      const startKey = weekDayKeys[0];
      const endKey = weekDayKeys[6];
      return `${formatZonedDateKeyLabel(startKey, DEFAULT_ZONE, { month: 'short', day: 'numeric' })} – ${formatZonedDateKeyLabel(
        endKey,
        DEFAULT_ZONE,
        { month: 'short', day: 'numeric', year: 'numeric' }
      )}`;
    }
    const endKey = addDaysToDateKey(anchorKey, 13);
    return `${formatZonedDateKeyLabel(anchorKey, DEFAULT_ZONE, {
      month: 'short',
      day: 'numeric',
    })} – ${formatZonedDateKeyLabel(endKey, DEFAULT_ZONE, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  }, [anchorKey, viewMode, weekDayKeys]);

  const eyebrowDateText = useMemo(() => {
    const formatted = formatZonedInstantLabel(
      new Date().toISOString(),
      DEFAULT_ZONE,
      { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
      'en-GB'
    );
    return `${formatted}  ✦  YOUR CAMPUS, CONNECTED`;
  }, []);

  const todayKey = zonedDateKey(new Date(), DEFAULT_ZONE);

  return (
    <div className="min-h-screen bg-[#f5f8f8] px-5 py-6 font-sans text-[#0f292e] antialiased sm:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Top Eyebrow, Title & Primary Actions */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#00798c]">
              {eyebrowDateText}
            </p>
            <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-[-0.025em] text-[#0b252a]">
              Your academic calendar
            </h1>
            <p className="mt-1 text-sm text-[#5c7277]">
              Every lecture, lab, deadline and campus event in one clear view ({DEFAULT_ZONE}).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard/slot-matcher"
              className="rounded-full border border-[#d7e5e4] bg-white px-4 py-2 text-xs font-semibold text-[#16383e] transition hover:border-[#00798c]/40 hover:bg-[#e8f4f3] hover:text-[#00798c]"
            >
              Free Slot Matcher
            </Link>
            {calendarContext?.canCreateEvents && (
              <button
                type="button"
                onClick={openCreateModal}
                className="rounded-full bg-[#00798c] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#006373]"
              >
                + Add Event
              </button>
            )}
          </div>
        </div>

        {/* Feedback Banners */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="rounded-2xl border border-[#bce0dc] bg-[#e3f2f1] px-4 py-3 text-sm font-medium text-[#006d77]">
            {statusMsg}
          </div>
        )}

        {/* Main Calendar Card */}
        <div className="rounded-[24px] border border-[#e3eceb] bg-white p-5 shadow-[0_2px_12px_rgba(11,37,42,0.03)] sm:p-6">
          {/* Card Header: Month/Range + Prev/Today/Next + View Switcher */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold tracking-[-0.015em] text-[#0b252a]">
              {periodHeading}
            </h2>

            <div className="flex flex-wrap items-center gap-3">
              {/* View Switcher Pills (Month / Week / Agenda) */}
              <div className="inline-flex items-center gap-1 rounded-full bg-[#f0f4f4] p-1">
                {(
                  [
                    { mode: 'MONTH', label: 'Month' },
                    { mode: 'WEEK', label: 'Week' },
                    { mode: 'AGENDA', label: 'Agenda' },
                  ] as const
                ).map(({ mode, label }) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleViewModeChange(mode)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      viewMode === mode
                        ? 'bg-[#00798c] text-white'
                        : 'text-[#5a6f74] hover:text-[#0b252a]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* < Today > Stepper */}
              <div className="inline-flex items-center gap-1 rounded-full border border-[#e3eceb] bg-[#f9fbfb] px-2 py-1 text-xs font-semibold text-[#00798c]">
                <button
                  type="button"
                  onClick={() => handleNavigate('PREV')}
                  aria-label="Previous period"
                  className="rounded-full px-2 py-1 text-[#00798c] transition hover:bg-[#e3f2f1]"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('TODAY')}
                  className="rounded-full px-2.5 py-1 text-[#00798c] transition hover:bg-[#e3f2f1]"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('NEXT')}
                  aria-label="Next period"
                  className="rounded-full px-2 py-1 text-[#00798c] transition hover:bg-[#e3f2f1]"
                >
                  ›
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-[#e8f0ef] bg-[#f9fbfb] py-12 text-center text-sm font-medium text-[#64797e]">
              Loading scoped calendar events...
            </div>
          ) : viewMode === 'MONTH' ? (
            <div>
              {/* Weekday Headers */}
              <div className="mb-2 grid grid-cols-7 gap-2 text-center text-[11px] font-bold uppercase tracking-[0.06em] text-[#6a7e83]">
                {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((d) => (
                  <div key={d} className="py-1.5">
                    {d}
                  </div>
                ))}
              </div>

              {/* Rounded Day Tiles */}
              <div className="grid grid-cols-7 gap-2">
                {monthCells.map(({ key, dayNumber, inMonth }) => {
                  const dayEvents = eventsByDay.get(key) ?? [];
                  const isToday = key === todayKey;
                  const isSelected = key === selectedDayKey;

                  return (
                    <div
                      key={key}
                      onClick={() => setSelectedDayKey(key)}
                      className={`min-h-[96px] cursor-pointer rounded-2xl border p-2.5 transition ${
                        isSelected
                          ? 'border-[#9ed4ce] bg-[#dff1ef]/80'
                          : isToday
                          ? 'border-[#b7ddd9] bg-[#e9f5f4]/60'
                          : inMonth
                          ? 'border-[#edf3f2] bg-[#f7fafa] hover:border-[#cfe3e0] hover:bg-[#f2f8f7]'
                          : 'border-transparent bg-[#fbfcfc] text-[#a6b5b9]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span
                          className={`text-xs font-bold ${
                            isSelected || isToday
                              ? 'text-[#00798c]'
                              : inMonth
                              ? 'text-[#1c363b]'
                              : 'text-[#aebcc0]'
                          }`}
                        >
                          {dayNumber}
                        </span>
                        {dayEvents.length > 0 && (
                          <span className="text-[10px] font-semibold text-[#00798c]">
                            {dayEvents.length} {dayEvents.length === 1 ? 'event' : 'events'}
                          </span>
                        )}
                      </div>

                      {/* Event Chips + Indicator Dot */}
                      <div className="mt-1.5 space-y-1">
                        {dayEvents.slice(0, 2).map((ev) => (
                          <div
                            key={ev.id}
                            className="group flex items-center justify-between gap-1 rounded-md bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#006d77] ring-1 ring-[#cce5e2]"
                          >
                            <span className="truncate">{ev.title}</span>
                            {ev.canModify && (
                              <span className="hidden items-center gap-1 group-hover:inline-flex">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditModal(ev);
                                  }}
                                  title="Edit event"
                                  className="text-[#5c7277] hover:text-[#00798c]"
                                >
                                  ✎
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleDeleteEvent(ev.id);
                                  }}
                                  title="Delete event"
                                  className="text-[#5c7277] hover:text-rose-600"
                                >
                                  ×
                                </button>
                              </span>
                            )}
                          </div>
                        ))}
                        {dayEvents.length > 2 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDayKey(key);
                            }}
                            className="text-[10px] font-semibold text-[#00798c] underline-offset-2 hover:underline"
                          >
                            +{dayEvents.length - 2} more
                          </button>
                        )}
                        {dayEvents.length > 0 && (
                          <span className="mt-1 inline-block h-1.5 w-1.5 rounded-full bg-[#38a3a5]" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Selected Day Details Panel (surfaces all events including +N more) */}
              <div className="mt-5 rounded-2xl border border-[#e3eceb] bg-[#f9fbfb] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[#00798c]">
                    Events on {selectedDayKey}
                  </h3>
                  <span className="text-xs font-semibold text-[#64797e]">
                    {(eventsByDay.get(selectedDayKey) ?? []).length} scheduled
                  </span>
                </div>
                {(eventsByDay.get(selectedDayKey) ?? []).length === 0 ? (
                  <p className="text-xs text-[#7c9095]">No events scheduled for this day.</p>
                ) : (
                  <div className="space-y-2">
                    {(eventsByDay.get(selectedDayKey) ?? []).map((ev) => {
                      const badge = EVENT_TYPE_BADGES[ev.eventType];
                      return (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce8e7] bg-white px-3.5 py-2.5 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-[#0b252a]">{ev.title}</span>
                              <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.classes}`}>
                                {badge.label}
                              </span>
                              <span className="rounded border border-slate-200 bg-[#f7fafa] px-1.5 py-0.5 text-[10px] font-medium text-[#5c7277]">
                                {SCOPE_LABELS[ev.scope]}
                              </span>
                            </div>
                            <div className="text-[11px] font-semibold text-[#00798c]">
                              {formatTimeRange(ev.startTime, ev.endTime, ev.timezone)} ({ev.timezone})
                            </div>
                            {ev.description && <p className="text-[11px] text-[#5c7277]">{ev.description}</p>}
                          </div>
                          {ev.canModify && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditModal(ev)}
                                className="rounded-full border border-[#cce5e2] bg-[#e9f5f4] px-3 py-1 text-[11px] font-semibold text-[#00798c] transition hover:bg-[#d8eeec]"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteEvent(ev.id)}
                                className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : viewMode === 'WEEK' ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
              {weekDayKeys.map((key) => {
                const dayEvents = eventsByDay.get(key) ?? [];
                const isToday = key === todayKey;

                return (
                  <div
                    key={key}
                    className={`flex min-h-[210px] flex-col rounded-2xl border p-3 ${
                      isToday
                        ? 'border-[#9ed4ce] bg-[#e6f4f2]/70'
                        : 'border-[#edf3f2] bg-[#f7fafa]'
                    }`}
                  >
                    <div className="mb-2.5 flex items-center justify-between border-b border-[#e5eeed] pb-2">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#64797e]">
                          {formatZonedDateKeyLabel(key, DEFAULT_ZONE, { weekday: 'short' })}
                        </div>
                        <div
                          className={`text-sm font-bold ${
                            isToday ? 'text-[#00798c]' : 'text-[#0b252a]'
                          }`}
                        >
                          {formatZonedDateKeyLabel(key, DEFAULT_ZONE, { month: 'short', day: 'numeric' })}
                        </div>
                      </div>
                      {isToday && (
                        <span className="rounded-full bg-[#dff1ef] px-2 py-0.5 text-[10px] font-bold text-[#00798c]">
                          Today
                        </span>
                      )}
                    </div>

                    <div className="flex-1 space-y-2">
                      {dayEvents.length === 0 ? (
                        <p className="text-xs text-[#7c9095]">No events</p>
                      ) : (
                        dayEvents.map((ev) => {
                          const badge = EVENT_TYPE_BADGES[ev.eventType];
                          return (
                            <div
                              key={ev.id}
                              className="rounded-xl border border-[#cde5e2] bg-white p-2.5 text-xs"
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-semibold text-[#0b252a]">{ev.title}</span>
                                {ev.canModify && (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(ev)}
                                      className="font-semibold text-[#7c9095] hover:text-[#00798c]"
                                      title="Edit event"
                                    >
                                      ✎
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteEvent(ev.id)}
                                      className="font-semibold text-[#7c9095] hover:text-rose-600"
                                      title="Delete event"
                                    >
                                      ×
                                    </button>
                                  </div>
                                )}
                              </div>
                              <div className="mt-1 text-[11px] font-semibold text-[#00798c]">
                                {formatTimeRange(ev.startTime, ev.endTime, ev.timezone)}
                              </div>
                              <div className="mt-2 flex flex-wrap gap-1">
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.classes}`}
                                >
                                  {badge.label}
                                </span>
                                <span className="rounded border border-slate-200 bg-[#f7fafa] px-1.5 py-0.5 text-[10px] font-medium text-[#5c7277]">
                                  {ev.scope}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* AGENDA VIEW */
            <div className="space-y-2.5">
              {events.length === 0 ? (
                <p className="rounded-2xl border border-[#edf3f2] bg-[#f7fafa] py-8 text-center text-sm text-[#64797e]">
                  No scheduled events in this 14-day agenda window.
                </p>
              ) : (
                events.map((ev) => {
                  const badge = EVENT_TYPE_BADGES[ev.eventType];
                  return (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7f0ef] bg-[#f7fafa] p-4 transition hover:border-[#b7ddd9] hover:bg-[#eff8f7]"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#0b252a]">{ev.title}</span>
                          <span
                            className={`rounded border px-2 py-0.5 text-xs font-medium ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                          <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-[#5c7277]">
                            {SCOPE_LABELS[ev.scope]}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[#00798c]">
                          {formatZonedInstantLabel(ev.startTime, DEFAULT_ZONE, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}{' '}
                          · {formatTimeRange(ev.startTime, ev.endTime, ev.timezone)}
                        </div>
                        {ev.description && (
                          <p className="text-xs text-[#5c7277]">{ev.description}</p>
                        )}
                      </div>

                      {ev.canModify && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(ev)}
                            className="rounded-full border border-[#cce5e2] bg-[#e9f5f4] px-3.5 py-1.5 text-xs font-semibold text-[#00798c] transition hover:bg-[#d8eeec]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteEvent(ev.id)}
                            className="rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Upcoming This Week Card (Matches Reference Calendar Footer) */}
        <div className="rounded-[24px] border border-[#e3eceb] bg-white p-5 shadow-[0_2px_12px_rgba(11,37,42,0.03)] sm:px-6">
          <h3 className="mb-3.5 text-base font-bold text-[#0b252a]">Upcoming this week</h3>
          {upcomingWeekEvents.length === 0 ? (
            <p className="text-xs text-[#64797e]">
              No events scheduled in the selected week yet. Use <span className="font-semibold text-[#00798c]">+ Add Event</span> to create one.
            </p>
          ) : (
            <ul className="divide-y divide-[#edf3f2]">
              {upcomingWeekEvents.map((ev) => {
                const dayLabel = formatZonedInstantLabel(ev.startTime, DEFAULT_ZONE, {
                  weekday: 'short',
                  day: 'numeric',
                }).toUpperCase();
                return (
                  <li
                    key={ev.id}
                    className="flex flex-wrap items-center gap-4 py-2.5 text-xs first:pt-0 last:pb-0"
                  >
                    <span className="w-16 font-bold uppercase tracking-wide text-[#00798c]">
                      {dayLabel}
                    </span>
                    <span className="w-14 font-medium text-[#7c9095]">
                      {formatShortTime(ev.startTime, ev.timezone)}
                    </span>
                    <span className="font-semibold text-[#0b252a]">{ev.title}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Create / Edit Event Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0b252a]/35 p-3 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-event-dialog-title"
            className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto rounded-[24px] border border-[#e3eceb] bg-white p-5 text-[#0b252a] shadow-xl sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#edf3f2] pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#00798c]">
                  Academic Calendar
                </p>
                <h2 id="calendar-event-dialog-title" className="text-lg font-bold text-[#0b252a]">
                  {editingEvent ? 'Edit Calendar Event' : 'Create Calendar Event'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={closeModal}
                className="rounded-full bg-[#f3f7f7] px-2.5 py-1 text-sm font-semibold text-[#5c7277] transition hover:bg-[#e3f2f1] hover:text-[#00798c]"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {formError}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitEvent(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="calendar-event-title"
                  className="mb-1 block text-xs font-semibold text-[#16383e]"
                >
                  Title *
                </label>
                <input
                  ref={titleInputRef}
                  id="calendar-event-title"
                  type="text"
                  required
                  maxLength={255}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., IN2201 Sprint 2 Demo"
                  className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] placeholder:text-[#8b9fa4] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="calendar-event-type"
                    className="mb-1 block text-xs font-semibold text-[#16383e]"
                  >
                    Event Type *
                  </label>
                  <select
                    id="calendar-event-type"
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as EventType)}
                    className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                  >
                    <option value="EVENT">Event</option>
                    <option value="LECTURE">Lecture</option>
                    <option value="EXAM">Exam</option>
                    <option value="DEADLINE">Deadline</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="calendar-event-scope"
                    className="mb-1 block text-xs font-semibold text-[#16383e]"
                  >
                    Scope *
                  </label>
                  <select
                    id="calendar-event-scope"
                    value={scope}
                    onChange={(e) => setScope(e.target.value as EventScope)}
                    className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                  >
                    {(calendarContext?.allowedScopes ?? ['BATCH']).map((allowed) => (
                      <option key={allowed} value={allowed}>
                        {SCOPE_LABELS[allowed]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(scope === 'FACULTY' || scope === 'DEGREE' || scope === 'BATCH') && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="calendar-event-faculty"
                      className="mb-1 block text-xs font-semibold text-[#16383e]"
                    >
                      Faculty
                    </label>
                    <select
                      id="calendar-event-faculty"
                      value={facultyId}
                      onChange={(e) => {
                        const nextFacultyId = e.target.value;
                        setFacultyId(nextFacultyId);
                        const matchingDegree = calendarContext?.degrees.find((d) => d.facultyId === nextFacultyId);
                        setDegreeId(matchingDegree?.id ?? '');
                        const matchingBatch = calendarContext?.batches.find(
                          (b) => b.facultyId === nextFacultyId && b.degreeId === (matchingDegree?.id ?? '')
                        );
                        setBatchId(matchingBatch?.id ?? '');
                      }}
                      className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-2.5 py-1.5 text-xs text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                    >
                      {(calendarContext?.faculties ?? []).map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {(scope === 'DEGREE' || scope === 'BATCH') && (
                    <div>
                      <label
                        htmlFor="calendar-event-degree"
                        className="mb-1 block text-xs font-semibold text-[#16383e]"
                      >
                        Degree
                      </label>
                      <select
                        id="calendar-event-degree"
                        value={degreeId}
                        onChange={(e) => {
                          const nextDegreeId = e.target.value;
                          setDegreeId(nextDegreeId);
                          const matchingBatch = calendarContext?.batches.find((b) => b.degreeId === nextDegreeId);
                          setBatchId(matchingBatch?.id ?? '');
                        }}
                        className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-2.5 py-1.5 text-xs text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                      >
                        {(calendarContext?.degrees ?? [])
                          .filter((d) => !facultyId || d.facultyId === facultyId)
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                  {scope === 'BATCH' && (
                    <div>
                      <label
                        htmlFor="calendar-event-batch"
                        className="mb-1 block text-xs font-semibold text-[#16383e]"
                      >
                        Batch
                      </label>
                      <select
                        id="calendar-event-batch"
                        value={batchId}
                        onChange={(e) => setBatchId(e.target.value)}
                        className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-2.5 py-1.5 text-xs text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                      >
                        {(calendarContext?.batches ?? [])
                          .filter((b) => !degreeId || b.degreeId === degreeId)
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} ({b.year})
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="calendar-event-start"
                    className="mb-1 block text-xs font-semibold text-[#16383e]"
                  >
                    Start Time *
                  </label>
                  <input
                    id="calendar-event-start"
                    type="datetime-local"
                    required
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                  />
                  {resolveZonedLocalOccurrences(startLocal, timezone.trim() || DEFAULT_ZONE).length > 1 && (
                    <select
                      aria-label="Start time DST occurrence"
                      value={startOccurrence}
                      onChange={(e) => setStartOccurrence(e.target.value as 'earlier' | 'later')}
                      className="mt-1.5 w-full rounded-lg border border-[#d6e4e3] bg-[#f9fbfb] px-2.5 py-1 text-xs text-[#0b252a]"
                    >
                      <option value="earlier">First occurrence (Daylight)</option>
                      <option value="later">Second occurrence (Standard)</option>
                    </select>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="calendar-event-end"
                    className="mb-1 block text-xs font-semibold text-[#16383e]"
                  >
                    End Time *
                  </label>
                  <input
                    id="calendar-event-end"
                    type="datetime-local"
                    required
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                  />
                  {resolveZonedLocalOccurrences(endLocal, timezone.trim() || DEFAULT_ZONE).length > 1 && (
                    <select
                      aria-label="End time DST occurrence"
                      value={endOccurrence}
                      onChange={(e) => setEndOccurrence(e.target.value as 'earlier' | 'later')}
                      className="mt-1.5 w-full rounded-lg border border-[#d6e4e3] bg-[#f9fbfb] px-2.5 py-1 text-xs text-[#0b252a]"
                    >
                      <option value="earlier">First occurrence (Daylight)</option>
                      <option value="later">Second occurrence (Standard)</option>
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="calendar-event-timezone"
                  className="mb-1 block text-xs font-semibold text-[#16383e]"
                >
                  Timezone
                </label>
                <input
                  id="calendar-event-timezone"
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="calendar-event-description"
                  className="mb-1 block text-xs font-semibold text-[#16383e]"
                >
                  Description
                </label>
                <textarea
                  id="calendar-event-description"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional details..."
                  className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] placeholder:text-[#8b9fa4] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-full border border-[#d6e4e3] bg-white px-4 py-2 text-xs font-semibold text-[#16383e] transition hover:bg-[#f5f8f8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#00798c] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#006373] disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : editingEvent ? 'Save Changes' : 'Create Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}