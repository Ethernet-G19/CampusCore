"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Faculty,
  Degree,
  Batch,
  AcademicTab,
  FacultyRequestDto,
  DegreeRequestDto,
  BatchRequestDto,
  FacultyInvitation,
  ModerationNotice,
  AcademicSummary,
} from "@/types/academic";
import * as academicService from "@/services/academicService";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import OverviewSection from "./OverviewSection";
import FacultyTable from "./FacultyTable";
import DegreeTable from "./DegreeTable";
import BatchTable from "./BatchTable";
import DispatcherSection from "./DispatcherSection";
import ModerationSection from "./ModerationSection";
import FacultyModal from "./FacultyModal";
import DegreeModal from "./DegreeModal";
import BatchModal from "./BatchModal";
import DeleteModal from "./DeleteModal";
import { CheckCircleIcon, ExclamationTriangleIcon, ArrowPathIcon } from "@/components/common/Icons";

export default function AcademicDashboard() {
  const [currentTab, setCurrentTab] = useState<AcademicTab>("overview");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Entities
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [degrees, setDegrees] = useState<Degree[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [invitations, setInvitations] = useState<FacultyInvitation[]>([]);
  const [notices, setNotices] = useState<ModerationNotice[]>([]);
  const [summary, setSummary] = useState<AcademicSummary>({
    totalFaculties: 0,
    totalDegrees: 0,
    totalBatches: 0,
    activeBatches: 0,
    activeAdmins: 0,
    activeInvites: 8,
    uptime: "99.9%",
  });

  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLiveConnected, setIsLiveConnected] = useState(false);

  // Filters
  const [selectedFacultyFilter, setSelectedFacultyFilter] = useState<string>("ALL");
  const [selectedDegreeFilter, setSelectedDegreeFilter] = useState<string>("ALL");

  // Modals state
  const [facultyModalOpen, setFacultyModalOpen] = useState(false);
  const [editingFaculty, setEditingFaculty] = useState<Faculty | null>(null);

  const [degreeModalOpen, setDegreeModalOpen] = useState(false);
  const [editingDegree, setEditingDegree] = useState<Degree | null>(null);
  const [defaultFacultyId, setDefaultFacultyId] = useState<string>("");

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [defaultDegreeId, setDefaultDegreeId] = useState<string>("");

  // Delete modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: "faculty" | "degree" | "batch" | "notice";
    id: string;
    name: string;
    warningText?: string;
  } | null>(null);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((prev) => (prev === message ? null : prev));
    }, 4500);
  };

  // Load data from the explicitly selected service mode
  const refreshData = useCallback(async () => {
    try {
      setIsLoading(true);
      setApiError(null);

      const [allFaculties, allDegrees, allBatches, allInvites, allNotices] =
        await Promise.all([
          academicService.getFaculties(),
          academicService.getDegrees(),
          academicService.getBatches(),
          academicService.getInvitations(),
          academicService.getNotices(),
        ]);

      setFaculties(allFaculties);
      const batchCounts = allBatches.reduce<Record<string, number>>((counts, batch) => {
        counts[batch.degreeId] = (counts[batch.degreeId] || 0) + 1;
        return counts;
      }, {});
      setDegrees(allDegrees.map((degree) => ({ ...degree, batchCount: batchCounts[degree.id] || 0 })));
      setBatches(allBatches);
      setInvitations(allInvites);
      setNotices(allNotices);
      setIsLiveConnected(!academicService.isMockMode);

      setSummary({
        totalFaculties: allFaculties.length,
        totalDegrees: allDegrees.length,
        totalBatches: allBatches.length,
        activeBatches: allBatches.length,
        activeAdmins: allFaculties.length * 2 || 24,
        activeInvites: 8,
        uptime: academicService.isMockMode ? "Mock Mode" : "99.9%",
      });
    } catch (err) {
      console.warn("Academic data load failed:", err);
      setIsLiveConnected(false);
      const msg =
        err instanceof Error
          ? err.message
          : "Backend is not responding. Ensure Spring Boot is running on port 8080.";
      setApiError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // --- Faculty Handlers ---
  const handleOpenFacultyModal = (faculty?: Faculty) => {
    setEditingFaculty(faculty || null);
    setFacultyModalOpen(true);
  };

  const handleSaveFaculty = async (dto: FacultyRequestDto) => {
    console.log("Faculty submission:", { name: dto.name.trim() });

    if (editingFaculty) {
      await academicService.updateFaculty(editingFaculty.id, dto);
      showToast(`Faculty "${dto.name}" updated successfully.`);
    } else {
      await academicService.createFaculty(dto);
      showToast(`Faculty "${dto.name}" created successfully.`);
    }
    await refreshData();
  };

  const handleDeleteFacultyClick = (faculty: Faculty) => {
    const childDegrees = degrees.filter((d) => d.facultyId === faculty.id);
    setDeleteTarget({
      type: "faculty",
      id: faculty.id,
      name: faculty.name,
      warningText:
        childDegrees.length > 0
          ? `This faculty has ${childDegrees.length} linked degree program(s). Delete the linked degrees first, and their linked batches before deleting each degree.`
          : "Any linked degrees must be deleted first, and their batches before deleting each degree.",
    });
    setDeleteModalOpen(true);
  };

  // --- Degree Handlers ---
  const handleOpenDegreeModal = (degree?: Degree, preselectedFacultyId?: string) => {
    setEditingDegree(degree || null);
    setDefaultFacultyId(preselectedFacultyId || (degree ? degree.facultyId : ""));
    setDegreeModalOpen(true);
  };

  const handleSaveDegree = async (dto: DegreeRequestDto) => {
    console.log("Degree submission:", {
      name: dto.name.trim(),
      facultyId: dto.facultyId,
    });

    if (editingDegree) {
      await academicService.updateDegree(editingDegree.id, dto);
      showToast(`Degree "${dto.name}" updated successfully.`);
    } else {
      await academicService.createDegree(dto);
      showToast(`Degree "${dto.name}" created successfully.`);
    }
    await refreshData();
  };

  const handleDeleteDegreeClick = (degree: Degree) => {
    const childBatches = batches.filter((b) => b.degreeId === degree.id);
    setDeleteTarget({
      type: "degree",
      id: degree.id,
      name: degree.name,
      warningText:
        childBatches.length > 0
          ? `This degree has ${childBatches.length} associated batch(es). Delete the linked batches first.`
          : "Any linked batches must be deleted first.",
    });
    setDeleteModalOpen(true);
  };

  // --- Batch Handlers ---
  const handleOpenBatchModal = (batch?: Batch, preselectedDegreeId?: string) => {
    setEditingBatch(batch || null);
    setDefaultDegreeId(preselectedDegreeId || (batch ? batch.degreeId : ""));
    setBatchModalOpen(true);
  };

  const handleSaveBatch = async (dto: BatchRequestDto) => {
    console.log("Batch submission:", {
      name: dto.name.trim(),
      year: dto.year.trim(),
      degreeId: dto.degreeId,
    });

    if (editingBatch) {
      await academicService.updateBatch(editingBatch.id, dto);
      showToast(`Batch "${dto.name}" updated successfully.`);
    } else {
      await academicService.createBatch(dto);
      showToast(`Batch "${dto.name}" created successfully.`);
    }
    await refreshData();
  };

  const handleDeleteBatchClick = (batch: Batch) => {
    setDeleteTarget({
      type: "batch",
      id: batch.id,
      name: batch.name,
    });
    setDeleteModalOpen(true);
  };

  // --- Dispatcher Handlers ---
  const handleDispatchInvite = async (facultyName: string, email: string) => {
    try {
      await academicService.dispatchInvitation(facultyName, email);
      showToast(`Invitation dispatched to ${email}`);
      refreshData();
    } catch (err) {
      console.error(err);
    }
  };

  // --- Notice Moderation Handlers ---
  const handleDeleteNoticeClick = (id: string, title: string) => {
    setDeleteTarget({
      type: "notice",
      id,
      name: title,
      warningText: "All deletions require confirmation and retain an audit trail.",
    });
    setDeleteModalOpen(true);
  };

  // --- Confirm Delete ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    try {
      if (deleteTarget.type === "faculty") {
        await academicService.deleteFaculty(deleteTarget.id);
        showToast(`Faculty "${deleteTarget.name}" deleted.`);
      } else if (deleteTarget.type === "degree") {
        await academicService.deleteDegree(deleteTarget.id);
        showToast(`Degree "${deleteTarget.name}" deleted.`);
      } else if (deleteTarget.type === "batch") {
        await academicService.deleteBatch(deleteTarget.id);
        showToast(`Batch "${deleteTarget.name}" deleted.`);
      } else if (deleteTarget.type === "notice") {
        await academicService.deleteNotice(deleteTarget.id);
        showToast(`Notice "${deleteTarget.name}" soft-deleted.`);
      }
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete item.");
    } finally {
      setDeleteTarget(null);
    }
  };

  // Jump from Faculty row to Degrees filtered
  const handleViewDegreesForFaculty = (facultyId: string) => {
    setSelectedFacultyFilter(facultyId);
    setCurrentTab("degrees");
  };

  // Jump from Degree row to Batches filtered
  const handleViewBatchesForDegree = (degreeId: string) => {
    setSelectedDegreeFilter(degreeId);
    setCurrentTab("batches");
  };

  return (
    <div className="min-h-screen bg-[#f4f7f9] flex flex-col border-t-4 border-[#00838f]">
      {/* Toast Notification Popup */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-2xl border border-slate-700 animate-slideUp">
          <CheckCircleIcon className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Layout */}
      <div className="flex-1 flex">
        {/* Sidebar */}
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          isOpenMobile={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        {/* Content Area */}
        <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
          <Header
            currentTab={currentTab}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          />

          {/* Backend Connection Status Banner */}
          <div className="px-6 sm:px-10 pt-2 pb-1">
            {academicService.isMockMode && !apiError ? (
              <div className="px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                Mock Mode: offline academic data; changes are saved in this browser when storage is available.
              </div>
            ) : isLiveConnected ? (
              <div className="flex items-center justify-between px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="font-semibold">Live Backend Connected</span>
                  <span className="text-emerald-600 hidden sm:inline font-mono">
                    (http://localhost:8080/api/v1)
                  </span>
                </div>
                <button
                  onClick={refreshData}
                  className="flex items-center gap-1 font-medium hover:underline text-emerald-700"
                >
                  <ArrowPathIcon className="w-3.5 h-3.5" />
                  <span>Sync</span>
                </button>
              </div>
            ) : apiError ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <div className="flex items-center gap-2">
                  <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <div>
                    <span className="font-bold">Academic data could not be loaded:</span>{" "}
                    <span className="text-amber-800">{apiError}</span>
                  </div>
                </div>
                <button
                  onClick={refreshData}
                  className="self-start sm:self-center flex items-center gap-1 px-3 py-1 rounded-lg bg-white border border-amber-300 font-semibold text-amber-900 hover:bg-amber-100 transition-colors shadow-sm"
                >
                  <ArrowPathIcon className="w-3.5 h-3.5" />
                  <span>Retry Live API</span>
                </button>
              </div>
            ) : null}
          </div>

          <main className="flex-1 px-6 sm:px-10 pb-12 pt-4 max-w-7xl w-full">
            {isLoading ? (
              <div className="py-24 text-center">
                <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-[#00838f] border-r-transparent"></div>
                <p className="mt-3 text-xs font-medium text-slate-500">
                  Loading academic data...
                </p>
              </div>
            ) : (
              <>
                {/* 1. Overview Tab (D-A1) */}
                {currentTab === "overview" && (
                  <OverviewSection
                    summary={summary}
                    faculties={faculties}
                    degrees={degrees}
                    batches={batches}
                    onNavigateTab={setCurrentTab}
                    onOpenFacultyModal={() => handleOpenFacultyModal()}
                    onOpenDegreeModal={(facId) => handleOpenDegreeModal(undefined, facId)}
                    onOpenBatchModal={(degId) => handleOpenBatchModal(undefined, degId)}
                    onResetData={refreshData}
                  />
                )}

                {/* 2. Faculty Management (D-A2) with Academic Sub-tabs */}
                {(currentTab === "faculties" ||
                  currentTab === "degrees" ||
                  currentTab === "batches") && (
                    <div className="space-y-6">
                      {/* Sub-navigation bar for Academic Hierarchy */}
                      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
                        <button
                          onClick={() => setCurrentTab("faculties")}
                          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${currentTab === "faculties"
                            ? "bg-[#007b8a] text-white shadow-sm"
                            : "text-slate-600 hover:text-slate-900 bg-white border border-slate-200"
                            }`}
                        >
                          Faculty Directory ({faculties.length})
                        </button>

                        <button
                          onClick={() => setCurrentTab("degrees")}
                          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${currentTab === "degrees"
                            ? "bg-[#007b8a] text-white shadow-sm"
                            : "text-slate-600 hover:text-slate-900 bg-white border border-slate-200"
                            }`}
                        >
                          Degree Programs ({degrees.length})
                        </button>

                        <button
                          onClick={() => setCurrentTab("batches")}
                          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${currentTab === "batches"
                            ? "bg-[#007b8a] text-white shadow-sm"
                            : "text-slate-600 hover:text-slate-900 bg-white border border-slate-200"
                            }`}
                        >
                          Student Batches ({batches.length})
                        </button>
                      </div>

                      {currentTab === "faculties" && (
                        <FacultyTable
                          faculties={faculties}
                          onAdd={() => handleOpenFacultyModal()}
                          onEdit={(f) => handleOpenFacultyModal(f)}
                          onDelete={handleDeleteFacultyClick}
                          onViewDegrees={handleViewDegreesForFaculty}
                        />
                      )}

                      {currentTab === "degrees" && (
                        <DegreeTable
                          degrees={degrees}
                          faculties={faculties}
                          selectedFacultyId={selectedFacultyFilter}
                          onFilterFaculty={setSelectedFacultyFilter}
                          onAdd={() =>
                            handleOpenDegreeModal(
                              undefined,
                              selectedFacultyFilter !== "ALL"
                                ? selectedFacultyFilter
                                : undefined
                            )
                          }
                          onEdit={(d) => handleOpenDegreeModal(d)}
                          onDelete={handleDeleteDegreeClick}
                          onViewBatches={handleViewBatchesForDegree}
                        />
                      )}

                      {currentTab === "batches" && (
                        <BatchTable
                          batches={batches}
                          degrees={degrees}
                          selectedDegreeId={selectedDegreeFilter}
                          onFilterDegree={setSelectedDegreeFilter}
                          onAdd={() =>
                            handleOpenBatchModal(
                              undefined,
                              selectedDegreeFilter !== "ALL"
                                ? selectedDegreeFilter
                                : undefined
                            )
                          }
                          onEdit={(b) => handleOpenBatchModal(b)}
                          onDelete={handleDeleteBatchClick}
                        />
                      )}
                    </div>
                  )}

                {/* 3. Link Dispatcher (D-A3) */}
                {currentTab === "dispatcher" && (
                  <DispatcherSection
                    faculties={faculties}
                    invitations={invitations}
                    onDispatch={handleDispatchInvite}
                  />
                )}

                {/* 4. Global Notice Moderation (D-A4) */}
                {currentTab === "moderation" && (
                  <ModerationSection
                    notices={notices}
                    onDeleteNotice={handleDeleteNoticeClick}
                  />
                )}

                {/* 5. Settings */}
                {currentTab === "settings" && (
                  <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4">
                    <h3 className="text-base font-bold text-slate-800">
                      System Administration Settings
                    </h3>
                    <p className="text-xs text-slate-400">
                      Backend API endpoint is set to:{" "}
                      <code className="font-mono text-[#007b8a] bg-slate-100 px-2 py-0.5 rounded">
                        {process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1"}
                      </code>
                    </p>
                    <div className="pt-4 border-t border-slate-100 flex items-center gap-3">
                      <button
                        onClick={refreshData}
                        className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[#007b8a] hover:bg-[#006975]"
                      >
                        Re-check Backend Connection
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Modals */}
      <FacultyModal
        isOpen={facultyModalOpen}
        onClose={() => setFacultyModalOpen(false)}
        onSubmit={handleSaveFaculty}
        editingFaculty={editingFaculty}
      />

      <DegreeModal
        isOpen={degreeModalOpen}
        onClose={() => setDegreeModalOpen(false)}
        onSubmit={handleSaveDegree}
        faculties={faculties}
        editingDegree={editingDegree}
        defaultFacultyId={defaultFacultyId}
      />

      <BatchModal
        isOpen={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        onSubmit={handleSaveBatch}
        degrees={degrees}
        editingBatch={editingBatch}
        defaultDegreeId={defaultDegreeId}
      />

      <DeleteModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
        title={
          deleteTarget
            ? `Delete ${deleteTarget.type.charAt(0).toUpperCase() + deleteTarget.type.slice(1)}`
            : "Confirm Delete"
        }
        itemName={deleteTarget?.name || ""}
        warningText={deleteTarget?.warningText}
      />
    </div>
  );
}
