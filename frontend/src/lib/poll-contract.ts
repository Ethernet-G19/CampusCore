import type { PollResultsDto } from '@/types/notice';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const instant = /^\d{4}-\d{2}-\d{2}T.*Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
const isUuid = (v: unknown): v is string => typeof v === 'string' && uuid.test(v);
const isInstant = (v: unknown): v is string => typeof v === 'string' && instant.test(v) && Number.isFinite(Date.parse(v));

/** Pick only known fields. Voter identity is never part of the result, even if the backend sent it. */
export function parsePollResults(value: unknown): PollResultsDto | null {
  if (!isObject(value)) return null;
  const { pollId, noticeId, question, closesAt, closedAt, open, totalVotes, myVoteOptionId, options } = value;
  if (!isUuid(pollId) || !isUuid(noticeId) || typeof question !== 'string' || !isInstant(closesAt)
      || (closedAt !== null && !isInstant(closedAt)) || typeof open !== 'boolean'
      || typeof totalVotes !== 'number' || !Number.isInteger(totalVotes) || totalVotes < 0
      || (myVoteOptionId !== null && !isUuid(myVoteOptionId)) || !Array.isArray(options)) return null;
  const parsed: PollResultsDto['options'] = [];
  for (const option of options) {
    if (!isObject(option)) return null;
    const { id, text, votes, percentage } = option;
    if (!isUuid(id) || typeof text !== 'string' || typeof votes !== 'number' || !Number.isInteger(votes) || votes < 0
        || typeof percentage !== 'number' || !Number.isFinite(percentage)) return null;
    parsed.push({ id, text, votes, percentage });
  }
  return { pollId, noticeId, question, closesAt, closedAt: closedAt as string | null, open,
    totalVotes, myVoteOptionId: myVoteOptionId as string | null, options: parsed };
}