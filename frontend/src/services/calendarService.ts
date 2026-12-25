import type {
  BusySlotRequestDto,
  BusySlotResponseDto,
  CalendarContextDto,
  CalendarEventRequestDto,
  CalendarEventResponseDto,
  SlotMatcherConsentDto,
  SlotMatchRequestDto,
  SlotMatchResponseDto,
} from '@/types/calendar';
import { ApiError } from './api';
import { requestWithRefresh } from './refresh-client';

async function calendarRequest<T>(url: string, options: RequestInit): Promise<T> {
  const response = await requestWithRefresh(url, options);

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

export function getSlotMatcherConsent(): Promise<SlotMatcherConsentDto> {
  return calendarRequest<SlotMatcherConsentDto>('/api/slot-matcher/consent', { method: 'GET' });
}

export function updateSlotMatcherConsent(consented: boolean): Promise<SlotMatcherConsentDto> {
  return calendarRequest<SlotMatcherConsentDto>('/api/slot-matcher/consent', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ consented }),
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
  const minDurationMinutes = payload.minDurationMinutes ?? 30;
  if (!Number.isFinite(minDurationMinutes) || !Number.isInteger(minDurationMinutes) || minDurationMinutes < 15) {
    return Promise.reject(
      new ApiError(400, 'Bad Request', 'Minimum meeting duration must be at least 15 minutes.')
    );
  }
  if (minDurationMinutes > 1440) {
    return Promise.reject(
      new ApiError(400, 'Bad Request', 'Minimum meeting duration must not exceed 1440 minutes.')
    );
  }
  return calendarRequest<SlotMatchResponseDto>('/api/slot-matcher/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, minDurationMinutes }),
  });
}