'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { deleteNotice, getNoticeContext, getNotices } from '@/services/noticeService';
import { ApiError } from '@/services/api';
import type { NoticeResponseDto } from '@/types/notice';
import type { NoticeContext } from '@/types/notice-context';
import { tabForAudience, type NoticeTab } from '@/lib/notice-tabs';
import NoticeCard from './NoticeCard';
import NoticeComposer, { canPublish } from './NoticeComposer';

const tabs: { value: NoticeTab; label: string }[] = [
  { value: 'ACADEMICS', label: 'Academics' }, { value: 'CAMPUS_LIFE', label: 'Campus Life' },
];
const roleNames = { SYSTEM_ADMIN: 'System Admin', FACULTY_ADMIN: 'Faculty Admin', MAIN_REP: 'Main Rep', SUB_REP: 'Sub Rep', STUDENT: 'Student' };
const message = (cause: unknown) => cause instanceof ApiError ? cause.message : 'Unable to load the Noticeboard. Please retry.';

// Reps may remove BATCH and DEGREE_BATCH notices they can see; the server makes the final decision.
const canDeleteNotice = (context: NoticeContext | null, notice: NoticeResponseDto) =>
  !!context && (context.role === 'MAIN_REP' || context.role === 'SUB_REP')
  && (notice.audience === 'BATCH' || notice.audience === 'DEGREE_BATCH');

export default function NoticeBoardFeed() {
  const [tab, setTab] = useState<NoticeTab>('ACADEMICS');
  const [notices, setNotices] = useState<NoticeResponseDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [context, setContext] = useState<NoticeContext | null>(null);
  const [contextError, setContextError] = useState('');
  const [contextReload, setContextReload] = useState(0);
  const [composing, setComposing] = useState(false);
  const [success, setSuccess] = useState('');
  const publishButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    setContext(null); setContextError(''); setComposing(false);
    getNoticeContext().then((value) => { if (active) setContext(value); })
      .catch((cause) => { if (active) setContextError(message(cause)); });
    return () => { active = false; };
  }, [contextReload]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setNotices([]);
    getNotices().then((value) => {
      if (active) setNotices([...value].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
    }).catch((cause) => { if (active) setError(message(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function removeNotice(notice: NoticeResponseDto) {
    await deleteNotice(notice.id);
    setNotices((current) => current.filter((item) => item.id !== notice.id));
    setSuccess('Notice deleted.');
  }

  function published(notice: NoticeResponseDto) {
    setComposing(false);
    setSuccess('Notice published successfully.');
    setLoading(true); setNotices([]); setError('');
    setTab(tabForAudience(notice.audience)); setReload((value) => value + 1);
    requestAnimationFrame(() => publishButton.current?.focus());
  }

  // One feed, split by audience: Academics = BATCH and DEGREE_BATCH, Campus Life = GENERAL and FACULTY.
  const visible = notices.filter((notice) => tabForAudience(notice.audience) === tab);

  return (
    <div className="mx-auto min-w-0 max-w-[1500px] text-[#172D49]">
      <a href="#notice-feed" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3">Skip to notice feed</a>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-800">Your campus, connected</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Campus Noticeboard</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">Stay up to date with the latest academic announcements and campus life.</p>
          <div className="mt-8 grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
            <div className="min-w-0 space-y-5">
              {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{success}</p>}
              {composing && context && <NoticeComposer key={context.role + context.facultyId} context={context} onPublished={published} onClose={() => { setComposing(false); publishButton.current?.focus(); }} />}
              <div role="group" aria-label="Notice tab" className="flex gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
                {tabs.map((item) => <button key={item.value} type="button" aria-pressed={tab === item.value} onClick={() => setTab(item.value)}
                  className={`min-h-11 flex-1 rounded-xl px-3 py-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${tab === item.value ? 'bg-[#007E9B] text-white shadow-sm' : 'text-[#3E6289] hover:bg-slate-50'}`}>{item.label}</button>)}
              </div>
              <section id="notice-feed" tabIndex={-1} aria-label={`${tab === 'ACADEMICS' ? 'Academics' : 'Campus Life'} notices`} aria-busy={loading} className="min-w-0 space-y-4">
                <div className="flex items-center justify-between px-1 text-xs text-slate-500"><h2 className="font-semibold uppercase tracking-wider">Latest notices</h2><span>Newest first</span></div>
                {loading ? <div role="status" className="rounded-[20px] border border-slate-200 bg-white p-8 text-center text-sm text-slate-500"><span className="mb-4 block h-1 w-full rounded-full bg-indigo-100 motion-safe:animate-pulse" />Loading notices…</div>
                  : error ? <div role="alert" className="rounded-[20px] border border-red-200 bg-white p-7"><h3 className="font-semibold">We couldn’t load the notices</h3><p className="mt-2 text-sm text-slate-600">{error}</p><button type="button" onClick={() => setReload((value) => value + 1)} className="mt-4 min-h-11 rounded-xl bg-[#172D49] px-5 py-2 text-sm font-semibold text-white focus-visible:outline-indigo-600">Retry notices</button><Link href="/auth/login" className="ml-4 text-sm text-cyan-800 underline">Sign in</Link></div>
                  : visible.length === 0 ? <div role="status" className="rounded-[20px] border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><h3 className="text-lg font-semibold">No notices yet</h3><p className="mt-2 text-sm leading-6 text-slate-500">New {tab === 'ACADEMICS' ? 'academic announcements' : 'campus updates'} will appear here when published.</p></div>
                  : visible.map((notice) => <NoticeCard key={notice.id} notice={notice} canDelete={canDeleteNotice(context, notice)} onDelete={removeNotice} />)}
              </section>
            </div>
            <aside aria-label="Noticeboard access" className="order-first min-w-0 space-y-4 xl:order-none xl:sticky xl:top-6">
              {contextError ? <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm"><p>{contextError}</p><button type="button" className="mt-3 min-h-11 font-semibold underline" onClick={() => setContextReload((value) => value + 1)}>Retry permissions</button></div>
                : !context ? <p role="status" className="text-sm text-slate-500">Loading your access…</p>
                : <>
                  {canPublish(context) && <button ref={publishButton} type="button" disabled={composing} onClick={() => { setSuccess(''); setComposing(true); }} className="min-h-12 w-full rounded-2xl bg-[#007E9B] px-5 py-4 text-left text-sm font-semibold text-white shadow-sm hover:bg-[#172D49] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60">+ Create notice</button>}
                  <div className="rounded-2xl border border-cyan-100 bg-cyan-50 p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-800">Your Noticeboard access</p>
                    <p className="mt-3 text-sm font-semibold">{roleNames[context.role]}</p>
                    <p className="mt-2 break-words text-xs leading-6 text-[#3E6289]">{context.role === 'SYSTEM_ADMIN' ? 'You can read all notices and publish to the campus or a faculty.' : context.facultyId ? `You can read General notices and notices for ${context.facultyName}.` : 'You can read General notices. Your account has no assigned faculty.'}</p>
                    {!canPublish(context) && <p className="mt-3 text-xs leading-6 text-[#3E6289]">{context.role === 'FACULTY_ADMIN' ? 'Publishing is unavailable until a faculty is assigned to your account.' : 'Your role has read-only access in Sprint 1.'}</p>}
                  </div>
                </>}
            </aside>
          </div>
        </div>
    </div>
  );
}