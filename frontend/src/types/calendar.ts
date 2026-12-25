export type EventType = 'EXAM' | 'LECTURE' | 'EVENT' | 'DEADLINE';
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
  canModify: boolean;
  createdAt: string;
}

export interface CalendarContextOptionDto {
  id: string;
  name: string;
}

export interface CalendarDegreeOptionDto {
  id: string;
  name: string;
  facultyId: string;
}

export interface CalendarBatchOptionDto {
  id: string;
  name: string;
  year: string;
  degreeId: string;
  facultyId: string;
}

export interface CalendarContextDto {
  displayName: string;
  role: 'SYSTEM_ADMIN' | 'FACULTY_ADMIN' | 'MAIN_REP' | 'SUB_REP' | 'STUDENT';
  canCreateEvents: boolean;
  allowedScopes: EventScope[];
  facultyId: string | null;
  facultyName: string | null;
  degreeId: string | null;
  degreeName: string | null;
  batchId: string | null;
  batchName: string | null;
  faculties: CalendarContextOptionDto[];
  degrees: CalendarDegreeOptionDto[];
  batches: CalendarBatchOptionDto[];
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
  minDurationMinutes?: number;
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

export interface SlotMatcherConsentDto {
  consented: boolean;
  updatedAt: string | null;
}