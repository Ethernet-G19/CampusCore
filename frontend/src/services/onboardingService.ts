import { ApiError } from './apiError';
import { authenticatedFetch } from './authenticatedFetch';
import {
  isUuid,
  parseBulkInvitePayload,
  parseBulkInviteResponse,
  parseOnboardingContext,
  parseRosterList,
  parseSubRepStatusResponse,
} from '@/lib/onboarding-contract';
import type {
  BulkInvitePayload,
  BulkInviteResponse,
  OnboardingContext,
  RosterFilters,
  RosterMember,
  SubRepStatusResponse,
} from '@/types/onboarding';

async function sendProxyJson(url: string, options: RequestInit): Promise<unknown> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body) headers.set('Content-Type', 'application/json');

  const response = await authenticatedFetch(url, { ...options, headers });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const err = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    throw new ApiError(
      response.status,
      typeof err.error === 'string' ? err.error : 'Request Failed',
      typeof err.message === 'string' ? err.message : 'Onboarding request failed',
      Array.isArray(err.details)
        ? err.details.filter((item): item is string => typeof item === 'string')
        : undefined
    );
  }
  return data;
}

export async function getOnboardingContext(): Promise<OnboardingContext> {
  const data = await sendProxyJson('/api/admin/onboarding/context', { method: 'GET' });
  const parsed = parseOnboardingContext(data);
  if (!parsed) throw new ApiError(502, 'Bad Gateway', 'Invalid onboarding context response');
  return parsed;
}

export async function bulkInviteStudents(payload: BulkInvitePayload): Promise<BulkInviteResponse> {
  const validated = parseBulkInvitePayload(payload);
  if (!validated) {
    throw new ApiError(400, 'Bad Request', 'Choose a faculty, batch, and between 1 and 100 email entries.');
  }
  const data = await sendProxyJson('/api/admin/onboarding/bulk-invite', {
    method: 'POST',
    body: JSON.stringify(validated),
  });
  const parsed = parseBulkInviteResponse(data);
  if (!parsed) throw new ApiError(502, 'Bad Gateway', 'Invalid bulk invitation response');
  return parsed;
}

export async function getRoster(filters: RosterFilters = {}): Promise<RosterMember[]> {
  const params = new URLSearchParams();
  if (filters.facultyId) params.set('facultyId', filters.facultyId);
  if (filters.degreeId) params.set('degreeId', filters.degreeId);
  if (filters.batchId) params.set('batchId', filters.batchId);
  if (filters.status) params.set('status', filters.status);
  if (filters.role) params.set('role', filters.role);
  const query = params.toString();

  const data = await sendProxyJson(`/api/admin/roster${query ? `?${query}` : ''}`, { method: 'GET' });
  const parsed = parseRosterList(data);
  if (!parsed) throw new ApiError(502, 'Bad Gateway', 'Invalid roster response');
  return parsed;
}

export async function promoteToSubRep(userId: string): Promise<SubRepStatusResponse> {
  if (!isUuid(userId)) throw new ApiError(400, 'Bad Request', 'Invalid user identifier');
  const data = await sendProxyJson(`/api/admin/reps/${userId}/promote`, { method: 'POST' });
  const parsed = parseSubRepStatusResponse(data);
  if (!parsed) throw new ApiError(502, 'Bad Gateway', 'Invalid representative update response');
  return parsed;
}

export async function demoteFromSubRep(userId: string): Promise<SubRepStatusResponse> {
  if (!isUuid(userId)) throw new ApiError(400, 'Bad Request', 'Invalid user identifier');
  const data = await sendProxyJson(`/api/admin/reps/${userId}/demote`, { method: 'POST' });
  const parsed = parseSubRepStatusResponse(data);
  if (!parsed) throw new ApiError(502, 'Bad Gateway', 'Invalid representative update response');
  return parsed;
}
