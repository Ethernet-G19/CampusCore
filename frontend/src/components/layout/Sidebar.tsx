"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AcademicTab } from "@/types/academic";
import { XMarkIcon } from "@/components/common/Icons";

interface SidebarProps {
  currentTab: AcademicTab;
  onSelectTab: (tab: AcademicTab) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export default function Sidebar({
  currentTab,
  onSelectTab,
  isOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();

  const navItems: { id: AcademicTab; label: string }[] = [
    {
      id: "overview",
      label: "System Overview",
    },
    {
      id: "faculties",
      label: "Faculty Management",
    },
    {
      id: "dispatcher",
      label: "Link Dispatcher",
    },
    {
      id: "moderation",
      label: "Global Moderation",
    },
    {
      id: "settings",
      label: "Settings",
    },
  ];

  // Map sub-tabs (degrees/batches) under Faculty Management if selected
  const isFacultiesActive =
    currentTab === "faculties" ||
    currentTab === "degrees" ||
    currentTab === "batches";

  const isAdminDashboard = pathname === "/admin/academic";
  const isNoticesActive = pathname?.startsWith("/dashboard/notices");
  const isCalendarActive = pathname?.startsWith("/dashboard/calendar");
  const isSlotMatcherActive = pathname?.startsWith("/dashboard/slot-matcher");
  const isOnboardingActive = pathname?.startsWith("/dashboard/onboarding");

  const routeLinkClass = (active: boolean | undefined) =>
    `block rounded-xl px-3 py-2.5 text-xs sm:text-[13px] font-medium transition-all ${
      active
        ? "bg-[#e0f4f4] text-[#005f6a] font-semibold"
        : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
    }`;

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden transition-opacity"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpenMobile ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand Header */}
        <div className="pt-7 pb-5 px-6 border-b border-slate-100 flex items-center justify-between">
          <div>
            <div className="flex items-center">
              <span className="text-xl font-bold tracking-tight text-slate-900">
                Campus
              </span>
              <span className="text-xl font-bold tracking-tight text-[#00838f] ml-0.5">
                Core
              </span>
            </div>
            <p className="text-[10px] font-bold text-slate-400 tracking-widest uppercase mt-3">
              SYSTEM ADMINISTRATION
            </p>
          </div>

          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close navigation"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation List */}
        <nav className="flex-1 px-4 py-4 space-y-1">
          {navItems.map((item) => {
            const isActive =
              isAdminDashboard &&
              (item.id === "faculties"
                ? isFacultiesActive
                : currentTab === item.id);

            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs sm:text-[13px] font-medium transition-all ${
                  isActive
                    ? "bg-[#e0f4f4] text-[#005f6a] font-semibold"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`text-base leading-none ${
                    isActive ? "text-[#00838f]" : "text-slate-400"
                  }`}
                >
                  &bull;
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}

          <Link
            href="/dashboard/notices"
            onClick={onCloseMobile}
            className={routeLinkClass(isNoticesActive)}
          >
            Noticeboard
          </Link>
          <Link
            href="/dashboard/onboarding"
            onClick={onCloseMobile}
            className={routeLinkClass(isOnboardingActive)}
          >
            Onboarding &amp; Reps
          </Link>
          <Link
            href="/dashboard/calendar"
            onClick={onCloseMobile}
            className={routeLinkClass(isCalendarActive)}
          >
            Academic Calendar
          </Link>
          <Link
            href="/dashboard/slot-matcher"
            onClick={onCloseMobile}
            className={routeLinkClass(isSlotMatcherActive)}
          >
            Slot Matcher
          </Link>
        </nav>

        {/* Bottom system indicator */}
        <div className="p-4 mx-4 mb-4 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-500">
          <div className="flex items-center gap-2 font-medium text-slate-700 mb-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            <span>CampusCore v1.0</span>
          </div>
          <p className="text-[10px] text-slate-400">
            System Administrator Session
          </p>
        </div>
      </aside>
    </>
  );
}
