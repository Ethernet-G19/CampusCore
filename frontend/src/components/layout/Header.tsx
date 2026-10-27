"use client";

import React from "react";
import LogoutButton from "./LogoutButton";
import { AcademicTab } from "@/types/academic";
import { Bars3Icon } from "@/components/common/Icons";

interface HeaderProps {
  currentTab: AcademicTab;
  onOpenMobileMenu: () => void;
}

const titles: Record<AcademicTab, string> = {
  overview: "System Overview Dashboard",
  faculties: "Faculty Management Console",
  degrees: "Degree Programs Console",
  batches: "Student Batches Console",
  dispatcher: "Faculty Admin Dispatcher",
  moderation: "Global Notice Moderation",
  settings: "System Administration Settings",
};

export default function Header({ currentTab, onOpenMobileMenu }: HeaderProps) {
  const title = titles[currentTab] || "System Administration";

  return (
    <header className="px-6 sm:px-10 pt-7 pb-4 bg-transparent flex items-center justify-between gap-4">
      {/* Left: Title & Breadcrumbs */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          aria-label="Open navigation menu"
        >
          <Bars3Icon className="w-5 h-5" />
        </button>

        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="text-xs text-slate-400 mt-0.5 font-normal">
            CampusCore &nbsp;/&nbsp; System Admin
          </p>
        </div>
      </div>

      <LogoutButton />
      {/* Right: Administrator Pill (matching Figma) */}
      <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm">
        <div className="w-6 h-6 rounded-full bg-[#dff2f5] text-[#007b8a] font-bold text-[11px] flex items-center justify-center">
          SA
        </div>
        <span className="text-xs font-medium text-slate-700 hidden sm:inline">
          System Administrator
        </span>
      </div>
    </header>
  );
}
