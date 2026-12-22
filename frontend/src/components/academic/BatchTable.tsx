"use client";

import React, { useState, useMemo } from "react";
import { Batch, Degree } from "@/types/academic";

interface BatchTableProps {
  batches: Batch[];
  degrees: Degree[];
  selectedDegreeId: string;
  onFilterDegree: (degreeId: string) => void;
  onAdd: () => void;
  onEdit: (batch: Batch) => void;
  onDelete: (batch: Batch) => void;
}

export default function BatchTable({
  batches,
  degrees,
  selectedDegreeId,
  onFilterDegree,
  onAdd,
  onEdit,
  onDelete,
}: BatchTableProps) {
  const [searchTerm, setSearchTerm] = useState("");

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      const matchesDegree =
        selectedDegreeId === "ALL" || b.degreeId === selectedDegreeId;
      const q = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.year.toLowerCase().includes(q) ||
        (b.batchNumber && b.batchNumber.toLowerCase().includes(q)) ||
        (b.degreeName && b.degreeName.toLowerCase().includes(q));
      return matchesDegree && matchesSearch;
    });
  }, [batches, selectedDegreeId, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm">
        {/* Top Header & Search Area */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex-1 max-w-xl">
            <h3 className="text-base font-bold text-slate-800">
              Student batches directory
            </h3>
            <p className="text-[10px] font-bold text-slate-400 tracking-wider uppercase mt-2">
              SEARCH STUDENT COHORTS
            </p>
            <div className="mt-1.5 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by cohort name, number or year"
                className="flex-1 px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00838f] focus:bg-white transition-all"
              />
              <select
                value={selectedDegreeId}
                onChange={(e) => onFilterDegree(e.target.value)}
                className="px-3 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-[#00838f]"
              >
                <option value="ALL">All Degree Programmes</option>
                {degrees.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            onClick={onAdd}
            className="self-start sm:self-center px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-[#007b8a] hover:bg-[#006975] shadow-sm transition-all"
          >
            + Add Batch
          </button>
        </div>

        {/* Table matching Figma */}
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-[#e0f4f4] text-[#006d77] uppercase text-[10px] font-bold tracking-wider">
              <tr>
                <th className="py-3 px-5">BATCH / COHORT</th>
                <th className="py-3 px-5">BATCH NO.</th>
                <th className="py-3 px-5">INTAKE YEAR</th>
                <th className="py-3 px-5">DEGREE PROGRAMME</th>
                <th className="py-3 px-5">STATUS</th>
                <th className="py-3 px-5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBatches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No student batches found.
                  </td>
                </tr>
              ) : (
                filteredBatches.map((batch) => (
                  <tr
                    key={batch.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3.5 px-5 font-medium text-slate-900">
                      {batch.name}
                    </td>
                    <td className="py-3.5 px-5">
                      {batch.batchNumber ? (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#e0f7f6] text-[#006d77]">
                          {batch.batchNumber}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">Not set</span>
                      )}
                    </td>
                    <td className="py-3.5 px-5">
                      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#e0f7f6] text-[#006d77]">
                        {batch.year}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-slate-600">
                      {batch.degreeName || "Unassigned"}
                    </td>
                    <td className="py-3.5 px-5">
                      <span className="text-[11px] font-medium text-slate-500">
                        {batch.status || "Active"}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right space-x-2">
                      <button
                        onClick={() => onEdit(batch)}
                        className="text-[#007b8a] hover:underline font-medium"
                      >
                        Edit
                      </button>
                      <span className="text-slate-300">&middot;</span>
                      <button
                        onClick={() => onDelete(batch)}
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