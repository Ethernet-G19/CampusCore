import type { NoticeCategory, NoticeRequestDto, NoticeResponseDto } from '@/types/notice';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requestFields = ['title', 'content', 'category', 'audience', 'facultyId'];

export function isNoticeCategory(value: unknown): value is NoticeCategory {
  return value === 'ACADEMIC' || value === 'CAMPUS_LIFE';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validate at runtime too: browser input cannot be trusted just because a TS type exists. */
export function parseNoticeRequest(value: unknown): NoticeRequestDto | null {
  if (!isObject(value) || Object.keys(value).some((field) => !requestFields.includes(field))) return null;
  const { title, content, category, audience, facultyId } = value;
  if (typeof title !== 'string' || !title.trim() || title.length > 255 || title.includes('\0')
      || typeof content !== 'string' || !content.trim() || content.includes('\0')
      || !isNoticeCategory(category) || (audience !== 'GENERAL' && audience !== 'FACULTY')) return null;
  if (audience === 'GENERAL' ? facultyId != null : typeof facultyId !== 'string' || !uuid.test(facultyId)) return null;
  return { title: title.trim(), content: content.trim(), category, audience, facultyId: facultyId as string | null | undefined ?? null };
}

/** Pick only the public DTO fields; never relay an arbitrary backend object to the browser. */
export function parseNoticeResponse(value: unknown): NoticeResponseDto | null {
  if (!isObject(value)) return null;
  const { id, title, content, category, audience, authorId, authorName, facultyId, facultyName, createdAt } = value;
  if (typeof id !== 'string' || !uuid.test(id) || typeof title !== 'string' || typeof content !== 'string'
      || !isNoticeCategory(category) || (audience !== 'GENERAL' && audience !== 'FACULTY')
      || typeof authorId !== 'string' || !uuid.test(authorId) || typeof authorName !== 'string'
      || typeof createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*Z$/.test(createdAt)
      || !Number.isFinite(Date.parse(createdAt))) return null;
  if (audience === 'GENERAL') {
    if (facultyId !== null || facultyName !== null) return null;
  } else if (typeof facultyId !== 'string' || !uuid.test(facultyId) || typeof facultyName !== 'string') return null;
  return { id, title, content, category, audience, authorId, authorName,
    facultyId: facultyId as string | null, facultyName: facultyName as string | null, createdAt };
}

export function parseNoticeList(value: unknown): NoticeResponseDto[] | null {
  if (!Array.isArray(value)) return null;
  const notices = value.map(parseNoticeResponse);
  return notices.every((notice): notice is NoticeResponseDto => notice !== null) ? notices : null;
}
