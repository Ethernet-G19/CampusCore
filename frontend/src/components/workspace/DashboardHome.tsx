'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import NoticeCard from '@/components/notices/NoticeCard';
import { getNotices } from '@/services/noticeService';
import type { NoticeResponseDto } from '@/types/notice';
import { latestForTab, type NoticeTab } from '@/lib/notice-tabs';
import { canAccessAcademicAdmin, workspaceRoleLabels } from '@/lib/workspace';
import { useWorkspaceIdentity } from './WorkspaceShell';

const categories: { value: NoticeTab; label: string }[] = [
  { value: 'ACADEMICS', label: 'Academics' },
  { value: 'CAMPUS_LIFE', label: 'Campus Life' },
];

export default function DashboardHome() {
  const identity = useWorkspaceIdentity();
  const [category, setCategory] = useState<NoticeTab>('ACADEMICS');
  const [notices, setNotices] = useState<NoticeResponseDto[]>([]);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setPending(true); setError(false); setNotices([]);
    getNotices().then((items) => {
  if (active) setNotices(latestForTab(items, category));
  }).catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [category, reload]);

  const firstName = identity?.displayName.trim().split(/\s+/)[0];
  return <div className="mx-auto w-full max-w-[1500px] min-w-0">
    <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-[#007E9B]">Your campus, connected</p>
    <h1 className="mt-2 break-words text-2xl font-bold tracking-tight sm:text-3xl">Welcome back{firstName ? `, ${firstName}` : ''}.</h1>
    <p className="mt-2 text-sm text-[#728496]">The latest updates from your campus community.</p>
    <div className="mt-8 grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,13fr)_minmax(280px,7fr)]">
      <div className="min-w-0 space-y-5">
        <div role="group" aria-label="Home notice category" className="flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-[#E8EEF2] bg-white p-2">
          {categories.map((item) => <button key={item.value} type="button" aria-pressed={category === item.value} onClick={() => setCategory(item.value)}
            className={`min-h-10 flex-1 rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007E9B] ${category === item.value ? 'bg-[#007E9B] text-white' : 'text-[#006F8B] hover:bg-[#DDF3F3]'}`}>{item.label}</button>)}
          <span className="hidden px-3 text-[11px] font-bold uppercase tracking-wide text-[#728496] sm:inline">Live notices</span>
        </div>
        <section aria-label={`${category === 'ACADEMICS' ? 'Academic' : 'Campus life'} updates`} aria-busy={pending} className="min-w-0 space-y-4">
          {pending ? <div role="status" className="rounded-[20px] border border-[#E8EEF2] bg-white px-6 py-12 text-center text-sm text-[#728496]">Loading campus notices…</div>
            : error ? <div role="alert" className="rounded-[20px] border border-amber-200 bg-white p-6"><p className="text-sm text-slate-700">Campus updates could not be loaded.</p><button type="button" onClick={() => setReload((value) => value + 1)} className="mt-4 rounded-xl bg-[#007E9B] px-4 py-2 text-sm font-semibold text-white">Retry</button></div>
            : notices.length === 0 ? <div role="status" className="rounded-[20px] border border-dashed border-slate-300 bg-white px-6 py-12 text-center"><p className="font-semibold">No notices yet</p><p className="mt-2 text-sm text-[#728496]">Updates will appear here when published.</p></div>
            : notices.map((notice) => <NoticeCard key={notice.id} notice={notice} />)}
        </section>
        <Link href="/dashboard/notices" className="inline-flex min-h-11 items-center rounded-xl border border-[#007E9B] px-4 py-2 text-sm font-semibold text-[#006F8B] hover:bg-[#DDF3F3]">Open full Noticeboard →</Link>
      </div>
      <aside aria-label="At a glance" className="min-w-0 space-y-4">
        <h2 className="px-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#728496]">At a glance</h2>
        <section className="rounded-2xl bg-[#DDF3F3] p-5 text-sm text-[#006F8B]"><p className="font-semibold">Your campus workspace</p><p className="mt-2 text-xs leading-5">Campus updates and the services available to your role.</p></section>
        <section className="rounded-[20px] border border-[#E8EEF2] bg-white p-6 shadow-sm">
          <h3 className="font-bold">Your access</h3>
          {identity ? <><p className="mt-3 text-sm font-semibold text-[#007E9B]">{workspaceRoleLabels[identity.role]}</p><p className="mt-2 text-xs leading-6 text-[#728496]">{identity.facultyName ? `Faculty: ${identity.facultyName}` : 'No faculty assigned to this account.'}</p></>
            : <p className="mt-3 text-xs leading-6 text-[#728496]">Your profile will appear when the session service is available.</p>}
        </section>
        <section className="rounded-[20px] border border-[#E8EEF2] bg-white p-6 shadow-sm">
          <h3 className="font-bold">Quick access</h3>
          <Link href="/dashboard/notices" className="mt-4 block rounded-xl bg-[#F3F6FA] px-4 py-3 text-sm font-semibold text-[#006F8B] hover:bg-[#DDF3F3]">Browse campus notices</Link>
          {identity && ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'].includes(identity.role) && <Link href="/dashboard/onboarding" className="mt-3 block rounded-xl bg-[#F3F6FA] px-4 py-3 text-sm font-semibold text-[#006F8B] hover:bg-[#DDF3F3]">Onboarding &amp; Reps</Link>}
          <Link href="/dashboard/bookings" className="mt-3 block rounded-xl bg-[#F3F6FA] px-4 py-3 text-sm font-semibold text-[#006F8B] hover:bg-[#DDF3F3]">Book a campus facility</Link>
          {canAccessAcademicAdmin(identity?.role) && <Link href="/admin/academic" className="mt-3 block rounded-xl bg-[#F3F6FA] px-4 py-3 text-sm font-semibold text-[#006F8B] hover:bg-[#DDF3F3]">Manage academics</Link>}
          <p className="mt-4 text-xs leading-5 text-[#728496]">Calendar and other modules will appear as their Sprint 2 features are completed.</p>
        </section>
      </aside>
    </div>
  </div>;
}
