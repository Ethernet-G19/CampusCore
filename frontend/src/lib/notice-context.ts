import type { NoticeContext, NoticeFaculty, NoticeSession } from '@/types/notice-context';

const roles = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseNoticeSession(value: unknown): NoticeSession | null {
  if (!object(value)) return null;
  const { displayName, role, facultyId, facultyName } = value;
  if (typeof displayName !== 'string' || typeof role !== 'string' || !roles.includes(role)) return null;
  if (facultyId === null ? facultyName !== null : typeof facultyId !== 'string' || !uuid.test(facultyId)
      || typeof facultyName !== 'string' || !facultyName.trim()) return null;
  return { displayName, role: role as NoticeSession['role'], facultyId: facultyId as string | null,
    facultyName: facultyName as string | null };
}

export function parseNoticeFaculties(value: unknown): NoticeFaculty[] | null {
  if (!Array.isArray(value)) return null;
  const result: NoticeFaculty[] = [];
  for (const faculty of value) {
    if (!object(faculty) || typeof faculty.id !== 'string' || !uuid.test(faculty.id)
        || typeof faculty.name !== 'string' || !faculty.name.trim()) return null;
    result.push({ id: faculty.id, name: faculty.name });
  }
  return result;
}

export function parseNoticeContext(value: unknown): NoticeContext | null {
  const session = parseNoticeSession(value);
  const faculties = object(value) ? parseNoticeFaculties(value.faculties) : null;
  return session && faculties ? { ...session, faculties } : null;
}

export function parseNoticeDegrees(value: unknown): NoticeFaculty[] | null {
  return parseNoticeFaculties(value);
}
