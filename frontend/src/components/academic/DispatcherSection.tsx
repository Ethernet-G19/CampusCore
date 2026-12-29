"use client";

import React, { useState } from "react";
import { Faculty, FacultyInvitation } from "@/types/academic";

interface DispatcherSectionProps {
  faculties: Faculty[];
  invitations: FacultyInvitation[];
  onDispatch: (facultyId: string, email: string, facultyName: string) => Promise<void>;
}

export default function DispatcherSection({
  faculties,
  invitations,
  onDispatch,
}: DispatcherSectionProps) {
  const [selectedFacultyId, setSelectedFacultyId] = useState(faculties[0]?.id || "");
  const [email, setEmail] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const effectiveFacultyId = faculties.some((faculty) => faculty.id === selectedFacultyId)
    ? selectedFacultyId
    : faculties[0]?.id || "";
  const selectedFaculty = faculties.find((faculty) => faculty.id === effectiveFacultyId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    if (!selectedFaculty) {
      setErrorMsg("Select a faculty before sending an invitation.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onDispatch(selectedFaculty.id, email, selectedFaculty.name);
      setSuccessMsg(`Invitation dispatched to ${email}`);
      setEmail("");
      setTimeout(() => setSuccessMsg(""), 4000);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Unable to dispatch invitation.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top 2-Column Invitation Panel (D-A3) */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm">
        <h3 className="text-base font-bold text-slate-800 mb-6">
          Invite a Faculty Administrator
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Form */}
          <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-4">
            <div>
              <h4 className="text-xs font-bold text-slate-800">
                New 48-hour invitation
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Single-use magic link &middot; Secure role onboarding
              </p>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                SELECT FACULTY
              </label>
              <select
                value={effectiveFacultyId}
                disabled={faculties.length === 0 || isSubmitting}
                onChange={(e) => setSelectedFacultyId(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#00838f]"
              >
                {faculties.length === 0 && <option value="">No faculty available</option>}
                {faculties.map((f) => (
                  <option key={f.id} value={f.id}>
                    Faculty of {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                UNIVERSITY EMAIL
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@uom.lk"
                required
                disabled={isSubmitting}
                className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00838f]"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting || !selectedFaculty}
                className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-[#007b8a] hover:bg-[#006975] shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "Dispatching..." : "Dispatch invite"}
              </button>
              {errorMsg && <p role="alert" className="mt-2 text-xs text-red-600">{errorMsg}</p>}
              {successMsg && (
                <p className="mt-2 text-xs text-emerald-600 font-medium">
                  {successMsg}
                </p>
              )}
            </div>
          </form>

          {/* Right: Link validity preview (D-A3) */}
          <div className="lg:col-span-5 p-6 rounded-xl border-2 border-[#0096a6] bg-white space-y-4">
            <div>
              <h4 className="text-xs font-bold text-slate-800">
                Link validity preview
              </h4>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Expires 48 hours after issuance<br />
                Single-use link &middot; Email delivery
              </p>
            </div>

            <div className="pt-4">
              <span className="inline-block px-3 py-1.5 rounded-full bg-[#e0f7f6] text-[#006d77] text-xs font-medium">
                Restricted faculty admin
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: Invitation history (D-A3) */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm">
        <h4 className="text-sm font-semibold text-slate-800 mb-4">
          Invitation history
        </h4>

        <div className="overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-[#e0f4f4] text-[#006d77] uppercase text-[10px] font-bold tracking-wider">
              <tr>
                <th className="py-3 px-5">FACULTY</th>
                <th className="py-3 px-5">INVITEE</th>
                <th className="py-3 px-5">SENT</th>
                <th className="py-3 px-5 text-right">STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invitations.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-5 font-medium text-slate-900">
                    {inv.facultyName}
                  </td>
                  <td className="py-3.5 px-5 text-slate-600 font-mono text-[11px]">
                    {inv.inviteeEmail}
                  </td>
                  <td className="py-3.5 px-5 text-slate-500">
                    {inv.sentDate}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        inv.status === "Activated"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-[#e0f7f6] text-[#006d77]"
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
