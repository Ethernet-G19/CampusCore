export type NoticeCategory = 'ACADEMIC' | 'CAMPUS_LIFE';
export type NoticeAudience = 'GENERAL' | 'FACULTY';

/** Matches Spring's NoticeRequestDto. Author and creation time are server-owned. */
export interface NoticeRequestDto {
  title: string;
  content: string;
  category: NoticeCategory;
  audience: NoticeAudience;
  facultyId?: string | null;
}

/** UUIDs and the Java Instant are represented as JSON strings. */
export interface NoticeResponseDto {
  id: string;
  title: string;
  content: string;
  category: NoticeCategory;
  audience: NoticeAudience;
  authorId: string;
  authorName: string;
  facultyId: string | null;
  facultyName: string | null;
  createdAt: string;
}
