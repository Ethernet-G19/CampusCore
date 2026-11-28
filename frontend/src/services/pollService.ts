import type { PollResultsDto } from '@/types/notice';
import { parsePollResults } from '@/lib/poll-contract';
import { ApiError } from './api';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let refreshInFlight: Promise<void> | null = null;

async function send(url: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'Connection Failed', 'Unable to reach the Noticeboard service');
  }
}

async function refreshOnce(): Promise<void> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await send('/api/auth/refresh', { method: 'POST' });
      if (!response.ok) throw new ApiError(response.status, 'Session Error',
        response.status === 401 ? 'Please sign in again' : 'Session renewal unavailable; please try again');
    })().finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

async function pollRequest(url: string, options: RequestInit): Promise<PollResultsDto> {
  let response = await send(url, options);
  if (response.status === 401) {
    await refreshOnce();
    response = await send(url, options); // retry once only
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data && typeof data === 'object' ? data as Record<string, unknown> : {};
    throw new ApiError(response.status,
      typeof error.error === 'string' ? error.error : 'Request Failed',
      typeof error.message === 'string' ? error.message : 'Poll request failed');
  }
  const results = parsePollResults(data);
  if (!results) throw new ApiError(502, 'Bad Gateway', 'Invalid poll response');
  return results;
}

function checkId(id: string, what: string) {
  if (!uuid.test(id)) throw new ApiError(400, 'Bad Request', `Invalid ${what}`);
}

export async function getPollResults(pollId: string): Promise<PollResultsDto> {
  checkId(pollId, 'poll');
  return pollRequest(`/api/polls/${pollId}/results`, { method: 'GET' });
}

export async function votePoll(pollId: string, optionId: string): Promise<PollResultsDto> {
  checkId(pollId, 'poll'); checkId(optionId, 'option');
  return pollRequest(`/api/polls/${pollId}/votes`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ optionId }),
  });
}