"use client";

import React, { useState, useEffect } from "react";
import { Batch, Degree, BatchRequestDto } from "@/types/academic";
import { XMarkIcon } from "@/components/common/Icons";

interface BatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (dto: BatchRequestDto) => Promise<void>;
  degrees: Degree[];
  editingBatch?: Batch | null;
  defaultDegreeId?: string;
}

export default function BatchModal({
  isOpen,
  onClose,
  onSubmit,
  degrees,
  editingBatch,
  defaultDegreeId,
}: BatchModalProps) {
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [degreeId, setDegreeId] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (editingBatch) {
      setName(editingBatch.name);
      setYear(editingBatch.year);
      setBatchNumber(editingBatch.batchNumber ?? "");
      setDegreeId(editingBatch.degreeId);
    } else {
      setName("");
      setYear(new Date().getFullYear().toString());
      setBatchNumber("");
      setDegreeId(defaultDegreeId || (degrees.length > 0 ? degrees[0].id : ""));
    }
    setError("");
    setIsSubmitting(false);
  }, [editingBatch, defaultDegreeId, degrees, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Batch name is required.");
      return;
    }
    if (trimmedName.length > 100) {
      setError("Batch name must not exceed 100 characters.");
      return;
    }

    const trimmedYear = year.trim();
    if (!trimmedYear) {
      setError("Intake year is required.");
      return;
    }
    if (!/^\d{4}$/.test(trimmedYear)) {
      setError("Year must be a 4-digit number (e.g. 2024).");
      return;
    }

    const trimmedBatchNumber = batchNumber.trim().toUpperCase();
    if (trimmedBatchNumber && !/^B\d{1,6}$/.test(trimmedBatchNumber)) {
      setError("Batch number must look like B24.");
      return;
    }

    if (!degreeId) {
      setError("Please select a parent degree program.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError("");
      await onSubmit({
        name: trimmedName,
        year: trimmedYear,
        batchNumber: trimmedBatchNumber || null,
        degreeId,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save batch");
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
              {editingBatch ? "Edit Student Batch" : "Add New Student Batch"}
            </h3>
            <p className="text-[11px] text-slate-500">
              Spring Boot REST API: <code className="font-mono text-[#006d77]">POST /api/v1/batches</code>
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
              Parent Degree Program <span className="text-red-500">*</span>
            </label>
            {degrees.length === 0 ? (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs">
                No degrees available. Please create a Degree first before adding a Batch.
              </div>
            ) : (
              <select
                value={degreeId}
                disabled={isSubmitting}
                onChange={(e) => {
                  setDegreeId(e.target.value);
                  if (error) setError("");
                }}
                className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#00838f] disabled:opacity-60"
              >
                <option value="" disabled>Select Degree</option>
                {degrees.map((deg) => (
                  <option key={deg.id} value={deg.id}>
                    {deg.name} {deg.facultyName ? `(${deg.facultyName})` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Batch Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                disabled={isSubmitting}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError("");
                }}
                placeholder="e.g. SE 2024 Intake - Fall"
                className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#00838f] disabled:opacity-60"
                autoFocus
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Max 100 chars. Unique per degree.
              </p>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Year <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={year}
                maxLength={4}
                disabled={isSubmitting}
                onChange={(e) => {
                  setYear(e.target.value);
                  if (error) setError("");
                }}
                placeholder="2024"
                className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 font-mono focus:outline-none focus:border-[#00838f] disabled:opacity-60"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                4-digit regex
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="batch-number"
              className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
            >
              Batch Number (cohort)
            </label>
            <input
              id="batch-number"
              type="text"
              value={batchNumber}
              maxLength={7}
              disabled={isSubmitting}
              onChange={(e) => {
                setBatchNumber(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. B24"
              className="w-full px-4 py-2.5 rounded-lg bg-[#f4f7f9] border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 font-mono focus:outline-none focus:border-[#00838f] disabled:opacity-60"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Use the same number (e.g. B24) for every degree in one cohort. Optional.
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
              disabled={isSubmitting || degrees.length === 0}
              className="px-5 py-2 rounded-full font-semibold text-white bg-[#007b8a] hover:bg-[#006975] shadow-sm disabled:opacity-60 flex items-center gap-1.5"
            >
              {isSubmitting && (
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )}
              <span>{editingBatch ? "Save Changes" : "Create Batch"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}