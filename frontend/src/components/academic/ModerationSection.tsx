"use client";

import React, { useState, useMemo } from "react";
import { ModerationNotice } from "@/types/academic";

interface ModerationSectionProps {
  notices: ModerationNotice[];
  onDeleteNotice: (id: string, title: string) => void;
}

export default function ModerationSection({
  notices,
  onDeleteNotice,
}: ModerationSectionProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedScope, setSelectedScope] = useState<string>("ALL");

  const filteredNotices = useMemo(() => {
    return notices.filter((n) => {
      const matchesScope =
        selectedScope === "ALL" || n.scope === selectedScope;
      const q = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.author.toLowerCase().includes(q) ||
        n.scope.toLowerCase().includes(q);
      return matchesScope && matchesSearch;
    });
  }, [notices, selectedScope, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Moderation queue (D-A4) */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm">
        <h3 className="text-base font-bold text-slate-800">
          Moderation queue
        </h3>
        <p className="text-[10px] font-bold text-slate-400 tracking-wider uppercase mt-2">
          NOTICE SEARCH
        </p>

        {/* Search & Filter Bar */}
        <div className="mt-1.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-2xl">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter title, author or scope"
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00838f]"
          />
          <select
            value={selectedScope}
            onChange={(e) => setSelectedScope(e.target.value)}
            className="px-4 py-2.5 rounded-lg bg-[#6b7c93] text-white text-xs font-medium focus:outline-none cursor-pointer"
          >
            <option value="ALL">Scope &darr;</option>
            <option value="Faculty">Faculty</option>
            <option value="Degree">Degree</option>
            <option value="Batch">Batch</option>
            <option value="General">General</option>
          </select>

          <button
            type="button"
            className="px-4 py-2.5 rounded-lg bg-[#6b7c93] text-white text-xs font-medium"
          >
            Posted date &darr;
          </button>
        </div>

        {/* Table (D-A4) */}
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-[#e0f4f4] text-[#006d77] uppercase text-[10px] font-bold tracking-wider">
              <tr>
                <th className="py-3 px-5">NOTICE TITLE</th>
                <th className="py-3 px-5">AUTHOR</th>
                <th className="py-3 px-5">SCOPE</th>
                <th className="py-3 px-5">POSTED</th>
                <th className="py-3 px-5 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredNotices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    No notices matching criteria.
                  </td>
                </tr>
              ) : (
                filteredNotices.map((notice) => (
                  <tr key={notice.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5 font-medium text-slate-900">
                      {notice.title}
                    </td>
                    <td className="py-3.5 px-5 text-slate-600">
                      {notice.author}
                    </td>
                    <td className="py-3.5 px-5 text-slate-600">
                      {notice.scope}
                    </td>
                    <td className="py-3.5 px-5 text-slate-500">
                      {notice.postedTime}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        onClick={() => onDeleteNotice(notice.id, notice.title)}
                        className="text-[#007b8a] hover:underline font-medium"
                      >
                        Delete Notice
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Soft-delete and audit safeguards (D-A4) */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-3">
        <h4 className="text-sm font-semibold text-slate-800">
          Soft-delete and audit safeguards
        </h4>
        <p className="text-xs text-slate-400">
          All deletions require confirmation and retain an audit trail.
        </p>
        <span className="inline-block px-3 py-1.5 rounded-full bg-[#e0f7f6] text-[#006d77] text-xs font-medium">
          Restricted operation
        </span>
      </div>
    </div>
  );
}
