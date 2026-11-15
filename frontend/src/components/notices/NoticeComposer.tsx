'use client';

import { useRef, useState } from 'react';
import { createNotice } from '@/services/noticeService';
import { ApiError } from '@/services/api';
import type { NoticeAudience, NoticeCategory, NoticeResponseDto } from '@/types/notice';
import type { NoticeContext } from '@/types/notice-context';

interface Props {
  context: NoticeContext;
  initialCategory: NoticeCategory;
  onPublished: (notice: NoticeResponseDto) => void;
  onClose: () => void;
}

export function canPublish(context: NoticeContext): boolean {
  return context.role === 'SYSTEM_ADMIN' || (context.role === 'FACULTY_ADMIN' && context.facultyId !== null);
}

const fieldClass = 'mt-2 w-full min-w-0 rounded-xl border border-slate-200 bg-[#F3F6FA] px-4 py-3 text-sm text-[#172D49] outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:opacity-60';

export default function NoticeComposer({ context, initialCategory, onPublished, onClose }: Props) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<NoticeCategory>(initialCategory);
  const [audience, setAudience] = useState<NoticeAudience>(context.role === 'SYSTEM_ADMIN' ? 'GENERAL' : 'FACULTY');
  const [facultyId, setFacultyId] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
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
    const assignedFaculty = context.role === 'FACULTY_ADMIN' ? context.facultyId : facultyId;
    if (audience === 'FACULTY' && (!assignedFaculty || (context.role === 'SYSTEM_ADMIN'
        && !context.faculties.some((faculty) => faculty.id === assignedFaculty)))) {
      showError('Select a valid faculty.'); return;
    }
    inFlight.current = true;
    setPending(true); setError('');
    let notice: NoticeResponseDto;
    try {
      notice = await createNotice({ title: title.trim(), content: content.trim(), category,
        audience: context.role === 'FACULTY_ADMIN' ? 'FACULTY' : audience,
        facultyId: audience === 'GENERAL' ? null : assignedFaculty });
    } catch (cause) {
      showError(cause instanceof ApiError ? [cause.message, ...(cause.details ?? [])].join(' ')
        : 'Unable to publish this notice. Please retry.');
      inFlight.current = false; setPending(false); return;
    }
    inFlight.current = false; setPending(false);
    // Publication has succeeded even if a subsequent feed reload fails.
    onPublished(notice);
  }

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
          ) : <div className="rounded-xl bg-cyan-50 p-4 text-sm text-cyan-900">
            <p className="font-semibold">Faculty audience · {context.facultyName}</p>
            <p className="mt-1 text-xs">Only members of your assigned faculty can read this notice.</p>
          </div>}
          <label className="block text-sm font-semibold text-[#172D49]">Notice title
            <input autoFocus required maxLength={255} className={fieldClass} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give your notice a clear title" />
          </label>
          <div className="text-sm font-semibold text-[#172D49]">
            <label htmlFor="notice-category">Category</label>
            <select id="notice-category" className={fieldClass} value={category} onChange={(event) => setCategory(event.target.value as NoticeCategory)}>
              <option value="ACADEMIC">Academics</option><option value="CAMPUS_LIFE">Campus Life</option>
            </select>
          </div>
          <label className="block text-sm font-semibold text-[#172D49]">Notice content
            <textarea required rows={5} className={`${fieldClass} resize-y`} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Write a helpful update for your community…" />
          </label>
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
