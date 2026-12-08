import { ApiError } from './apiError';

let refreshInFlight: Promise<void> | null = null;
async function send(url: string, options: RequestInit) {
  try { return await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store' }); }
  catch { throw new ApiError(0, 'Connection Failed', 'Unable to reach the service. Please retry.'); }
}

export async function authenticatedFetch(url: string, options: RequestInit): Promise<Response> {
  let response = await send(url, options);
  if (response.status !== 401) return response;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshed = await send('/api/auth/refresh', { method: 'POST' });
      if (!refreshed.ok) throw new ApiError(refreshed.status, 'Session Error',
        refreshed.status === 401 ? 'Please sign in again' : 'Session renewal unavailable; please try again');
    })().finally(() => { refreshInFlight = null; });
  }
  await refreshInFlight;
  // Only a 401 is retried, once. Never retry forbidden requests or uncertain writes.
  response = await send(url, options);
  return response;
}
