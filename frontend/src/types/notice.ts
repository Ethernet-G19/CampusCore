export type NoticeCategory = 'ACADEMIC' | 'CAMPUS_LIFE';
export type NoticeAudience = 'GENERAL' | 'FACULTY' | 'BATCH' | 'DEGREE_BATCH';

/** Poll attached when publishing a notice. Matches Spring's PollRequestDto. */
export interface PollRequestDto {
  question: string;
  closesAt: string;
  options: string[];
}

/** Short poll info on a notice. Counts come from the poll results endpoint. */
export interface PollSummaryDto {
  pollId: string;
  question: string;
  closesAt: string;
  closedAt: string | null;
  open: boolean;
}

/** Matches Spring's NoticeRequestDto. Author and creation time are server-owned. */
export interface NoticeRequestDto {
  title: string;
  content: string;
  category: NoticeCategory;
  audience: NoticeAudience;
  facultyId?: string | null;
  degreeId?: string | null;
  poll?: PollRequestDto | null;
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
  degreeId?: string | null;
  batchId?: string | null;
  batchNumber?: string | null;
  degreeName?: string | null;
  poll?: PollSummaryDto | null;
}
/** Counts and percentages only. Matches Spring's PollResultsDto. No voter identity. */
export interface PollResultsDto {
  pollId: string;
  noticeId: string;
  question: string;
  closesAt: string;
  closedAt: string | null;
  open: boolean;
  totalVotes: number;
  myVoteOptionId: string | null;
  options: { id: string; text: string; votes: number; percentage: number }[];
}