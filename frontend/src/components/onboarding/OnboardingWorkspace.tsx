'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import LogoutButton from '@/components/layout/LogoutButton';
import { ApiError } from '@/services/apiError';
import { getOnboardingContext } from '@/services/onboardingService';
import type { OnboardingContext } from '@/types/onboarding';
import BulkInvitePanel from './BulkInvitePanel';
import StudentRosterPanel from './StudentRosterPanel';

type WorkspaceTab = 'roster' | 'bulk';

const ROLE_NAMES: Record<OnboardingContext['role'], string> = {
  SYSTEM_ADMIN: 'System Admin',
  FACULTY_ADMIN: 'Faculty Admin',
  MAIN_REP: 'Main Rep',
  SUB_REP: 'Sub Rep',
  STUDENT: 'Student',
};

export default function OnboardingWorkspace() {
  const [context, setContext] = useState<OnboardingContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('roster');
  const [rosterRefreshSignal, setRosterRefreshSignal] = useState(0);

  const loadContext = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getOnboardingContext();
      setContext(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to load onboarding permissions. Please retry.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#172D49]">
      {/* Standalone navigation shell; ready to slot inside Senan's Desktop Shell PR once merged */}
      <aside className="hidden border-r border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:flex lg:w-60 lg:flex-col lg:px-5 lg:py-8">
        <Link href="/dashboard" className="text-2xl font-bold tracking-tight">
          Campus<span className="text-[#007E9B]">Core</span>
        </Link>
        <p className="mt-1 text-xs text-slate-500">University workspace</p>
        <nav aria-label="Workspace" className="mt-9 space-y-2 border-t border-slate-100 pt-6 text-sm">
          <Link href="/dashboard" className="block rounded-xl px-4 py-3 text-[#3E6289] hover:bg-slate-50">
            Dashboard
          </Link>
          <Link href="/dashboard/notices" className="block rounded-xl px-4 py-3 text-[#3E6289] hover:bg-slate-50">
            Noticeboard
          </Link>
          <Link
            href="/dashboard/onboarding"
            aria-current="page"
            className="block rounded-xl border-l-4 border-[#16B6C9] bg-cyan-50 px-4 py-3 font-semibold text-cyan-900"
          >
            Onboarding &amp; Reps
          </Link>
          {context?.role === 'SYSTEM_ADMIN' && (
            <Link href="/admin/academic" className="block rounded-xl px-4 py-3 text-[#3E6289] hover:bg-slate-50">
              Academic management
            </Link>
          )}
        </nav>
      </aside>

      <div className="lg:ml-60">
        <header className="flex min-h-20 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4 sm:px-10">
          <div className="flex items-center gap-4 text-sm font-semibold text-[#3E6289]">
            <Link href="/dashboard">
              CampusCore <span className="mx-2 text-slate-300">/</span> Onboarding &amp; Reps
            </Link>
          </div>
          <div className="flex min-w-0 items-center gap-4">
            {context && (
              <div className="min-w-0 text-right">
                <p className="max-w-56 truncate text-sm font-semibold">{context.displayName}</p>
                <p className="text-xs text-[#3E6289]">
                  {ROLE_NAMES[context.role]}
                  {context.facultyName ? ` · ${context.facultyName}` : ''}
                </p>
              </div>
            )}
            <LogoutButton />
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-7 sm:px-10 sm:py-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-800">
            Identity &amp; Batch Governance
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Bulk Onboarding &amp; Representative Management
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Invite students in bulk via university email, monitor activation status, and manage batch Sub-Representatives.
          </p>

          {loading ? (
            <div role="status" className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Loading your onboarding scope...
            </div>
          ) : error ? (
            <div role="alert" className="mt-8 rounded-2xl border border-red-200 bg-white p-6">
              <p className="text-sm font-semibold text-red-700">{error}</p>
              <button
                type="button"
                onClick={loadContext}
                className="mt-4 rounded-xl bg-[#172D49] px-4 py-2 text-xs font-semibold text-white"
              >
                Retry
              </button>
            </div>
          ) : !context || !context.canManageOnboarding ? (
            <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
              <p className="font-semibold">Onboarding &amp; Representative Management Restricted</p>
              <p className="mt-1 text-xs leading-relaxed">
                {context?.role === 'STUDENT' || context?.role === 'SUB_REP'
                  ? 'Only System Admins, Faculty Admins, and assigned Main Reps can send bulk invitations or manage Sub Reps.'
                  : 'Your account must be assigned to a faculty/batch before managing onboarding.'}
              </p>
            </div>
          ) : (
            <div className="mt-8 space-y-6">
              <div role="tablist" aria-label="Onboarding sections" className="inline-flex gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'roster'}
                  onClick={() => setActiveTab('roster')}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                    activeTab === 'roster'
                      ? 'bg-[#007E9B] text-white shadow-sm'
                      : 'text-[#3E6289] hover:bg-slate-50'
                  }`}
                >
                  Student Roster &amp; Sub Reps
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'bulk'}
                  onClick={() => setActiveTab('bulk')}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                    activeTab === 'bulk'
                      ? 'bg-[#007E9B] text-white shadow-sm'
                      : 'text-[#3E6289] hover:bg-slate-50'
                  }`}
                >
                  Bulk Student Invitations
                </button>
              </div>

              {activeTab === 'roster' ? (
                <StudentRosterPanel context={context} refreshSignal={rosterRefreshSignal} />
              ) : (
                <BulkInvitePanel
                  context={context}
                  onInvitesCompleted={() => setRosterRefreshSignal((prev) => prev + 1)}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
