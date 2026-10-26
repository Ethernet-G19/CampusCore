"use client";

import React, { useState, useMemo } from "react";
import { Degree, Faculty } from "@/types/academic";

interface DegreeTableProps {
  degrees: Degree[];
  faculties: Faculty[];
  selectedFacultyId: string;
  onFilterFaculty: (facultyId: string) => void;
  onAdd: () => void;
  onEdit: (degree: Degree) => void;
  onDelete: (degree: Degree) => void;
  onViewBatches: (degreeId: string) => void;
}

export default function DegreeTable({
  degrees,
  faculties,
  selectedFacultyId,
  onFilterFaculty,
  onAdd,
  onEdit,
  onDelete,
  onViewBatches,
}: DegreeTableProps) {
  const [searchTerm, setSearchTerm] = useState("");

  const filteredDegrees = useMemo(() => {
    return degrees.filter((d) => {
      const matchesFaculty =
        selectedFacultyId === "ALL" || d.facultyId === selectedFacultyId;
      const q = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !q ||
        d.name.toLowerCase().includes(q) ||
        (d.facultyName && d.facultyName.toLowerCase().includes(q)) ||
        (d.code && d.code.toLowerCase().includes(q));
      return matchesFaculty && matchesSearch;
    });
  }, [degrees, selectedFacultyId, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm">
        {/* Top Header & Search Area */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex-1 max-w-xl">
            <h3 className="text-base font-bold text-slate-800">
              Degree programs directory
            </h3>
            <p className="text-[10px] font-bold text-slate-400 tracking-wider uppercase mt-2">
              SEARCH DEGREE PROGRAMMES
            </p>
            <div className="mt-1.5 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by degree title or faculty"
                className="flex-1 px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00838f] focus:bg-white transition-all"
              />
              <select
                value={selectedFacultyId}
                onChange={(e) => onFilterFaculty(e.target.value)}
                className="px-3 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-[#00838f]"
              >
                <option value="ALL">All Faculties</option>
                {faculties.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            onClick={onAdd}
            className="self-start sm:self-center px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-[#007b8a] hover:bg-[#006975] shadow-sm transition-all"
          >
            + Add Degree
          </button>
        </div>

        {/* Table matching Figma styling */}
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-[#e0f4f4] text-[#006d77] uppercase text-[10px] font-bold tracking-wider">
              <tr>
                <th className="py-3 px-5">DEGREE PROGRAMME</th>
                <th className="py-3 px-5">FACULTY</th>
                <th className="py-3 px-5">BATCHES</th>
                <th className="py-3 px-5">CREATED</th>
                <th className="py-3 px-5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDegrees.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    No degree programmes found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredDegrees.map((deg) => (
                  <tr
                    key={deg.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3.5 px-5 font-medium text-slate-900">
                      {deg.name}
                    </td>
                    <td className="py-3.5 px-5 text-slate-600">
                      {deg.facultyName || "Unassigned"}
                    </td>
                    <td className="py-3.5 px-5">
                      <button
                        onClick={() => onViewBatches(deg.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#e0f7f6] text-[#006d77] hover:bg-[#b8e8e6] transition-colors"
                      >
                        {deg.batchCount ?? 0} Cohorts &rarr;
                      </button>
                    </td>
                    <td className="py-3.5 px-5 text-slate-500">
                      {deg.createdAt || "16 Jan 2026"}
                    </td>
                    <td className="py-3.5 px-5 text-right space-x-2">
                      <button
                        onClick={() => onEdit(deg)}
                        className="text-[#007b8a] hover:underline font-medium"
                      >
                        Edit
                      </button>
                      <span className="text-slate-300">&middot;</span>
                      <button
                        onClick={() => onDelete(deg)}
                        className="text-[#007b8a] hover:underline font-medium"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
