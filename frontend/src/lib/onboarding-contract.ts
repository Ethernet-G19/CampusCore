import type {
  ActivationStatus,
  BulkInviteItemStatus,
  BulkInvitePayload,
  BulkInviteResponse,
  BulkInviteResultItem,
  OnboardingBatch,
  OnboardingContext,
  OnboardingDegree,
  OnboardingFaculty,
  Role,
  RosterPage,
  RosterMember,
  SubRepStatusResponse,
} from '@/types/onboarding';

const ROLES: readonly Role[] = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'];
const ROSTER_ROLES: readonly Role[] = ['STUDENT', 'SUB_REP', 'MAIN_REP'];
const ACTIVATION_STATUSES: readonly ActivationStatus[] = ['ACTIVE', 'PENDING'];
const BULK_STATUSES: readonly BulkInviteItemStatus[] = [
  'SENT',
  'SKIPPED_ALREADY_REGISTERED',
  'SKIPPED_PENDING_INVITATION',
  'SKIPPED_DUPLICATE_IN_REQUEST',
  'FAILED_INVALID_EMAIL',
  'FAILED_RATE_LIMITED',
  'FAILED_DELIVERY',
];
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_SYNTAX_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

const isNullableUuid = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && UUID_PATTERN.test(value));

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && ROLES.includes(value as Role);
}

export function canManagePendingInvitation(actorRole: Role, invitedRole: Role): boolean {
  switch (actorRole) {
    case 'SYSTEM_ADMIN':
      return invitedRole === 'FACULTY_ADMIN' || invitedRole === 'STUDENT';
    case 'FACULTY_ADMIN':
      return invitedRole === 'MAIN_REP' || invitedRole === 'STUDENT';
    case 'MAIN_REP':
      return invitedRole === 'SUB_REP' || invitedRole === 'STUDENT';
    default:
      return false;
  }
}

export function isRosterFilterRole(value: unknown): value is 'STUDENT' | 'SUB_REP' | 'MAIN_REP' {
  return typeof value === 'string' && ROSTER_ROLES.includes(value as Role);
}

export function isActivationStatus(value: unknown): value is ActivationStatus {
  return typeof value === 'string' && ACTIVATION_STATUSES.includes(value as ActivationStatus);
}

export function parseBulkInvitePayload(value: unknown): BulkInvitePayload | null {
  if (!isObject(value)) return null;
  const keys = Object.keys(value);
  if (keys.some((key) => !['facultyId', 'batchId', 'emails'].includes(key))) return null;
  if (!isUuid(value.facultyId) || !isUuid(value.batchId)) return null;
  if (!Array.isArray(value.emails) || value.emails.length === 0 || value.emails.length > 50) return null;
  const emails: string[] = [];
  for (const item of value.emails) {
    if (typeof item !== 'string' || item.length > 320) return null;
    emails.push(item);
  }
  return { facultyId: value.facultyId, batchId: value.batchId, emails };
}

export function parseBulkInviteResponse(value: unknown): BulkInviteResponse | null {
  if (!isObject(value)) return null;
  if (!isUuid(value.facultyId) || !isUuid(value.batchId)) return null;
  if (
    typeof value.totalRequested !== 'number' ||
    typeof value.sentCount !== 'number' ||
    typeof value.skippedCount !== 'number' ||
    typeof value.failedCount !== 'number' ||
    !Array.isArray(value.results)
  ) {
    return null;
  }
  const results: BulkInviteResultItem[] = [];
  for (const item of value.results) {
    if (
      !isObject(item) ||
      typeof item.row !== 'number' ||
      typeof item.email !== 'string' ||
      typeof item.status !== 'string' ||
      !BULK_STATUSES.includes(item.status as BulkInviteItemStatus) ||
      typeof item.message !== 'string'
    ) {
      return null;
    }
    results.push({
      row: item.row,
      email: item.email,
      status: item.status as BulkInviteItemStatus,
      message: item.message,
    });
  }
  return {
    facultyId: value.facultyId,
    batchId: value.batchId,
    totalRequested: value.totalRequested,
    sentCount: value.sentCount,
    skippedCount: value.skippedCount,
    failedCount: value.failedCount,
    results,
  };
}

export function parseRosterMember(value: unknown): RosterMember | null {
  if (!isObject(value)) return null;
  if (
    !isNullableUuid(value.userId) ||
    typeof value.email !== 'string' ||
    !isNullableString(value.firstName) ||
    !isNullableString(value.lastName) ||
    !isRole(value.role) ||
    !isActivationStatus(value.activationStatus) ||
    !isNullableUuid(value.facultyId) ||
    !isNullableString(value.facultyName) ||
    !isNullableUuid(value.degreeId) ||
    !isNullableString(value.degreeName) ||
    !isNullableUuid(value.batchId) ||
    !isNullableString(value.batchName) ||
    !isNullableString(value.batchYear) ||
    !isNullableString(value.invitedAt) ||
    !isNullableString(value.invitationExpiresAt)
  ) {
    return null;
  }
  return {
    userId: value.userId,
    email: value.email,
    firstName: value.firstName,
    lastName: value.lastName,
    role: value.role,
    activationStatus: value.activationStatus,
    facultyId: value.facultyId,
    facultyName: value.facultyName,
    degreeId: value.degreeId,
    degreeName: value.degreeName,
    batchId: value.batchId,
    batchName: value.batchName,
    batchYear: value.batchYear,
    invitedAt: value.invitedAt,
    invitationExpiresAt: value.invitationExpiresAt,
  };
}

