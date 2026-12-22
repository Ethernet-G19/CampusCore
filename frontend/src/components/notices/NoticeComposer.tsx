'use client';

import { useEffect, useRef, useState } from 'react';
import { createNotice, getNoticeDegrees } from '@/services/noticeService';
import { ApiError } from '@/services/api';
import { categoryForAudience } from '@/lib/notice-tabs';
import type { NoticeAudience, NoticeResponseDto, PollRequestDto } from '@/types/notice';
import type { NoticeContext, NoticeDegree } from '@/types/notice-context';

interface Props {
  context: NoticeContext;
  onPublished: (notice: NoticeResponseDto) => void;
  onClose: () => void;
}

/** Main and Sub Reps publish to their own batch or one degree of it; the server derives faculty and batch from their account. */
export function isRep(context: NoticeContext): boolean {
  return context.role === 'MAIN_REP' || context.role === 'SUB_REP';
}

export function canPublish(context: NoticeContext): boolean {
  return context.role === 'SYSTEM_ADMIN' || isRep(context) || (context.role === 'FACULTY_ADMIN' && context.facultyId !== null);
}

const fieldClass = 'mt-2 w-full min-w-0 rounded-xl border border-slate-200 bg-[#F3F6FA] px-4 py-3 text-sm text-[#172D49] outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:opacity-60';

