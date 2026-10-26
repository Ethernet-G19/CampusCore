"use client";

import React, { useState } from "react";
import { Faculty, Degree, Batch, AcademicTab, AcademicSummary } from "@/types/academic";
import SummaryCards from "./SummaryCards";
import {
  ChevronRightIcon,
  ChevronDownIcon,
  BuildingLibraryIcon,
  AcademicCapIcon,
  UserGroupIcon,
  ArrowPathIcon,
} from "@/components/common/Icons";

interface OverviewSectionProps {
  summary: AcademicSummary;
  faculties: Faculty[];
  degrees: Degree[];
  batches: Batch[];
  onNavigateTab: (tab: AcademicTab) => void;
  onOpenFacultyModal: () => void;
  onOpenDegreeModal: (facultyId?: string) => void;
  onOpenBatchModal: (degreeId?: string) => void;
  onResetData: () => void;
}

export default function OverviewSection({
  summary,
  faculties,
  degrees,
  batches,
  onNavigateTab,
  onOpenFacultyModal,
  onOpenDegreeModal,
  onOpenBatchModal,
  onResetData,
}: OverviewSectionProps) {
  const [showHierarchy, setShowHierarchy] = useState(false);
  const [expandedFaculties, setExpandedFaculties] = useState<Record<string, boolean>>({
    [faculties[0]?.id || ""]: true,
  });

  const toggleFaculty = (id: string) => {
    setExpandedFaculties((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Activity bars data for Mon-Sun matching D-A1
  const activityData = [
    { day: "Mon", height: "35%", isPeak: false },
    { day: "Tue", height: "52%", isPeak: false },
    { day: "Wed", height: "68%", isPeak: false },
    { day: "Thu", height: "58%", isPeak: false },
    { day: "Fri", height: "76%", isPeak: false },
    { day: "Sat", height: "96%", isPeak: true }, // Peak day in dark teal
    { day: "Sun", height: "70%", isPeak: false },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Top Stat Cards (D-A1) */}
      <SummaryCards
        summary={summary}
        onNavigateFaculties={() => onNavigateTab("faculties")}
        onNavigateDispatcher={() => onNavigateTab("dispatcher")}
      />

      {/* 2. Platform activity & adoption (D-A1) */}
      <div>
        <h3 className="text-sm sm:text-base font-bold text-slate-900 mb-3">
          Platform activity &amp; adoption
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: University activity bar chart (7 cols on lg) */}
          <div className="lg:col-span-8 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between">
            <div>
              <h4 className="text-sm font-semibold text-slate-800">
                University activity
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Faculty onboarding and notice publishing &middot; Last 7 days
              </p>
            </div>

            {/* Vertical Bar Chart matching D-A1 */}
            <div className="pt-10 pb-2">
              <div className="h-44 flex items-end justify-between gap-3 sm:gap-6 px-4">
                {activityData.map((item) => (
                  <div
                    key={item.day}
                    className="flex-1 flex flex-col items-center gap-2 h-full justify-end group"
                  >
                    <div
                      style={{ height: item.height }}
                      className={`w-full max-w-[48px] rounded-t-xl transition-all duration-300 group-hover:opacity-90 ${
                        item.isPeak
                          ? "bg-[#007b8a] shadow-sm shadow-[#007b8a]/20"
                          : "bg-[#b8e8e6]"
                      }`}
                      title={`${item.day}: ${item.height}`}
                    />
                    <span className="text-[11px] font-medium text-slate-400 group-hover:text-slate-600">
                      {item.day}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: System Health & Quick Actions (4 cols on lg) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* System Health Card (D-A1) */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex-1">
              <h4 className="text-sm font-semibold text-slate-800">
                System health
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                API availability &middot; DB connectivity &middot; Email service
              </p>

              <div className="mt-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#e0f7f6] text-[#006d77] text-xs font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00838f]" />
                  All services operational
                </span>
              </div>
            </div>

            {/* Quick Actions Card (D-A1) */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex-1">
              <h4 className="text-sm font-semibold text-slate-800">
                Quick actions
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Maintain the university hierarchy and invitations
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => onNavigateTab("faculties")}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[#007b8a] hover:bg-[#006975] shadow-sm transition-all"
                >
                  Manage faculties
                </button>
                <button
                  onClick={() => onNavigateTab("dispatcher")}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[#007b8a] hover:bg-[#006975] shadow-sm transition-all"
                >
                  Dispatch invite
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Academic Hierarchy Accordion (Preserving Academic Console functionality) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div
          onClick={() => setShowHierarchy(!showHierarchy)}
          className="p-5 flex items-center justify-between cursor-pointer hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="p-1.5 rounded-lg bg-[#e0f4f4] text-[#00838f]">
              {showHierarchy ? (
                <ChevronDownIcon className="w-4 h-4" />
              ) : (
                <ChevronRightIcon className="w-4 h-4" />
              )}
            </div>
            <div>
              <h4 className="text-sm font-semibold text-slate-800">
                Academic Hierarchy Explorer
              </h4>
              <p className="text-xs text-slate-400">
                Drill-down: Faculty &rarr; Degree &rarr; Batch ({faculties.length} Faculties, {degrees.length} Degrees, {batches.length} Batches)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenFacultyModal();
              }}
              className="text-xs text-[#007b8a] hover:underline font-medium px-2 py-1"
            >
              + Add Faculty
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onResetData();
              }}
              className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200"
            >
              <ArrowPathIcon className="w-3.5 h-3.5" />
              <span>Reset Data</span>
            </button>
          </div>
        </div>

        {showHierarchy && (
          <div className="p-5 pt-0 space-y-3 border-t border-slate-100">
            {faculties.map((faculty) => {
              const isExpanded = !!expandedFaculties[faculty.id];
              const facDegrees = degrees.filter((d) => d.facultyId === faculty.id);

              return (
                <div
                  key={faculty.id}
                  className="border border-slate-200/80 rounded-xl overflow-hidden mt-3"
                >
                  <div
                    onClick={() => toggleFaculty(faculty.id)}
                    className="flex items-center justify-between p-3.5 bg-slate-50/60 hover:bg-slate-100/60 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <BuildingLibraryIcon className="w-4 h-4 text-[#00838f]" />
                      <span className="font-semibold text-slate-800 text-xs sm:text-sm">
                        {faculty.name} ({faculty.code || "FAC"})
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                        {facDegrees.length} Degrees
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDegreeModal(faculty.id);
                        }}
                        className="text-[11px] text-[#007b8a] hover:underline font-medium"
                      >
                        + Degree
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="p-4 bg-white space-y-2 border-t border-slate-100 text-xs">
                      {facDegrees.length === 0 ? (
                        <p className="text-slate-400 italic">No degrees assigned yet.</p>
                      ) : (
                        facDegrees.map((degree) => {
                          const degBatches = batches.filter(
                            (b) => b.degreeId === degree.id
                          );
                          return (
                            <div
                              key={degree.id}
                              className="ml-4 pl-3 border-l-2 border-[#b8e8e6] py-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-slate-700 font-medium">
                                <div className="flex items-center gap-2">
                                  <AcademicCapIcon className="w-3.5 h-3.5 text-[#00838f]" />
                                  <span>{degree.name}</span>
                                </div>
                                <button
                                  onClick={() => onOpenBatchModal(degree.id)}
                                  className="text-[10px] text-[#007b8a] hover:underline font-medium"
                                >
                                  + Batch
                                </button>
                              </div>
                              <div className="mt-1 ml-5 flex flex-wrap gap-1.5">
                                {degBatches.map((b) => (
                                  <span
                                    key={b.id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]"
                                  >
                                    <UserGroupIcon className="w-3 h-3 text-[#00838f]" />
                                    <span>{b.name} ({b.year})</span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
