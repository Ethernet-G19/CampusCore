export type NoticeRole = 'SYSTEM_ADMIN' | 'FACULTY_ADMIN' | 'MAIN_REP' | 'SUB_REP' | 'STUDENT';

export interface NoticeSession {
  displayName: string;
  role: NoticeRole;
  facultyId: string | null;
  facultyName: string | null;
}

export interface NoticeFaculty { id: string; name: string }
export type NoticeDegree = NoticeFaculty;
export interface NoticeContext extends NoticeSession { faculties: NoticeFaculty[] }