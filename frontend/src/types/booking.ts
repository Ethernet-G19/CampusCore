import type { NoticeSession } from './notice-context';

export type BookingSession = NoticeSession;
export type BookingStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export interface Facility {
  id: string; name: string; location: string; description: string | null; capacity: number;
  facultyId: string; facultyName: string; active: boolean;
}
export interface FacilityInput { name: string; location: string; description: string | null; capacity: number; facultyId: string }
export interface FacilityUpdate { name?: string; location?: string; description?: string; capacity?: number; active?: boolean }
export interface BookingInput { facilityId: string; startTime: string; endTime: string; purpose: string }
export interface Booking extends BookingInput {
  id: string; facilityName: string; facultyId: string; requesterId: string; reviewerId: string | null;
  requesterName?: string;
  status: BookingStatus; createdAt: string; reviewedAt: string | null;
}
export interface BusyRange { startTime: string; endTime: string }
export interface Availability { facilityId: string; date: string; zone: string; busyRanges: BusyRange[] }
