import { ApiError } from './api';

// One shared renewal for every service: concurrent 401s from notices and polls
// must trigger a single refresh call, not one each.
let refreshInFlight: Promise<void> | null = null;

export async function send(url: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'Connection Failed', 'Unable to reach the Noticeboard service');
  }
}

export async function refreshOnce(): Promise<void> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await send('/api/auth/refresh', { method: 'POST' });
      if (!response.ok) throw new ApiError(response.status, 'Session Error',
        response.status === 401 ? 'Please sign in again' : 'Session renewal unavailable; please try again');
    })().finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}