export default function NoticeComposer({ context, onPublished, onClose }: Props) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [audience, setAudience] = useState<NoticeAudience>(
    context.role === 'SYSTEM_ADMIN' ? 'GENERAL' : isRep(context) ? 'BATCH' : 'FACULTY');
  const [pollOn, setPollOn] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [closesAt, setClosesAt] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [degreeId, setDegreeId] = useState('');
  const [degrees, setDegrees] = useState<NoticeDegree[] | null>(null);
  const [degreesError, setDegreesError] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isRep(context)) return;
    let active = true;
    getNoticeDegrees().then((value) => { if (active) setDegrees(value); })
      .catch((cause) => { if (active) setDegreesError(cause instanceof ApiError ? cause.message : 'Unable to load your degrees.'); });
    return () => { active = false; };
  }, [context]);

  if (!canPublish(context)) return null;

  function showError(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!title.trim() || !content.trim()) { showError('Enter a notice title and content.'); return; }
    if (title.length > 255) { showError('The title must be 255 characters or fewer.'); return; }
    let poll: PollRequestDto | undefined;
    if (pollOn) {
      const cleaned = options.map((option) => option.trim()).filter(Boolean);
      const deadline = new Date(closesAt);
      if (!question.trim()) { showError('Enter the poll question.'); return; }
      if (cleaned.length < 2 || cleaned.length > 10) { showError('A poll needs 2 to 10 options.'); return; }
      if (new Set(cleaned.map((option) => option.toLowerCase())).size !== cleaned.length) { showError('Poll options must be different from each other.'); return; }
      if (!closesAt || Number.isNaN(deadline.getTime()) || deadline.getTime() <= Date.now()) { showError('Choose a poll deadline in the future.'); return; }
      poll = { question: question.trim(), closesAt: deadline.toISOString(), options: cleaned };
    }
    const target: NoticeAudience = context.role === 'FACULTY_ADMIN' ? 'FACULTY' : audience;
    const assignedFaculty = context.role === 'FACULTY_ADMIN' ? context.facultyId : facultyId;
    if (target === 'FACULTY' && (!assignedFaculty || (context.role === 'SYSTEM_ADMIN'
        && !context.faculties.some((faculty) => faculty.id === assignedFaculty)))) {
      showError('Select a valid faculty.'); return;
    }
    if (target === 'DEGREE_BATCH' && !(degrees ?? []).some((degree) => degree.id === degreeId)) {
      showError('Select a degree from your batch.'); return;
    }
    inFlight.current = true;
    setPending(true); setError('');
    let notice: NoticeResponseDto;
    try {
      notice = await createNotice({ title: title.trim(), content: content.trim(), category: categoryForAudience(target),
        audience: target, facultyId: target === 'FACULTY' ? assignedFaculty : null,
        ...(target === 'DEGREE_BATCH' ? { degreeId } : {}), ...(poll ? { poll } : {}) });
    } catch (cause) {
      showError(cause instanceof ApiError ? [cause.message, ...(cause.details ?? [])].join(' ')
        : 'Unable to publish this notice. Please retry.');
      inFlight.current = false; setPending(false); return;
    }
    inFlight.current = false; setPending(false);
    // Publication has succeeded even if a subsequent feed reload fails.
    onPublished(notice);
  }

  const academicsAudience = audience === 'BATCH' || audience === 'DEGREE_BATCH';

  return (
    <section aria-labelledby="composer-heading" className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-800">Create a notice</p>
          <h2 id="composer-heading" className="mt-2 text-xl font-bold text-[#172D49] sm:text-2xl">Share with your campus community</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">Choose who can see your update before publishing.</p>
        </div>
        <button type="button" onClick={onClose} disabled={pending} aria-label="Close composer" className="rounded-xl bg-slate-100 px-3 py-2 text-slate-600 focus-visible:outline-indigo-600 disabled:opacity-50">×</button>
      </div>
      <form onSubmit={submit} noValidate className="mt-6 space-y-5">
        <div ref={errorRef} tabIndex={-1} role={error ? 'alert' : undefined} className={error ? 'rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800' : 'hidden'}>{error}</div>
        <fieldset disabled={pending} className="min-w-0 space-y-5">
          {context.role === 'SYSTEM_ADMIN' ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="text-sm font-semibold text-[#172D49]">
                <label htmlFor="notice-audience">Audience</label>
                <select id="notice-audience" className={fieldClass} value={audience} onChange={(event) => setAudience(event.target.value as NoticeAudience)}>
                  <option value="GENERAL">General · All campus</option><option value="FACULTY">Faculty</option>
                </select>
              </div>
              {audience === 'FACULTY' && <div className="text-sm font-semibold text-[#172D49]">
                <label htmlFor="notice-faculty">Faculty</label>
                <select id="notice-faculty" className={fieldClass} required value={facultyId} onChange={(event) => setFacultyId(event.target.value)}>
                  <option value="">Select a faculty</option>
                  {context.faculties.map((faculty) => <option key={faculty.id} value={faculty.id}>{faculty.name}</option>)}
                </select>
                {context.faculties.length === 0 && <span className="mt-2 block text-xs text-slate-500">No faculties are available. You can still publish a General notice.</span>}
              </div>}
            </div>
          ) : isRep(context) ? (
            <div className="space-y-4">
              <div className="text-sm font-semibold text-[#172D49]">
                <label htmlFor="notice-scope">Audience (Academics)</label>
                <select id="notice-scope" className={fieldClass} value={audience} onChange={(event) => setAudience(event.target.value as NoticeAudience)}>
                  <option value="BATCH">My whole batch · all degrees</option>
                  <option value="DEGREE_BATCH">One degree in my batch</option>
                </select>
              </div>
              {audience === 'DEGREE_BATCH' && <div className="text-sm font-semibold text-[#172D49]">
                <label htmlFor="notice-degree">Degree</label>
                <select id="notice-degree" className={fieldClass} required value={degreeId} onChange={(event) => setDegreeId(event.target.value)}>
                  <option value="">Select a degree</option>
                  {(degrees ?? []).map((degree) => <option key={degree.id} value={degree.id}>{degree.name}</option>)}
                </select>
                {degreesError && <span role="alert" className="mt-2 block text-xs text-red-700">{degreesError}</span>}
                {!degreesError && degrees === null && <span className="mt-2 block text-xs text-slate-500">Loading your degrees…</span>}
              </div>}
              <p className="rounded-xl bg-cyan-50 p-4 text-xs text-cyan-900">{audience === 'BATCH'
                ? 'Every student with your batch number, across all degrees of your faculty, can read this notice.'
                : 'Only students of the chosen degree in your batch can read this notice.'}</p>
            </div>
          ) : (
            <div className="rounded-xl bg-cyan-50 p-4 text-sm text-cyan-900">
              <p className="font-semibold">Faculty audience · {context.facultyName}</p>
              <p className="mt-1 text-xs">Only members of your assigned faculty can read this notice.</p>
            </div>
          )}
          <label className="block text-sm font-semibold text-[#172D49]">Notice title
            <input autoFocus required maxLength={255} className={fieldClass} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give your notice a clear title" />
          </label>
          <p className="text-xs text-slate-500">Students will see this under the {academicsAudience ? 'Academics' : 'Campus Life'} tab.</p>
          <label className="block text-sm font-semibold text-[#172D49]">Notice content
            <textarea required rows={5} className={`${fieldClass} resize-y`} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Write a helpful update for your community…" />
          </label>
          <div className="rounded-xl border border-slate-200 p-4">
            <label className="flex items-center gap-3 text-sm font-semibold text-[#172D49]">
              <input type="checkbox" checked={pollOn} onChange={(event) => setPollOn(event.target.checked)} />
              Add a poll to this notice
            </label>
            {pollOn && <div className="mt-4 space-y-4">
              <label className="block text-sm font-semibold text-[#172D49]">Poll question
                <input maxLength={500} className={fieldClass} value={question} onChange={(event) => setQuestion(event.target.value)} />
              </label>
              {options.map((option, index) => <div key={index} className="flex items-center gap-2">
                <input aria-label={`Poll option ${index + 1}`} maxLength={255} className={fieldClass} value={option} placeholder={`Option ${index + 1}`}
                  onChange={(event) => setOptions(options.map((current, at) => at === index ? event.target.value : current))} />
                {options.length > 2 && <button type="button" aria-label={`Remove option ${index + 1}`} onClick={() => setOptions(options.filter((_, at) => at !== index))} className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-600">Remove</button>}
              </div>)}
              {options.length < 10 && <button type="button" onClick={() => setOptions([...options, ''])} className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold text-[#172D49]">Add option</button>}
              <label className="block text-sm font-semibold text-[#172D49]">Voting closes
                <input type="datetime-local" className={fieldClass} value={closesAt} onChange={(event) => setClosesAt(event.target.value)} />
              </label>
            </div>}
          </div>
        </fieldset>
        <div className="flex flex-col gap-4 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-slate-500">Your name and publication time are added automatically.</p>
          <button type="submit" disabled={pending} className="min-h-11 shrink-0 rounded-xl bg-[#007E9B] px-6 py-3 text-sm font-semibold text-white hover:bg-[#172D49] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60">
            {pending ? 'Publishing…' : 'Publish notice'}
          </button>
        </div>
      </form>
    </section>
  );
}