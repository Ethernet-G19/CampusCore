'use client';

import React, { useMemo, useState } from 'react';
import { ApiError } from '@/services/apiError';
import { bulkInviteStudents } from '@/services/onboardingService';
import { parseBulkEmailText } from '@/lib/onboarding-contract';
import type {
  BulkInviteItemStatus,
  BulkInviteResponse,
  OnboardingContext,
} from '@/types/onboarding';

interface BulkInvitePanelProps {
  context: OnboardingContext;
  onInvitesCompleted: () => void;
}

const STATUS_BADGES: Record<BulkInviteItemStatus, { label: string; className: string }> = {
  SENT: { label: 'Sent', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  SKIPPED_ALREADY_REGISTERED: {
    label: 'Already Registered',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  SKIPPED_PENDING_INVITATION: {
    label: 'Pending Invite',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  SKIPPED_DUPLICATE_IN_REQUEST: {
    label: 'Duplicate Row',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  FAILED_INVALID_EMAIL: {
    label: 'Invalid Email',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
  FAILED_RATE_LIMITED: {
    label: 'Rate Limited',
    className: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  FAILED_DELIVERY: {
    label: 'Delivery Failed',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
};

export default function BulkInvitePanel({ context, onInvitesCompleted }: BulkInvitePanelProps) {
  const defaultFacultyId = context.facultyId || context.faculties[0]?.id || '';
  const [facultyId, setFacultyId] = useState(defaultFacultyId);

  const availableDegrees = useMemo(
    () => context.degrees.filter((degree) => !facultyId || degree.facultyId === facultyId),
    [context.degrees, facultyId]
  );

  const availableBatches = useMemo(() => {
    const degreeIds = new Set(availableDegrees.map((degree) => degree.id));
    return context.batches.filter((batch) => degreeIds.has(batch.degreeId));
  }, [availableDegrees, context.batches]);

  const [batchId, setBatchId] = useState(() => availableBatches[0]?.id || '');
  const [rawEmails, setRawEmails] = useState('');
  const [fileName, setFileName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BulkInviteResponse | null>(null);

  const effectiveBatchId = availableBatches.some((b) => b.id === batchId)
    ? batchId
    : availableBatches[0]?.id || '';

  const parsedEntries = useMemo(() => parseBulkEmailText(rawEmails), [rawEmails]);
  const syntaxWarningCount = parsedEntries.filter((entry) => !entry.validSyntax).length;
  const duplicateCount = parsedEntries.filter((entry) => entry.duplicateInInput).length;
  const validUniqueCount = parsedEntries.filter(
    (entry) => entry.validSyntax && !entry.duplicateInInput
  ).length;

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    if (file.size > 512 * 1024) {
      setError('CSV/text file must be smaller than 512 KB.');
      return;
    }
    try {
      const text = await file.text();
      setFileName(file.name);
      setRawEmails((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text));
    } catch {
      setError('Unable to read the selected file.');
    } finally {
      event.target.value = '';
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setResult(null);

    if (!facultyId || !effectiveBatchId) {
      setError('Select a valid faculty and batch before sending invitations.');
      return;
    }
    if (parsedEntries.length === 0) {
      setError('Enter or upload at least one university email address.');
      return;
    }
    if (parsedEntries.length > 100) {
      setError('A maximum of 100 email entries can be submitted per bulk request.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await bulkInviteStudents({
        facultyId,
        batchId: effectiveBatchId,
        emails: parsedEntries.map((entry) => entry.raw),
      });
      setResult(response);
      if (response.sentCount > 0) {
        onInvitesCompleted();
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to dispatch bulk invitations. Please retry.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const facultyLocked = context.role !== 'SYSTEM_ADMIN';
  const batchLocked = context.role === 'MAIN_REP' && availableBatches.length <= 1;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#172D49]">Bulk Student Onboarding</h2>
            <p className="mt-1 text-xs text-slate-500">
              Send 48-hour single-use magic-link invitations to students in a target batch. Up to 100 emails per batch.
            </p>
          </div>
          <span className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800">
            48h Single-Use Magic Links
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="bulk-faculty" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Target Faculty
              </label>
              <select
                id="bulk-faculty"
                value={facultyId}
                disabled={facultyLocked || isSubmitting}
                onChange={(e) => {
                  setFacultyId(e.target.value);
                  setBatchId('');
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 disabled:cursor-not-allowed disabled:opacity-75 focus:border-[#007E9B] focus:bg-white focus:outline-none"
              >
                {context.faculties.length === 0 ? (
                  <option value="">No faculty available</option>
                ) : (
                  context.faculties.map((faculty) => (
                    <option key={faculty.id} value={faculty.id}>
                      {faculty.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="bulk-batch" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Target Batch
              </label>
              <select
                id="bulk-batch"
                value={effectiveBatchId}
                disabled={batchLocked || isSubmitting || availableBatches.length === 0}
                onChange={(e) => setBatchId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 disabled:cursor-not-allowed disabled:opacity-75 focus:border-[#007E9B] focus:bg-white focus:outline-none"
              >
                {availableBatches.length === 0 ? (
                  <option value="">No batch available in scope</option>
                ) : (
                  availableBatches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      {batch.degreeName} — {batch.name} ({batch.year})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="bulk-emails" className="block text-xs font-semibold text-slate-700">
                Student University Emails
              </label>
              <label className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#007E9B] hover:bg-cyan-50">
                Upload CSV / TXT
                <input
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  onChange={handleFileUpload}
                  disabled={isSubmitting}
                  className="sr-only"
                />
              </label>
            </div>

            <textarea
              id="bulk-emails"
              rows={6}
              value={rawEmails}
              disabled={isSubmitting}
              onChange={(e) => setRawEmails(e.target.value)}
              placeholder={'student1@uom.lk\nstudent2@uom.lk, student3@uom.lk'}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#007E9B] focus:bg-white focus:outline-none"
            />

            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>{parsedEntries.length} entry(s) parsed</span>
              <span className="text-emerald-700 font-medium">{validUniqueCount} valid unique</span>
              {duplicateCount > 0 && (
                <span className="text-amber-700 font-medium">{duplicateCount} duplicate(s)</span>
              )}
              {syntaxWarningCount > 0 && (
                <span className="text-red-600 font-medium">{syntaxWarningCount} syntax warning(s)</span>
              )}
              {fileName && <span className="text-slate-400">Loaded: {fileName}</span>}
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={isSubmitting || !effectiveBatchId || parsedEntries.length === 0}
              className="rounded-xl bg-[#007E9B] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#172D49] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? 'Dispatching invitations...' : 'Send Bulk Invitations'}
            </button>
            {rawEmails && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setRawEmails('');
                  setFileName('');
                  setResult(null);
                  setError('');
                }}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            )}
          </div>
        </form>
      </div>

      {result && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-[#172D49]">Bulk Dispatch Breakdown</h3>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                Total: {result.totalRequested}
              </span>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700">
                Sent: {result.sentCount}
              </span>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">
                Skipped: {result.skippedCount}
              </span>
              <span className="rounded-full bg-red-50 px-3 py-1 text-red-700">
                Failed: {result.failedCount}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Row</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Outcome</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.results.map((item) => {
                  const badge = STATUS_BADGES[item.status];
                  return (
                    <tr key={`${item.row}-${item.email}`} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-500">#{item.row}</td>
                      <td className="px-4 py-3 font-mono text-slate-800">{item.email || '(blank)'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.message}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
