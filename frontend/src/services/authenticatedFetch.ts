import { requestWithRefresh } from './refresh-client';

export async function authenticatedFetch(url: string, options: RequestInit): Promise<Response> {
  return requestWithRefresh(url, options);
}
