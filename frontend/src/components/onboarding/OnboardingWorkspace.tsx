'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/services/api';
import { getOnboardingContext } from '@/services/onboardingService';
import type { OnboardingContext } from '@/types/onboarding';
import BulkInvitePanel from './BulkInvitePanel';
import StudentRosterPanel from './StudentRosterPanel';

type WorkspaceTab = 'roster' | 'bulk';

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
    <div className="mx-auto max-w-7xl text-[#172D49]">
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
    </div>
  );
}
