import type { NoticeCategory, NoticeRequestDto, NoticeResponseDto } from '@/types/notice';
import { isNoticeCategory, parseNoticeList, parseNoticeRequest, parseNoticeResponse } from '@/lib/notice-contract';
import { ApiError } from './api';
import type { NoticeContext, NoticeDegree } from '@/types/notice-context';
import { parseNoticeContext, parseNoticeDegrees } from '@/lib/notice-context';
import { requestWithRefresh } from './refresh-client';

async function noticeRequest(url: string, options: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await requestWithRefresh(url, options);
  } catch (error) {
    if (error instanceof ApiError && error.status !== 0) throw error;
    if (error instanceof ApiError) {
      throw new ApiError(0, 'Connection Failed', 'Unable to reach the Noticeboard service');
    }
    throw error;
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data && typeof data === 'object' ? data as Record<string, unknown> : {};
    throw new ApiError(response.status,
      typeof error.error === 'string' ? error.error : 'Request Failed',
      typeof error.message === 'string' ? error.message : 'Notice request failed',
      Array.isArray(error.details) ? error.details.filter((item): item is string => typeof item === 'string') : undefined);
  }
  return data;
}

export async function getNotices(category?: NoticeCategory): Promise<NoticeResponseDto[]> {
  if (category !== undefined && !isNoticeCategory(category)) throw new ApiError(400, 'Bad Request', 'Invalid notice category');
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  const notices = parseNoticeList(await noticeRequest(`/api/notices${query}`, { method: 'GET' }));
  if (notices === null) throw new ApiError(502, 'Bad Gateway', 'Invalid Noticeboard response');
  return notices;
}

export async function createNotice(payload: NoticeRequestDto): Promise<NoticeResponseDto> {
  const request = parseNoticeRequest(payload);
  if (!request) throw new ApiError(400, 'Bad Request', 'Invalid notice fields or audience/faculty combination');
  const notice = parseNoticeResponse(await noticeRequest('/api/notices', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
  }));
  if (!notice) throw new ApiError(502, 'Bad Gateway', 'Invalid Noticeboard response');
  return notice;
}

export async function getNoticeContext(): Promise<NoticeContext> {
  const context = parseNoticeContext(await noticeRequest('/api/notices/context', { method: 'GET' }));
  if (!context) throw new ApiError(502, 'Bad Gateway', 'Invalid Noticeboard permissions response');
  return context;
}

export async function deleteNotice(noticeId: string): Promise<void> {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(noticeId)) throw new ApiError(400, 'Bad Request', 'Invalid notice');
  await noticeRequest(`/api/notices/${noticeId}`, { method: 'DELETE' });
}

export async function getNoticeDegrees(): Promise<NoticeDegree[]> {
  const degrees = parseNoticeDegrees(await noticeRequest('/api/notices/degrees', { method: 'GET' }));
  if (!degrees) throw new ApiError(502, 'Bad Gateway', 'Invalid degree options response');
  return degrees;
}
