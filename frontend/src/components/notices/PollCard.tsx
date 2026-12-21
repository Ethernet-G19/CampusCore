'use client';

import { useState } from 'react';
import { ApiError } from '@/services/api';
import { getPollResults, votePoll } from '@/services/pollService';
import type { PollResultsDto, PollSummaryDto } from '@/types/notice';

const when = (iso: string) => new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo',
}).format(new Date(iso));

export default function PollCard({ poll }: { poll: PollSummaryDto }) {
  const [results, setResults] = useState<PollResultsDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const open = results ? results.open : poll.open;
  const voted = results?.myVoteOptionId != null;

  async function run(action: () => Promise<PollResultsDto>) {
    setBusy(true); setError('');
    try { setResults(await action()); }
    catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Something went wrong. Please try again.');
    } finally { setBusy(false); }
  }

  return (
    <section aria-label="Poll" className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="break-words text-sm font-bold text-[#172D49]">{poll.question}</h4>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${open ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
          {open ? 'Open' : 'Closed'}
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {open ? `Closes ${when(poll.closesAt)}` : `Closed ${when(poll.closedAt ?? poll.closesAt)}`}
      </p>

      {error && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-white p-3 text-xs text-red-700">{error}</p>}

      {results ? (
        <ul className="mt-3 space-y-2">
          {results.options.map((option) => (
            <li key={option.id}>
              <div className="flex justify-between gap-2 text-xs text-[#3E6289]">
                <span className="break-words">{option.text}{results.myVoteOptionId === option.id ? ' (your vote)' : ''}</span>
                <span>{option.votes} · {Math.round(option.percentage)}%</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200" role="presentation">
                <div className="h-full rounded-full bg-[#007E9B]" style={{ width: `${Math.min(100, Math.max(0, option.percentage))}%` }} />
              </div>
            </li>
          ))}
          <li className="text-xs text-slate-500">{results.totalVotes} {results.totalVotes === 1 ? 'vote' : 'votes'}</li>
        </ul>
      ) : null}

      {results && open && !voted && (
        <p className="mt-2 text-xs text-slate-500">Choose an option below to vote.</p>
      )}

      {open && !voted && (
        <div className="mt-3 flex flex-wrap gap-2">
          {results ? results.options.map((option) => (
            <button key={option.id} type="button" disabled={busy}
              onClick={() => run(() => votePoll(poll.pollId, option.id))}
              className="min-h-11 rounded-xl border border-[#007E9B] px-4 py-2 text-sm font-semibold text-[#007E9B] hover:bg-cyan-50 disabled:opacity-60">
              {option.text}
            </button>
          )) : null}
        </div>
      )}

      {!results && (
        <button type="button" disabled={busy} onClick={() => run(() => getPollResults(poll.pollId))}
          className="mt-3 min-h-11 rounded-xl bg-[#172D49] px-5 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? 'Loading…' : open ? 'Vote or view results' : 'View results'}
        </button>
      )}
    </section>
  );
}