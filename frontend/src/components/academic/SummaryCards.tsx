"use client";

import React from "react";
import { AcademicSummary } from "@/types/academic";

interface SummaryCardsProps {
  summary: AcademicSummary;
  onNavigateFaculties?: () => void;
  onNavigateDispatcher?: () => void;
}

export default function SummaryCards({
  summary,
  onNavigateFaculties,
  onNavigateDispatcher,
}: SummaryCardsProps) {
  const cards = [
    {
      title: "Total Faculties",
      subtitle: "Current platform snapshot",
      value: summary.totalFaculties.toString(),
      onClick: onNavigateFaculties,
    },
    {
      title: "Active Faculty Admins",
      subtitle: "Current platform snapshot",
      value: (summary.activeAdmins || 24).toString(),
      onClick: onNavigateFaculties,
    },
    {
      title: "Active Invites",
      subtitle: "Current platform snapshot",
      value: (summary.activeInvites || 8).toString(),
      onClick: onNavigateDispatcher,
    },
    {
      title: "System Uptime",
      subtitle: "Current platform snapshot",
      value: summary.uptime || "99.9%",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => (
        <div
          key={card.title}
          onClick={card.onClick}
          className={`bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm transition-all ${
            card.onClick ? "cursor-pointer hover:border-[#00838f]/40 hover:shadow-md" : ""
          }`}
        >
          <h4 className="text-xs font-semibold text-slate-700">{card.title}</h4>
          <p className="text-[11px] text-slate-400 mt-0.5">{card.subtitle}</p>
          <div className="text-2xl sm:text-3xl font-bold text-[#00838f] mt-3 tracking-tight font-sans">
            {card.value}
          </div>
        </div>
      ))}
    </div>
  );
}
