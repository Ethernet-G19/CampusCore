import { ApiError } from './apiError';

// Compatible with T6's send/refreshOnce interface. All clients share one renewal.
// Generation tracking also covers 401 responses that arrive after renewal completes.
type RefreshState = { inFlight: Promise<void> | null; generation: number };
const key = Symbol.for('campuscore.refresh-client.v1');
// Next client entry chunks must share one browser-runtime state. No credentials live here.
function coordinator(): RefreshState {
  const host = globalThis as unknown as Record<symbol, RefreshState | undefined>;
  return host[key] ??= { inFlight: null, generation: 0 };
}

export async function send(url: string, options: RequestInit): Promise<Response> {
  try { return await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store' }); }
  catch { throw new ApiError(0, 'Connection Failed', 'Unable to reach the service. Please retry.'); }
}

export async function refreshOnce(observedGeneration = coordinator().generation): Promise<void> {
  const state = coordinator();
  if (observedGeneration !== state.generation) return;
  if (!state.inFlight) {
    state.inFlight = (async () => {
      const response = await send('/api/auth/refresh', { method: 'POST' });
      if (!response.ok) throw new ApiError(response.status, 'Session Error',
        response.status === 401 ? 'Please sign in again.' : 'Session renewal unavailable. Please retry.');
      state.generation += 1;
    })().finally(() => { state.inFlight = null; });
  }
  await state.inFlight;
}

export async function requestWithRefresh(
  url: string, options: RequestInit, sendRequest = send,
): Promise<Response> {
  const generation = coordinator().generation;
  const response = await sendRequest(url, options);
  // Forbidden is an authorization result, not an expired session. It must never trigger renewal.
  if (response.status !== 401) return response;
  await refreshOnce(generation);
  // Retry only once after authentication recovery. Never retry a 403 or uncertain mutation.
  options.signal?.throwIfAborted();
  return sendRequest(url, options);
}
