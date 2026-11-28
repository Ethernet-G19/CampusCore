import type { NoticeAudience, NoticeCategory } from '@/types/notice';

export type NoticeTab = 'ACADEMICS' | 'CAMPUS_LIFE';

/** The tab depends only on the audience: batch scopes are Academics, everything else is Campus Life. */
export const tabForAudience = (audience: NoticeAudience): NoticeTab =>
  audience === 'BATCH' || audience === 'DEGREE_BATCH' ? 'ACADEMICS' : 'CAMPUS_LIFE';

export const categoryForAudience = (audience: NoticeAudience): NoticeCategory =>
  tabForAudience(audience) === 'ACADEMICS' ? 'ACADEMIC' : 'CAMPUS_LIFE';