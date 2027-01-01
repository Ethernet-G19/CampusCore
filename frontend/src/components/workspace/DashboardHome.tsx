'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/common/Button';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBanner, type StatusBannerState } from '@/components/common/StatusBanner';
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
  const activeCategoryButton = useRef<HTMLButtonElement>(null);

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
  let noticeStatus: StatusBannerState | null = null;
  if (pending) {
    noticeStatus = { kind: 'loading', message: 'Loading campus notices…' };
  } else if (error) {
    noticeStatus = {
      kind: 'error',
      message: 'Campus updates could not be loaded.',
      action: <Button onClick={() => {
        activeCategoryButton.current?.focus();
        setReload((value) => value + 1);
      }}>Retry</Button>,
    };
  } else if (notices.length === 0) {
    noticeStatus = { kind: 'empty', title: 'No notices yet', message: 'Updates will appear here when published.' };
  }

  return <div className="mx-auto w-full max-w-[1500px] min-w-0">
    <PageHeader
      eyebrow="Your campus, connected"
      title={`Welcome back${firstName ? `, ${firstName}` : ''}.`}
      description="The latest updates from your campus community."
    />
    <div className="mt-8 grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,13fr)_minmax(280px,7fr)]">
      <div className="min-w-0 space-y-5">
        <div role="group" aria-label="Home notice category" className="flex min-w-0 flex-wrap items-center gap-2 rounded-ui-panel border border-ui-border bg-ui-surface p-2">
          {categories.map((item) => <Button
            key={item.value}
            ref={category === item.value ? activeCategoryButton : undefined}
            variant={category === item.value ? 'primary' : 'ghost'}
            aria-pressed={category === item.value}
            aria-controls="home-notice-results"
            onClick={() => setCategory(item.value)}
            className="flex-1"
          >{item.label}</Button>)}
          <span className="hidden px-3 font-ui text-ui-meta font-semibold uppercase tracking-wide text-ui-muted sm:inline">Live notices</span>
        </div>
        <div>
          <StatusBanner state={noticeStatus} />
          <section id="home-notice-results" aria-labelledby="home-notices-heading" aria-busy={pending} className="min-w-0">
            <h2 id="home-notices-heading" className="sr-only">{category === 'ACADEMICS' ? 'Academic' : 'Campus life'} updates</h2>
            {!noticeStatus && <div className="space-y-4">
              {notices.map((notice) => <NoticeCard key={notice.id} notice={notice} />)}
            </div>}
          </section>
        </div>
        <ButtonLink href="/dashboard/notices" variant="secondary">Open full Noticeboard <span aria-hidden="true">→</span></ButtonLink>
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
