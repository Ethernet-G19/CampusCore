import type {
  BusySlotRequestDto,
  BusySlotResponseDto,
  CalendarContextDto,
  CalendarEventRequestDto,
  CalendarEventResponseDto,
  SlotMatchRequestDto,
  SlotMatchResponseDto,
} from '@/types/calendar';
import { ApiError } from './api';

let refreshInFlight: Promise<void> | null = null;

async function send(url: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'Connection Failed', 'Unable to reach the Calendar service');
  }
}

async function refreshOnce(): Promise<void> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await send('/api/auth/refresh', { method: 'POST' });
      if (!response.ok) {
        throw new ApiError(
          response.status,
          'Session Error',
          response.status === 401 ? 'Please sign in again' : 'Session renewal unavailable; please try again'
        );
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function calendarRequest<T>(url: string, options: RequestInit): Promise<T> {
  let response = await send(url, options);
  if (response.status === 401) {
    await refreshOnce();
    response = await send(url, options);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errObj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    throw new ApiError(
      response.status,
      typeof errObj.error === 'string' ? errObj.error : 'Request Failed',
      typeof errObj.message === 'string' ? errObj.message : 'Calendar request failed',
      Array.isArray(errObj.details)
        ? errObj.details.filter((d): d is string => typeof d === 'string')
        : undefined
    );
  }
  return data as T;
}

export function getCalendarContext(): Promise<CalendarContextDto> {
  return calendarRequest<CalendarContextDto>('/api/calendar/context', { method: 'GET' });
}

export function getCalendarEvents(from: string, to: string): Promise<CalendarEventResponseDto[]> {
  const qs = `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  return calendarRequest<CalendarEventResponseDto[]>(`/api/calendar/events${qs}`, { method: 'GET' });
}

export function createCalendarEvent(payload: CalendarEventRequestDto): Promise<CalendarEventResponseDto> {
  return calendarRequest<CalendarEventResponseDto>('/api/calendar/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateCalendarEvent(
  id: string,
  payload: CalendarEventRequestDto
): Promise<CalendarEventResponseDto> {
  return calendarRequest<CalendarEventResponseDto>(`/api/calendar/events/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteCalendarEvent(id: string): Promise<void> {
  return calendarRequest<void>(`/api/calendar/events/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function getMyBusySlots(): Promise<BusySlotResponseDto[]> {
  return calendarRequest<BusySlotResponseDto[]>('/api/slot-matcher/my-slots', { method: 'GET' });
}

export function createMyBusySlot(payload: BusySlotRequestDto): Promise<BusySlotResponseDto> {
  return calendarRequest<BusySlotResponseDto>('/api/slot-matcher/my-slots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteMyBusySlot(id: string): Promise<void> {
  return calendarRequest<void>(`/api/slot-matcher/my-slots/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function searchFreeSlots(payload: SlotMatchRequestDto): Promise<SlotMatchResponseDto> {
  return calendarRequest<SlotMatchResponseDto>('/api/slot-matcher/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}