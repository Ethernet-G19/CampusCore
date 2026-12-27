export type Role = 'SYSTEM_ADMIN' | 'FACULTY_ADMIN' | 'MAIN_REP' | 'SUB_REP' | 'STUDENT';

export type ActivationStatus = 'ACTIVE' | 'PENDING';

export type BulkInviteItemStatus =
  | 'SENT'
  | 'SKIPPED_ALREADY_REGISTERED'
  | 'SKIPPED_PENDING_INVITATION'
  | 'SKIPPED_DUPLICATE_IN_REQUEST'
  | 'FAILED_INVALID_EMAIL'
  | 'FAILED_RATE_LIMITED'
  | 'FAILED_DELIVERY';

export interface BulkInvitePayload {
  facultyId: string;
  batchId: string;
  emails: string[];
}

export interface BulkInviteResultItem {
  row: number;
  email: string;
  status: BulkInviteItemStatus;
  message: string;
}

export interface BulkInviteResponse {
  facultyId: string;
  batchId: string;
  totalRequested: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  results: BulkInviteResultItem[];
}

export interface RosterMember {
  userId: string | null;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: Role;
  activationStatus: ActivationStatus;
  facultyId: string | null;
  facultyName: string | null;
  degreeId: string | null;
  degreeName: string | null;
  batchId: string | null;
  batchName: string | null;
  batchYear: string | null;
  invitedAt: string | null;
  invitationExpiresAt: string | null;
}

export interface SubRepStatusResponse {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  facultyId: string | null;
  facultyName: string | null;
  degreeId: string | null;
  degreeName: string | null;
  batchId: string | null;
  batchName: string | null;
}

export interface OnboardingFaculty {
  id: string;
  name: string;
}

export interface OnboardingDegree {
  id: string;
  name: string;
  facultyId: string;
  facultyName: string;
}

export interface OnboardingBatch {
  id: string;
  name: string;
  year: string;
  degreeId: string;
  degreeName: string;
}

export interface OnboardingContext {
  displayName: string;
  role: Role;
  facultyId: string | null;
  facultyName: string | null;
  canManageOnboarding: boolean;
  faculties: OnboardingFaculty[];
  degrees: OnboardingDegree[];
  batches: OnboardingBatch[];
}

export const ROSTER_DEFAULT_PAGE_SIZE = 20;
export const ROSTER_MAX_PAGE_SIZE = 100;
export const ROSTER_SEARCH_MAX_LENGTH = 200;

export interface RosterPage {
  items: RosterMember[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface RosterFilters {
  facultyId?: string;
  degreeId?: string;
  batchId?: string;
  status?: ActivationStatus;
  role?: 'STUDENT' | 'SUB_REP' | 'MAIN_REP';
  page?: number;
  size?: number;
  search?: string;
}
