'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/services/api';
import {
  cancelPendingInvitation,
  demoteFromSubRep,
  getRoster,
  promoteToSubRep,
  resendPendingInvitation,
} from '@/services/onboardingService';
import { canManagePendingInvitation } from '@/lib/onboarding-contract';
import type {
  ActivationStatus,
  OnboardingContext,
  RosterFilters,
  RosterMember,
} from '@/types/onboarding';

interface StudentRosterPanelProps {
  context: OnboardingContext;
  refreshSignal: number;
}

const ROLE_LABELS: Record<RosterMember['role'], string> = {
  SYSTEM_ADMIN: 'System Admin',
  FACULTY_ADMIN: 'Faculty Admin',
  MAIN_REP: 'Main Rep',
  SUB_REP: 'Sub Rep',
  STUDENT: 'Student',
};

export default function StudentRosterPanel({ context, refreshSignal }: StudentRosterPanelProps) {
  const [members, setMembers] = useState<RosterMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [updatingInvitationEmail, setUpdatingInvitationEmail] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [facultyFilter, setFacultyFilter] = useState<string>(
    context.role === 'SYSTEM_ADMIN' ? 'ALL' : context.facultyId || 'ALL'
  );
  const [degreeFilter, setDegreeFilter] = useState<string>('ALL');
  const [batchFilter, setBatchFilter] = useState<string>(
    context.role === 'MAIN_REP' && context.batches.length === 1 ? context.batches[0].id : 'ALL'
  );
  const [statusFilter, setStatusFilter] = useState<'ALL' | ActivationStatus>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'STUDENT' | 'SUB_REP' | 'MAIN_REP'>('ALL');

  const degreeOptions = useMemo(
    () =>
      context.degrees.filter(
        (degree) => facultyFilter === 'ALL' || degree.facultyId === facultyFilter
      ),
    [context.degrees, facultyFilter]
  );

  const batchOptions = useMemo(() => {
    const allowedDegreeIds = new Set(degreeOptions.map((degree) => degree.id));
    return context.batches.filter(
      (batch) =>
        (degreeFilter === 'ALL' ? allowedDegreeIds.has(batch.degreeId) : batch.degreeId === degreeFilter)
    );
  }, [context.batches, degreeFilter, degreeOptions]);

  const loadRoster = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const filters: RosterFilters = {};
      if (context.role === 'SYSTEM_ADMIN' && facultyFilter !== 'ALL') {
        filters.facultyId = facultyFilter;
      }
      if (context.role !== 'MAIN_REP' && degreeFilter !== 'ALL') {
        filters.degreeId = degreeFilter;
      }
      if (batchFilter !== 'ALL') {
        filters.batchId = batchFilter;
      }
      if (statusFilter !== 'ALL') {
        filters.status = statusFilter;
      }
      if (roleFilter !== 'ALL') {
        filters.role = roleFilter;
      }
      const list = await getRoster(filters);
      setMembers(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load student roster.');
    } finally {
      setLoading(false);
    }
  }, [batchFilter, context.role, degreeFilter, facultyFilter, roleFilter, statusFilter]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster, refreshSignal]);

  const visibleMembers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return members;
    return members.filter((member) => {
      const fullName = `${member.firstName || ''} ${member.lastName || ''}`.trim().toLowerCase();
      return (
        member.email.toLowerCase().includes(query) ||
        fullName.includes(query) ||
        (member.batchName || '').toLowerCase().includes(query)
      );
    });
  }, [members, searchQuery]);

  async function handleRoleChange(member: RosterMember, action: 'promote' | 'demote') {
    if (!member.userId) return;
    setUpdatingUserId(member.userId);
    setError('');
    setActionMessage('');
    try {
      const updated =
        action === 'promote'
          ? await promoteToSubRep(member.userId)
          : await demoteFromSubRep(member.userId);
      setMembers((prev) =>
        prev.map((item) =>
          item.userId === updated.userId ? { ...item, role: updated.role } : item
        )
      );
      setActionMessage(
        `${updated.firstName} ${updated.lastName} is now ${ROLE_LABELS[updated.role]}.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update representative role.');
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handlePendingInvitationAction(member: RosterMember, action: 'resend' | 'cancel') {
    setUpdatingInvitationEmail(member.email);
    setError('');
    setActionMessage('');
    try {
      if (action === 'resend') {
        await resendPendingInvitation(member.email);
        setActionMessage(`Invitation resent to ${member.email}.`);
      } else {
        await cancelPendingInvitation(member.email);
        setActionMessage(`Invitation cancelled for ${member.email}.`);
      }
      await loadRoster();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update pending invitation.');
    } finally {
      setUpdatingInvitationEmail(null);
    }
  }

  const activeCount = members.filter((m) => m.activationStatus === 'ACTIVE').length;
  const pendingCount = members.filter((m) => m.activationStatus === 'PENDING').length;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#172D49]">Student Roster &amp; Representatives</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              View active accounts and pending 48-hour invitations within your authorized organizational scope.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700">
              Active: {activeCount}
            </span>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">
              Pending: {pendingCount}
            </span>
            <button
              type="button"
              onClick={loadRoster}
              disabled={loading}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name or email..."
            aria-label="Search roster"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#007E9B] focus:bg-white focus:outline-none lg:col-span-2"
          />

          {context.role === 'SYSTEM_ADMIN' && (
            <select
              aria-label="Filter by faculty"
              value={facultyFilter}
              onChange={(e) => {
                setFacultyFilter(e.target.value);
                setDegreeFilter('ALL');
                setBatchFilter('ALL');
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#007E9B] focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Faculties</option>
              {context.faculties.map((faculty) => (
                <option key={faculty.id} value={faculty.id}>
                  {faculty.name}
                </option>
              ))}
            </select>
          )}

          {context.role !== 'MAIN_REP' && (
            <select
              aria-label="Filter by degree"
              value={degreeFilter}
              onChange={(e) => {
                setDegreeFilter(e.target.value);
                setBatchFilter('ALL');
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#007E9B] focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Degrees</option>
              {degreeOptions.map((degree) => (
                <option key={degree.id} value={degree.id}>
                  {degree.name}
                </option>
              ))}
            </select>
          )}

          {context.role !== 'MAIN_REP' && (
            <select
              aria-label="Filter by batch"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#007E9B] focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Batches</option>
              {batchOptions.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.name} ({batch.year})
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter by activation status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ActivationStatus)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#007E9B] focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="PENDING">Pending Only</option>
          </select>

          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) =>
              setRoleFilter(e.target.value as 'ALL' | 'STUDENT' | 'SUB_REP' | 'MAIN_REP')
            }
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#007E9B] focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Roles</option>
            <option value="STUDENT">Student</option>
            <option value="SUB_REP">Sub Rep</option>
            <option value="MAIN_REP">Main Rep</option>
          </select>
        </div>

        {actionMessage && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
            {actionMessage}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Scope</th>
                <th className="px-4 py-3">Activation</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    Loading batch roster...
                  </td>
                </tr>
              ) : visibleMembers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    No matching student or representative records found in this scope.
                  </td>
                </tr>
              ) : (
                visibleMembers.map((member) => {
                  const fullName =
                    member.firstName || member.lastName
                      ? `${member.firstName || ''} ${member.lastName || ''}`.trim()
                      : 'Awaiting registration';
                  const isBusy = member.userId !== null && updatingUserId === member.userId;
                  const isInvitationBusy = updatingInvitationEmail === member.email;
                  const canPromote =
                    context.canManageOnboarding &&
                    member.activationStatus === 'ACTIVE' &&
                    member.role === 'STUDENT' &&
                    Boolean(member.userId) &&
                    Boolean(member.batchId);
                  const canDemote =
                    context.canManageOnboarding &&
                    member.activationStatus === 'ACTIVE' &&
                    member.role === 'SUB_REP' &&
                    Boolean(member.userId) &&
                    Boolean(member.batchId);

                  return (
                    <tr
                      key={member.userId || `pending-${member.email}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#172D49]">{fullName}</p>
                        <p className="font-mono text-[11px] text-slate-500">{member.email}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            member.role === 'MAIN_REP'
                              ? 'bg-indigo-50 text-indigo-700'
                              : member.role === 'SUB_REP'
                              ? 'bg-cyan-50 text-cyan-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {ROLE_LABELS[member.role]}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {[
                          member.facultyName,
                          member.degreeName,
                          member.batchName ? `${member.batchName}${member.batchYear ? ` (${member.batchYear})` : ''}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3.5">
                        {member.activationStatus === 'ACTIVE' ? (
                          <span className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Active
                          </span>
                        ) : (
                          <div>
                            <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              Pending
                            </span>
                            {member.invitationExpiresAt && (
                              <p className="mt-1 text-[10px] text-slate-400">
                                Expires {new Date(member.invitationExpiresAt).toLocaleDateString()}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {member.activationStatus === 'PENDING' &&
                        member.userId === null &&
                        context.canManageOnboarding &&
                        canManagePendingInvitation(context.role, member.role) ? (
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              disabled={isInvitationBusy}
                              onClick={() => handlePendingInvitationAction(member, 'resend')}
                              className="rounded-lg bg-[#007E9B] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#172D49] disabled:opacity-60"
                            >
                              {isInvitationBusy ? 'Updating...' : 'Resend invite'}
                            </button>
                            <button
                              type="button"
                              disabled={isInvitationBusy}
                              onClick={() => handlePendingInvitationAction(member, 'cancel')}
                              className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                            >
                              Cancel invite
                            </button>
                          </div>
                        ) : canPromote ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRoleChange(member, 'promote')}
                            className="rounded-lg bg-[#007E9B] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#172D49] disabled:opacity-60"
                          >
                            {isBusy ? 'Updating...' : 'Promote to Sub Rep'}
                          </button>
                        ) : canDemote ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRoleChange(member, 'demote')}
                            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                          >
                            {isBusy ? 'Updating...' : 'Demote to Student'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {member.activationStatus === 'PENDING'
                              ? 'Awaiting activation'
                              : member.role === 'MAIN_REP'
                              ? 'Batch Main Rep'
                              : 'No action available'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
