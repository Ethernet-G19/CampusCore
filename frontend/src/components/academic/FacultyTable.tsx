"use client";

import React, { useState, useMemo } from "react";
import { Faculty } from "@/types/academic";

interface FacultyTableProps {
  faculties: Faculty[];
  onAdd: () => void;
  onEdit: (faculty: Faculty) => void;
  onDelete: (faculty: Faculty) => void;
  onViewDegrees: (facultyId: string) => void;
}

export default function FacultyTable({
  faculties,
  onAdd,
  onEdit,
  onDelete,
  onViewDegrees,
}: FacultyTableProps) {
  const [searchTerm, setSearchTerm] = useState("");

  const filteredFaculties = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return faculties;
    return faculties.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.code && f.code.toLowerCase().includes(q)) ||
        (f.adminName && f.adminName.toLowerCase().includes(q))
    );
  }, [faculties, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Main Faculty Directory Card (D-A2) */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm">
        {/* Top Header & Search Area */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex-1 max-w-xl">
            <h3 className="text-base font-bold text-slate-800">
              Faculty directory
            </h3>
            <p className="text-[10px] font-bold text-slate-400 tracking-wider uppercase mt-2">
              SEARCH FACULTIES
            </p>
            <div className="mt-1.5">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name, code or administrator"
                className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00838f] focus:bg-white transition-all"
              />
            </div>
          </div>

          <button
            onClick={onAdd}
            className="self-start sm:self-center px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-[#007b8a] hover:bg-[#006975] shadow-sm transition-all"
          >
            + Add Faculty
          </button>
        </div>

        {/* Table matching D-A2 */}
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-[#e0f4f4] text-[#006d77] uppercase text-[10px] font-bold tracking-wider">
              <tr>
                <th className="py-3 px-5">FACULTY</th>
                <th className="py-3 px-5">CODE</th>
                <th className="py-3 px-5">FACULTY ADMIN</th>
                <th className="py-3 px-5">CREATED</th>
                <th className="py-3 px-5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredFaculties.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    No faculties found matching &quot;{searchTerm}&quot;
                  </td>
                </tr>
              ) : (
                filteredFaculties.map((fac) => (
                  <tr
                    key={fac.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3.5 px-5 font-medium text-slate-900">
                      {fac.name}
                    </td>
                    <td className="py-3.5 px-5 font-mono text-slate-500">
                      {fac.code || "FIT"}
                    </td>
                    <td className="py-3.5 px-5 text-slate-600">
                      {fac.adminName || "Pending appointment"}
                    </td>
                    <td className="py-3.5 px-5 text-slate-500">
                      {fac.createdAt || "12 Jan 2026"}
                    </td>
                    <td className="py-3.5 px-5 text-right space-x-2">
                      <button
                        onClick={() => onEdit(fac)}
                        className="text-[#007b8a] hover:underline font-medium"
                      >
                        Edit
                      </button>
                      <span className="text-slate-300">&middot;</span>
                      <button
                        onClick={() => onDelete(fac)}
                        className="text-[#007b8a] hover:underline font-medium"
                      >
                        Delete
                      </button>
                      <span className="text-slate-300">&middot;</span>
                      <button
                        onClick={() => onViewDegrees(fac.id)}
                        className="text-[#007b8a] hover:underline font-semibold"
                        title="View degrees under this faculty"
                      >
                        Structure
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Governance Controls Card (D-A2) */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm">
        <h4 className="text-sm font-semibold text-slate-800">
          Governance controls
        </h4>
        <p className="text-xs text-slate-400 mt-1">
          All structural changes require administrator confirmation and are logged.
        </p>
      </div>
    </div>
  );
}
