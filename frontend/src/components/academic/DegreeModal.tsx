"use client";

import React, { useState, useEffect } from "react";
import { Degree, Faculty, DegreeRequestDto } from "@/types/academic";
import { XMarkIcon } from "@/components/common/Icons";

interface DegreeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (dto: DegreeRequestDto) => Promise<void>;
  faculties: Faculty[];
  editingDegree?: Degree | null;
  defaultFacultyId?: string;
}

export default function DegreeModal({
  isOpen,
  onClose,
  onSubmit,
  faculties,
  editingDegree,
  defaultFacultyId,
}: DegreeModalProps) {
  const [name, setName] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (editingDegree) {
      setName(editingDegree.name);
      setFacultyId(editingDegree.facultyId);
    } else {
      setName("");
      setFacultyId(defaultFacultyId || (faculties.length > 0 ? faculties[0].id : ""));
    }
    setError("");
    setIsSubmitting(false);
  }, [editingDegree, defaultFacultyId, faculties, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Degree name is required.");
      return;
    }
    if (trimmed.length > 150) {
      setError("Degree name must not exceed 150 characters.");
      return;
    }
    if (!facultyId) {
      setError("Please select a parent faculty.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError("");
      await onSubmit({ name: trimmed, facultyId });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save degree");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-[#e0f4f4]">
          <div>
            <h3 className="text-sm font-bold text-[#006d77]">
              {editingDegree ? "Edit Degree Program" : "Add New Degree Program"}
            </h3>
            <p className="text-[11px] text-slate-500">
              Spring Boot REST API: <code className="font-mono text-[#006d77]">POST /api/v1/degrees</code>
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-50"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Parent Faculty <span className="text-red-500">*</span>
            </label>
            {faculties.length === 0 ? (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs">
                No faculties available. Please create a Faculty first before adding a Degree.
              </div>
            ) : (
              <select
                value={facultyId}
                disabled={isSubmitting}
                onChange={(e) => {
                  setFacultyId(e.target.value);
                  if (error) setError("");
                }}
                className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#00838f] disabled:opacity-60"
              >
                <option value="" disabled>Select Faculty</option>
                {faculties.map((fac) => (
                  <option key={fac.id} value={fac.id}>
                    {fac.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Degree Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              disabled={isSubmitting}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. B.Sc. (Hons) in Software Engineering"
              className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00838f] disabled:opacity-60"
              autoFocus
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Maximum 150 characters. Must be unique per faculty.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-medium disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || faculties.length === 0}
              className="px-5 py-2 rounded-full font-semibold text-white bg-[#007b8a] hover:bg-[#006975] shadow-sm disabled:opacity-60 flex items-center gap-1.5"
            >
              {isSubmitting && (
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )}
              <span>{editingDegree ? "Save Changes" : "Create Degree"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
