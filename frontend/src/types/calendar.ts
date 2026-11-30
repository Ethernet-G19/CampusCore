export type EventType = 'EXAM' | 'ASSIGNMENT' | 'LECTURE' | 'EVENT' | 'DEADLINE';
export type EventScope = 'GENERAL' | 'FACULTY' | 'DEGREE' | 'BATCH';

export interface CalendarEventResponseDto {
  id: string;
  title: string;
  description: string | null;
  eventType: EventType;
  scope: EventScope;
  facultyId: string | null;
  facultyName: string | null;
  degreeId: string | null;
  degreeName: string | null;
  batchId: string | null;
  batchName: string | null;
  startTime: string;
  endTime: string;
  timezone: string;
  createdById: string | null;
  createdByEmail: string | null;
  createdAt: string;
}

export interface CalendarEventRequestDto {
  title: string;
  description?: string;
  eventType: EventType;
  scope: EventScope;
  facultyId?: string;
  degreeId?: string;
  batchId?: string;
  startTime: string;
  endTime: string;
  timezone?: string;
}

export interface BusySlotResponseDto {
  id: string;
  dayOfWeek: number; // 1 (Mon) .. 7 (Sun)
  startTime: string; // HH:mm[:ss]
  endTime: string;   // HH:mm[:ss]
  zoneId: string;
  active: boolean;
  createdAt: string;
}

export interface BusySlotRequestDto {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  zoneId?: string;
  isActive?: boolean;
}

export interface SlotMatchRequestDto {
  batchId?: string;
  from: string;
  to: string;
  minDurationMinutes: number;
  zoneId?: string;
}

export interface FreeSlotDto {
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export interface SlotMatchResponseDto {
  batchId: string;
  windowStart: string;
  windowEnd: string;
  zoneId: string;
  minDurationMinutes: number;
  participantCount: number;
  statusNote: string;
  freeSlots: FreeSlotDto[];
}