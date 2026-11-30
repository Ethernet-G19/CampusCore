'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEvents,
} from '@/services/calendarService';
import { ApiError } from '@/services/api';
import type {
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
  ASSIGNMENT: {
    label: 'Assignment',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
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

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function startOfWeekMonday(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function getFetchRange(anchor: Date, mode: CalendarViewMode): { from: string; to: string } {
  if (mode === 'WEEK') {
    const start = startOfWeekMonday(anchor);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { from: start.toISOString(), to: endOfDay(end).toISOString() };
  }
  if (mode === 'AGENDA') {
    const start = startOfDay(anchor);
    const end = new Date(start);
    end.setDate(start.getDate() + 13);
    return { from: start.toISOString(), to: endOfDay(end).toISOString() };
  }
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const lastOfMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const gridStart = startOfWeekMonday(firstOfMonth);
  const gridEnd = new Date(lastOfMonth);
  const trailing = 7 - (gridEnd.getDay() === 0 ? 7 : gridEnd.getDay());
  gridEnd.setDate(gridEnd.getDate() + trailing);
  return { from: startOfDay(gridStart).toISOString(), to: endOfDay(gridEnd).toISOString() };
}

function formatTimeRange(startIso: string, endIso: string, zoneId: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: zoneId || DEFAULT_ZONE,
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${fmt.format(new Date(startIso))} – ${fmt.format(new Date(endIso))}`;
  } catch {
    return `${new Date(startIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – ${new Date(
      endIso
    ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
}

function formatShortTime(startIso: string, zoneId: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: zoneId || DEFAULT_ZONE,
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(startIso));
  } catch {
    return new Date(startIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function dateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function AcademicCalendarView() {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('MONTH');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => dateKey(new Date()));
  const [events, setEvents] = useState<CalendarEventResponseDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Event creation modal state
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [eventType, setEventType] = useState<EventType>('EVENT');
  const [scope, setScope] = useState<EventScope>('BATCH');
  const [facultyId, setFacultyId] = useState<string>('');
  const [degreeId, setDegreeId] = useState<string>('');
  const [batchId, setBatchId] = useState<string>('');
  const [startLocal, setStartLocal] = useState<string>(() => {
    const d = new Date();
    d.setHours(10, 0, 0, 0);
    return toDatetimeLocalValue(d);
  });
  const [endLocal, setEndLocal] = useState<string>(() => {
    const d = new Date();
    d.setHours(11, 0, 0, 0);
    return toDatetimeLocalValue(d);
  });
  const [timezone, setTimezone] = useState<string>(DEFAULT_ZONE);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { from, to } = getFetchRange(anchorDate, viewMode);
      const data = await getCalendarEvents(from, to);
      setEvents(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to load calendar events.');
      }
    } finally {
      setLoading(false);
    }
  }, [anchorDate, viewMode]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleNavigate = (direction: 'PREV' | 'TODAY' | 'NEXT') => {
    setStatusMsg(null);
    if (direction === 'TODAY') {
      const now = new Date();
      setAnchorDate(now);
      setSelectedDayKey(dateKey(now));
      return;
    }
    const delta = direction === 'NEXT' ? 1 : -1;
    setAnchorDate((prev) => {
      const next = new Date(prev);
      if (viewMode === 'MONTH') {
        next.setMonth(prev.getMonth() + delta);
      } else if (viewMode === 'WEEK') {
        next.setDate(prev.getDate() + delta * 7);
      } else {
        next.setDate(prev.getDate() + delta * 14);
      }
      return next;
    });
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setStatusMsg(null);

    const parsedStart = new Date(startLocal);
    const parsedEnd = new Date(endLocal);
    if (Number.isNaN(parsedStart.getTime()) || Number.isNaN(parsedEnd.getTime())) {
      setFormError('Please provide valid start and end date/times.');
      return;
    }
    if (parsedEnd <= parsedStart) {
      setFormError('End time must be after start time.');
      return;
    }

    setSubmitting(true);
    try {
      await createCalendarEvent({
        title: title.trim(),
        description: description.trim() || undefined,
        eventType,
        scope,
        facultyId: facultyId.trim() || undefined,
        degreeId: degreeId.trim() || undefined,
        batchId: batchId.trim() || undefined,
        startTime: parsedStart.toISOString(),
        endTime: parsedEnd.toISOString(),
        timezone: timezone.trim() || DEFAULT_ZONE,
      });
      setIsModalOpen(false);
      setTitle('');
      setDescription('');
      setFacultyId('');
      setDegreeId('');
      setBatchId('');
      setStatusMsg('Calendar event created.');
      await loadEvents();
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.details?.length ? `${err.message}: ${err.details.join(', ')}` : err.message);
      } else {
        setFormError('Failed to create event.');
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
      const key = dateKey(new Date(ev.startTime));
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return map;
  }, [events]);

  const monthCells = useMemo(() => {
    const firstOfMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const lastOfMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0);
    const gridStart = startOfWeekMonday(firstOfMonth);
    const gridEnd = new Date(lastOfMonth);
    const trailing = 7 - (gridEnd.getDay() === 0 ? 7 : gridEnd.getDay());
    gridEnd.setDate(gridEnd.getDate() + trailing);

    const days: { date: Date; inMonth: boolean }[] = [];
    const cursor = new Date(gridStart);
    while (cursor <= gridEnd) {
      days.push({
        date: new Date(cursor),
        inMonth: cursor.getMonth() === anchorDate.getMonth(),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }, [anchorDate]);

  const weekDays = useMemo(() => {
    const monday = startOfWeekMonday(anchorDate);
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      return d;
    });
  }, [anchorDate]);

  const upcomingWeekEvents = useMemo(() => {
    const weekStart = startOfWeekMonday(anchorDate).getTime();
    const weekEnd = endOfDay(
      new Date(
        new Date(weekStart).getFullYear(),
        new Date(weekStart).getMonth(),
        new Date(weekStart).getDate() + 6
      )
    ).getTime();

    return [...events]
      .filter((ev) => {
        const t = new Date(ev.startTime).getTime();
        return t >= weekStart && t <= weekEnd;
      })
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
      .slice(0, 5);
  }, [anchorDate, events]);

  const periodHeading = useMemo(() => {
    if (viewMode === 'MONTH') {
      return anchorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
    if (viewMode === 'WEEK') {
      const start = weekDays[0];
      const end = weekDays[6];
      return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString(
        'en-US',
        { month: 'short', day: 'numeric', year: 'numeric' }
      )}`;
    }
    const start = startOfDay(anchorDate);
    const end = new Date(start);
    end.setDate(start.getDate() + 13);
    return `${start.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  }, [anchorDate, viewMode, weekDays]);

  const eyebrowDateText = useMemo(() => {
    const formatted = new Date().toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return `${formatted}  ✦  YOUR CAMPUS, CONNECTED`;
  }, []);

  const todayKey = dateKey(new Date());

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
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setIsModalOpen(true);
              }}
              className="rounded-full bg-[#00798c] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#006373]"
            >
              + Add Event
            </button>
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
                    onClick={() => setViewMode(mode)}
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
                {monthCells.map(({ date, inMonth }) => {
                  const key = dateKey(date);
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
                          {date.getDate()}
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
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteEvent(ev.id);
                              }}
                              title="Delete event"
                              className="hidden text-[#5c7277] hover:text-rose-600 group-hover:inline"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                        {dayEvents.length > 2 && (
                          <div className="text-[10px] font-medium text-[#00798c]">
                            +{dayEvents.length - 2} more
                          </div>
                        )}
                        {dayEvents.length > 0 && (
                          <span className="mt-1 inline-block h-1.5 w-1.5 rounded-full bg-[#38a3a5]" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : viewMode === 'WEEK' ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
              {weekDays.map((day) => {
                const key = dateKey(day);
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
                          {day.toLocaleDateString('en-US', { weekday: 'short' })}
                        </div>
                        <div
                          className={`text-sm font-bold ${
                            isToday ? 'text-[#00798c]' : 'text-[#0b252a]'
                          }`}
                        >
                          {day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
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
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteEvent(ev.id)}
                                  className="font-semibold text-[#7c9095] hover:text-rose-600"
                                  title="Delete event"
                                >
                                  ×
                                </button>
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
                          {new Date(ev.startTime).toLocaleDateString('en-US', {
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

                      <button
                        type="button"
                        onClick={() => void handleDeleteEvent(ev.id)}
                        className="rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        Delete
                      </button>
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
                const startDate = new Date(ev.startTime);
                const dayLabel = startDate
                  .toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' })
                  .toUpperCase();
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

      {/* Create Event Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b252a]/35 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-[24px] border border-[#e3eceb] bg-white p-6 text-[#0b252a] shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#edf3f2] pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#00798c]">
                  Academic Calendar
                </p>
                <h2 className="text-lg font-bold text-[#0b252a]">Create Calendar Event</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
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

            <form onSubmit={(e) => void handleCreateEvent(e)} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#16383e]">Title *</label>
                <input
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
                  <label className="mb-1 block text-xs font-semibold text-[#16383e]">
                    Event Type *
                  </label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as EventType)}
                    className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                  >
                    <option value="EVENT">Event</option>
                    <option value="LECTURE">Lecture</option>
                    <option value="EXAM">Exam</option>
                    <option value="ASSIGNMENT">Assignment</option>
                    <option value="DEADLINE">Deadline</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#16383e]">Scope *</label>
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as EventScope)}
                    className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                  >
                    <option value="BATCH">Batch</option>
                    <option value="DEGREE">Degree</option>
                    <option value="FACULTY">Faculty</option>
                    <option value="GENERAL">General</option>
                  </select>
                </div>
              </div>

              {(scope === 'FACULTY' || scope === 'DEGREE' || scope === 'BATCH') && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#16383e]">
                      Faculty ID
                    </label>
                    <input
                      type="text"
                      value={facultyId}
                      onChange={(e) => setFacultyId(e.target.value)}
                      placeholder="UUID (optional)"
                      className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-2.5 py-1.5 text-xs text-[#0b252a] placeholder:text-[#8b9fa4] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                    />
                  </div>
                  {(scope === 'DEGREE' || scope === 'BATCH') && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#16383e]">
                        Degree ID
                      </label>
                      <input
                        type="text"
                        value={degreeId}
                        onChange={(e) => setDegreeId(e.target.value)}
                        placeholder="UUID (optional)"
                        className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-2.5 py-1.5 text-xs text-[#0b252a] placeholder:text-[#8b9fa4] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                      />
                    </div>
                  )}
                  {scope === 'BATCH' && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#16383e]">
                        Batch ID
                      </label>
                      <input
                        type="text"
                        value={batchId}
                        onChange={(e) => setBatchId(e.target.value)}
                        placeholder="UUID (optional)"
                        className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-2.5 py-1.5 text-xs text-[#0b252a] placeholder:text-[#8b9fa4] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#16383e]">
                    Start Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#16383e]">
                    End Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#16383e]">Timezone</label>
                <input
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-xl border border-[#d6e4e3] bg-[#f9fbfb] px-3 py-2 text-sm text-[#0b252a] focus:border-[#00798c] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00798c]/15"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#16383e]">
                  Description
                </label>
                <textarea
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
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-full border border-[#d6e4e3] bg-white px-4 py-2 text-xs font-semibold text-[#16383e] transition hover:bg-[#f5f8f8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#00798c] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#006373] disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Create Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}