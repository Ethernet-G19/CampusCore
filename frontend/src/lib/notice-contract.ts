import type {
  NoticeAudience, NoticeCategory, NoticeRequestDto, NoticeResponseDto, PollRequestDto, PollSummaryDto,
} from '@/types/notice';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const instant = /^\d{4}-\d{2}-\d{2}T.*Z$/;
const requestFields = ['title', 'content', 'category', 'audience', 'facultyId', 'degreeId', 'poll'];
const pollRequestFields = ['question', 'closesAt', 'options'];
const audiences = ['GENERAL', 'FACULTY', 'BATCH', 'DEGREE_BATCH'];

export function isNoticeCategory(value: unknown): value is NoticeCategory {
  return value === 'ACADEMIC' || value === 'CAMPUS_LIFE';
}

export function isNoticeAudience(value: unknown): value is NoticeAudience {
  return typeof value === 'string' && audiences.includes(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value);
}

function isInstant(value: unknown): value is string {
  return typeof value === 'string' && instant.test(value) && Number.isFinite(Date.parse(value));
}

function parsePollRequest(value: unknown): PollRequestDto | null {
  if (!isObject(value) || Object.keys(value).some((field) => !pollRequestFields.includes(field))) return null;
  const { question, closesAt, options } = value;
  if (typeof question !== 'string' || !question.trim() || question.trim().length > 500 || question.includes('\0')
      || !isInstant(closesAt) || !Array.isArray(options) || options.length < 2 || options.length > 10) return null;
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const option of options) {
    if (typeof option !== 'string') return null;
    const text = option.trim();
    if (!text || text.length > 255 || text.includes('\0') || seen.has(text.toLowerCase())) return null;
    seen.add(text.toLowerCase());
    cleaned.push(text);
  }
  return { question: question.trim(), closesAt, options: cleaned };
}

/** Validate at runtime too: browser input cannot be trusted just because a TS type exists. */
export function parseNoticeRequest(value: unknown): NoticeRequestDto | null {
  if (!isObject(value) || Object.keys(value).some((field) => !requestFields.includes(field))) return null;
  const { title, content, category, audience, facultyId, degreeId, poll } = value;
  if (typeof title !== 'string' || !title.trim() || title.length > 255 || title.includes('\0')
      || typeof content !== 'string' || !content.trim() || content.includes('\0')
      || !isNoticeCategory(category) || !isNoticeAudience(audience)) return null;
  const faculty = facultyId ?? null;
  const degree = degreeId ?? null;
  if (faculty !== null && !isUuid(faculty)) return null;
  if (degree !== null && !isUuid(degree)) return null;
  // Only FACULTY names a faculty. Batch notices take faculty and batch from the rep's own account.
  if (audience === 'FACULTY' ? faculty === null : faculty !== null) return null;
  if (audience === 'DEGREE_BATCH' ? degree === null : degree !== null) return null;
  if ((audience === 'BATCH' || audience === 'DEGREE_BATCH') && category !== 'ACADEMIC') return null;
  let pollRequest: PollRequestDto | null = null;
  if (poll != null) {
    pollRequest = parsePollRequest(poll);
    if (!pollRequest) return null;
  }
  return {
    title: title.trim(), content: content.trim(), category, audience, facultyId: faculty as string | null,
    ...(degree !== null ? { degreeId: degree as string } : {}),
    ...(pollRequest ? { poll: pollRequest } : {}),
  };
}

function parsePollSummary(value: unknown): PollSummaryDto | null {
  if (!isObject(value)) return null;
  const { pollId, question, closesAt, closedAt, open } = value;
  if (!isUuid(pollId) || typeof question !== 'string' || !isInstant(closesAt)
      || (closedAt !== null && !isInstant(closedAt)) || typeof open !== 'boolean') return null;
  return { pollId, question, closesAt, closedAt, open };
}

/** Pick only the public DTO fields; never relay an arbitrary backend object to the browser. */
export function parseNoticeResponse(value: unknown): NoticeResponseDto | null {
  if (!isObject(value)) return null;
  const { id, title, content, category, audience, authorId, authorName, facultyId, facultyName, createdAt,
      degreeId, degreeName, batchId, batchNumber, poll } = value;
  if (typeof id !== 'string' || !uuid.test(id) || typeof title !== 'string' || typeof content !== 'string'
      || !isNoticeCategory(category) || !isNoticeAudience(audience)
      || typeof authorId !== 'string' || !uuid.test(authorId) || typeof authorName !== 'string'
      || typeof createdAt !== 'string' || !instant.test(createdAt)
      || !Number.isFinite(Date.parse(createdAt))) return null;
  if (audience === 'GENERAL') {
    if (facultyId !== null || facultyName !== null) return null;
  } else if (!isUuid(facultyId) || typeof facultyName !== 'string') return null;

  const degree = degreeId ?? null;
  const batch = batchId ?? null;
  const number = batchNumber ?? null;
  if (audience === 'BATCH') {
    if (typeof number !== 'string' || !number || degree !== null || batch !== null) return null;
  } else if (audience === 'DEGREE_BATCH') {
    if (!isUuid(degree) || !isUuid(batch) || number !== null) return null;
  } else if (degree !== null || batch !== null || number !== null) return null;

  const name = degreeName ?? null;
  if (name !== null && (typeof name !== 'string' || audience !== 'DEGREE_BATCH')) return null;

  let pollSummary: PollSummaryDto | null = null;
  if (poll != null) {
    pollSummary = parsePollSummary(poll);
    if (!pollSummary) return null;
  }
  return {
    id, title, content, category, audience, authorId, authorName,
    facultyId: facultyId as string | null, facultyName: facultyName as string | null, createdAt,
    ...(degree !== null ? { degreeId: degree as string } : {}),
    ...(batch !== null ? { batchId: batch as string } : {}),
    ...(name !== null ? { degreeName: name as string } : {}),
    ...(number !== null ? { batchNumber: number as string } : {}),
    ...(pollSummary ? { poll: pollSummary } : {}),
  };
}

export function parseNoticeList(value: unknown): NoticeResponseDto[] | null {
  if (!Array.isArray(value)) return null;
  const notices = value.map(parseNoticeResponse);
  return notices.every((notice): notice is NoticeResponseDto => notice !== null) ? notices : null;
}