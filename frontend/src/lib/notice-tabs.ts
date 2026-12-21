import type { NoticeAudience, NoticeCategory } from '@/types/notice';

export type NoticeTab = 'ACADEMICS' | 'CAMPUS_LIFE';

/** The tab depends only on the audience: batch scopes are Academics, everything else is Campus Life. */
export const tabForAudience = (audience: NoticeAudience): NoticeTab =>
  audience === 'BATCH' || audience === 'DEGREE_BATCH' ? 'ACADEMICS' : 'CAMPUS_LIFE';

export const categoryForAudience = (audience: NoticeAudience): NoticeCategory =>
  tabForAudience(audience) === 'ACADEMICS' ? 'ACADEMIC' : 'CAMPUS_LIFE';
/** Newest notices for one tab. Filters by audience first, then applies the limit. */
export function latestForTab<T extends { audience: NoticeAudience; createdAt: string }>(
  items: readonly T[], tab: NoticeTab, limit = 5,
): T[] {
  return items
    .filter((item) => tabForAudience(item.audience) === tab)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit);
}