export function parseRosterList(value: unknown): RosterMember[] | null {
  if (!Array.isArray(value)) return null;
  const list: RosterMember[] = [];
  for (const item of value) {
    const parsed = parseRosterMember(item);
    if (!parsed) return null;
    list.push(parsed);
  }
  return list;
}

export function parseRosterPage(value: unknown): RosterPage | null {
  if (!isObject(value) || !Array.isArray(value.items)) return null;
  if (
    !Number.isSafeInteger(value.page) || (value.page as number) < 0 ||
    !Number.isSafeInteger(value.size) || (value.size as number) < 1 || (value.size as number) > 100 ||
    !Number.isSafeInteger(value.totalElements) || (value.totalElements as number) < 0 ||
    !Number.isSafeInteger(value.totalPages) || (value.totalPages as number) < 0 ||
    typeof value.hasNext !== 'boolean' || typeof value.hasPrevious !== 'boolean'
  ) return null;

  const items = parseRosterList(value.items);
  const page = value.page as number;
  const size = value.size as number;
  const totalElements = value.totalElements as number;
  const totalPages = value.totalPages as number;
  if (
    !items || items.length > size ||
    totalPages !== Math.ceil(totalElements / size) ||
    (totalPages === 0 ? page !== 0 || items.length !== 0 : page >= totalPages) ||
    value.hasPrevious !== (page > 0) ||
    value.hasNext !== (page + 1 < totalPages)
  ) return null;

  return {
    items,
    page,
    size,
    totalElements,
    totalPages,
    hasNext: value.hasNext,
    hasPrevious: value.hasPrevious,
  };
}

export function parseSubRepStatusResponse(value: unknown): SubRepStatusResponse | null {
  if (!isObject(value)) return null;
  if (
    !isUuid(value.userId) ||
    typeof value.email !== 'string' ||
    typeof value.firstName !== 'string' ||
    typeof value.lastName !== 'string' ||
    !isRole(value.role) ||
    !isNullableUuid(value.facultyId) ||
    !isNullableString(value.facultyName) ||
    !isNullableUuid(value.degreeId) ||
    !isNullableString(value.degreeName) ||
    !isNullableUuid(value.batchId) ||
    !isNullableString(value.batchName)
  ) {
    return null;
  }
  return {
    userId: value.userId,
    email: value.email,
    firstName: value.firstName,
    lastName: value.lastName,
    role: value.role,
    facultyId: value.facultyId,
    facultyName: value.facultyName,
    degreeId: value.degreeId,
    degreeName: value.degreeName,
    batchId: value.batchId,
    batchName: value.batchName,
  };
}

export function parseFaculties(value: unknown): OnboardingFaculty[] | null {
  if (!Array.isArray(value)) return null;
  const items: OnboardingFaculty[] = [];
  for (const item of value) {
    if (!isObject(item) || !isUuid(item.id) || typeof item.name !== 'string') return null;
    items.push({ id: item.id, name: item.name });
  }
  return items;
}

export function parseDegrees(value: unknown): OnboardingDegree[] | null {
  if (!Array.isArray(value)) return null;
  const items: OnboardingDegree[] = [];
  for (const item of value) {
    if (
      !isObject(item) ||
      !isUuid(item.id) ||
      typeof item.name !== 'string' ||
      !isUuid(item.facultyId) ||
      typeof item.facultyName !== 'string'
    ) {
      return null;
    }
    items.push({ id: item.id, name: item.name, facultyId: item.facultyId, facultyName: item.facultyName });
  }
  return items;
}

export function parseBatches(value: unknown): OnboardingBatch[] | null {
  if (!Array.isArray(value)) return null;
  const items: OnboardingBatch[] = [];
  for (const item of value) {
    if (
      !isObject(item) ||
      !isUuid(item.id) ||
      typeof item.name !== 'string' ||
      typeof item.year !== 'string' ||
      !isUuid(item.degreeId) ||
      typeof item.degreeName !== 'string'
    ) {
      return null;
    }
    items.push({
      id: item.id,
      name: item.name,
      year: item.year,
      degreeId: item.degreeId,
      degreeName: item.degreeName,
    });
  }
  return items;
}

export function parseOnboardingContext(value: unknown): OnboardingContext | null {
  if (!isObject(value)) return null;
  if (
    typeof value.displayName !== 'string' ||
    !isRole(value.role) ||
    !isNullableUuid(value.facultyId) ||
    !isNullableString(value.facultyName) ||
    typeof value.canManageOnboarding !== 'boolean'
  ) {
    return null;
  }
  const faculties = parseFaculties(value.faculties);
  const degrees = parseDegrees(value.degrees);
  const batches = parseBatches(value.batches);
  if (!faculties || !degrees || !batches) return null;
  return {
    displayName: value.displayName,
    role: value.role,
    facultyId: value.facultyId,
    facultyName: value.facultyName,
    canManageOnboarding: value.canManageOnboarding,
    faculties,
    degrees,
    batches,
  };
}

export interface ParsedEmailEntry {
  raw: string;
  normalized: string;
  validSyntax: boolean;
  duplicateInInput: boolean;
}

export function parseBulkEmailText(rawText: string): ParsedEmailEntry[] {
  const tokens = rawText
    .split(/[\r\n,;]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && entry.toLowerCase() !== 'email');

  const seen = new Set<string>();
  return tokens.map((raw) => {
    const normalized = raw.toLowerCase();
    const validSyntax = normalized.length <= 255 && EMAIL_SYNTAX_PATTERN.test(normalized);
    const duplicateInInput = validSyntax ? seen.has(normalized) : false;
    if (validSyntax) seen.add(normalized);
    return { raw, normalized, validSyntax, duplicateInInput };
  });
}
