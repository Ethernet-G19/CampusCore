// --- Backend DTOs (Exact Spring Boot API Schemas) ---

export interface FacultyRequestDto {
  name: string;
}

export interface FacultyResponseDto {
  id: string;
  name: string;
}

export interface DegreeRequestDto {
  name: string;
  facultyId: string;
}

export interface DegreeResponseDto {
  id: string;
  name: string;
  facultyId: string;
  facultyName: string;
}

export interface BatchRequestDto {
  name: string;
  year: string;
  /** Omit to keep the stored number on update; send null to clear it. */
  batchNumber?: string | null;
  degreeId: string;
}

export interface BatchResponseDto {
  id: string;
  name: string;
  year: string;
  batchNumber?: string | null;
  degreeId: string;
  degreeName: string;
}

export interface ApiErrorResponse {
  status: number;
  error: string;
  message: string;
  timestamp?: string;
  details?: string[];
}

// --- Frontend Display Entities (Enriched with UI computed fields) ---

export interface Faculty extends FacultyResponseDto {
  code?: string;
  adminName?: string;
  degreeCount?: number;
  batchCount?: number;
  createdAt?: string;
}

export interface Degree extends DegreeResponseDto {
  code?: string;
  durationYears?: number;
  batchCount?: number;
  createdAt?: string;
}

export interface Batch extends BatchResponseDto {
  facultyName?: string;
  studentCount?: number;
  status?: "Active" | "Graduated" | "Upcoming";
  createdAt?: string;
}

export type AcademicTab =
  | "overview"
  | "faculties"
  | "degrees"
  | "batches"
  | "dispatcher"
  | "moderation"
  | "settings";

export interface AcademicSummary {
  totalFaculties: number;
  totalDegrees: number;
  totalBatches: number;
  activeBatches: number;
  activeAdmins?: number;
  activeInvites?: number;
  uptime?: string;
}

export interface FacultyInvitation {
  id: string;
  facultyName: string;
  inviteeEmail: string;
  sentDate: string;
  status: "Pending" | "Activated";
}

export interface ModerationNotice {
  id: string;
  title: string;
  author: string;
  scope: "Faculty" | "Degree" | "General" | "Batch";
  postedTime: string;
}