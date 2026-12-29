import {
  Faculty,
  Degree,
  Batch,
  FacultyRequestDto,
  FacultyResponseDto,
  DegreeRequestDto,
  DegreeResponseDto,
  BatchRequestDto,
  BatchResponseDto,
  AcademicSummary,
  FacultyInvitation,
  ModerationNotice,
} from "@/types/academic";
import { ApiError, request } from "./api";
import { authenticatedFetch } from "./authenticatedFetch";
import { isUuid } from "@/lib/onboarding-contract";
import { readMockData, saveMockData, validateMockWrite } from "./mockAcademicStore";

import {
  initialInvitations,
  initialNotices,
} from "./mockAcademicData";
import { updateBatchNumberPayload } from "./batchPayload";

export const isMockMode = process.env.NEXT_PUBLIC_ACADEMIC_MOCK_MODE === "true";

// Helper to derive a clean acronym code from name (e.g. "Information Technology" -> "FIT")
export function deriveAcronym(name: string): string {
  if (!name) return "";
  const cleaned = name.replace(/^(Faculty of|Department of|School of)\s+/i, "");
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 3).toUpperCase();
  }
  return "F" + words.map((w) => w[0]).join("").toUpperCase().slice(0, 3);
}

// Helper to derive degree acronym (e.g. "Software Engineering" -> "SE")
export function deriveDegreeCode(name: string): string {
  if (!name) return "";
  const match = name.match(/\bin\s+([A-Za-z\s]+)/i);
  const target = match ? match[1] : name;
  const words = target.split(/\s+/).filter((w) => !["in", "and", "of", "&"].includes(w.toLowerCase()));
  return words.map((w) => w[0]).join("").toUpperCase().slice(0, 4);
}

// --- Live REST API Methods for Faculties ---

 
export async function getFaculties(): Promise<Faculty[]> {
  if (isMockMode) {
    const data = readMockData();
    return data.faculties;
  }

  const dtos = await request<FacultyResponseDto[]>("/faculties", {
    method: "GET",
  });

  return dtos.map((dto) => ({
    ...dto,
    code: deriveAcronym(dto.name),
    adminName: "Union Head - " + dto.name.split(" ").slice(-1)[0],
    createdAt: "Active",
  }));
}


export async function createFaculty(dto: FacultyRequestDto): Promise<FacultyResponseDto> {
  const payload: FacultyRequestDto = {
    name: dto.name.trim(),
  };

  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "faculty", "create", undefined, payload);
    const faculty: FacultyResponseDto = {
      id: crypto.randomUUID(),
      name: payload.name,
    };

    data.faculties.push({
      ...faculty,
      code: deriveAcronym(faculty.name),
      adminName: "Union Head - " + faculty.name.split(" ").slice(-1)[0],
      createdAt: "Active",
    });

    saveMockData(data);
    return faculty;
  }

  return await request<FacultyResponseDto>("/faculties", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

 
 
export async function updateFaculty(
  id: string,
  dto: FacultyRequestDto
): Promise<FacultyResponseDto> {
  const payload: FacultyRequestDto = {
    name: dto.name.trim(),
  };

  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "faculty", "update", id, payload);
    const faculty = data.faculties.find((item) => item.id === id);

    if (!faculty) {
      throw new Error("Faculty not found in mock data.");
    }

    faculty.name = payload.name;
    faculty.code = deriveAcronym(payload.name);
    faculty.adminName =
      "Union Head - " + payload.name.split(" ").slice(-1)[0];

    saveMockData(data);
    return { id, name: payload.name };
  }

  return await request<FacultyResponseDto>(`/faculties/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

 
export async function deleteFaculty(id: string): Promise<void> {
  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "faculty", "delete", id);
    const index = data.faculties.findIndex((item) => item.id === id);

    if (index === -1) {
      throw new Error("Faculty not found in mock data.");
    }

    data.faculties.splice(index, 1);
    saveMockData(data);
    return;
  }

  await request<void>(`/faculties/${id}`, {
    method: "DELETE",
  });
}

export async function getDegreesByFacultyId(facultyId: string): Promise<DegreeResponseDto[]> {
  if (isMockMode) {
    const data = readMockData();
    if (!data.faculties.some((f) => f.id === facultyId)) throw new Error("Faculty not found.");
    return data.degrees.filter((d) => d.facultyId === facultyId);
  }
  return await request<DegreeResponseDto[]>(`/faculties/${facultyId}/degrees`, {
    method: "GET",
  });
}

// --- Live REST API Methods for Degrees ---

 
export async function getDegrees(facultyId?: string): Promise<Degree[]> {
  if (isMockMode) {
    const data = readMockData();
    return facultyId
      ? data.degrees.filter((degree) => degree.facultyId === facultyId)
      : data.degrees;
  }

  const query = facultyId
    ? `?facultyId=${encodeURIComponent(facultyId)}`
    : "";

  const dtos = await request<DegreeResponseDto[]>(`/degrees${query}`, {
    method: "GET",
  });

  return dtos.map((dto) => ({
    ...dto,
    code: deriveDegreeCode(dto.name),
    durationYears: 4,
    createdAt: "Active",
  }));
}

 
export async function createDegree(dto: DegreeRequestDto): Promise<DegreeResponseDto> {
  const payload: DegreeRequestDto = {
    name: dto.name.trim(),
    facultyId: dto.facultyId,
  };

  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "degree", "create", undefined, payload);
    const faculty = data.faculties.find(
      (item) => item.id === payload.facultyId
    );

    if (!faculty) {
      throw new Error("Faculty not found in mock data.");
    }

    const degree: DegreeResponseDto = {
      id: crypto.randomUUID(),
      name: payload.name,
      facultyId: payload.facultyId,
      facultyName: faculty.name,
    };

    data.degrees.push({
      ...degree,
      code: deriveDegreeCode(payload.name),
      durationYears: 4,
      createdAt: "Active",
    });

    saveMockData(data);
    return degree;
  }

  return await request<DegreeResponseDto>("/degrees", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}


export async function updateDegree(
  id: string,
  dto: DegreeRequestDto
): Promise<DegreeResponseDto> {
  const payload: DegreeRequestDto = {
    name: dto.name.trim(),
    facultyId: dto.facultyId,
  };

  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "degree", "update", id, payload);
    const degree = data.degrees.find((item) => item.id === id);
    const faculty = data.faculties.find(
      (item) => item.id === payload.facultyId
    );

    if (!degree || !faculty) {
      throw new Error("Degree or faculty not found in mock data.");
    }

    degree.name = payload.name;
    degree.facultyId = payload.facultyId;
    degree.facultyName = faculty.name;
    degree.code = deriveDegreeCode(payload.name);

    saveMockData(data);
    return {
      id,
      name: payload.name,
      facultyId: payload.facultyId,
      facultyName: faculty.name,
    };
  }

  return await request<DegreeResponseDto>(`/degrees/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

 
export async function deleteDegree(id: string): Promise<void> {
  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "degree", "delete", id);
    const index = data.degrees.findIndex((item) => item.id === id);

    if (index === -1) {
      throw new Error("Degree not found in mock data.");
    }

    data.degrees.splice(index, 1);
    saveMockData(data);
    return;
  }

  await request<void>(`/degrees/${id}`, {
    method: "DELETE",
  });
}

 

export async function getBatchesByDegreeId(degreeId: string): Promise<BatchResponseDto[]> {
  if (isMockMode) {
    const data = readMockData();
    if (!data.degrees.some((d) => d.id === degreeId)) throw new Error("Degree not found.");
    return data.batches.filter((b) => b.degreeId === degreeId);
  }
  return await request<BatchResponseDto[]>(`/degrees/${degreeId}/batches`, {
    method: "GET",
  });
}

// --- Live REST API Methods for Batches ---

 

export async function getBatches(degreeId?: string): Promise<Batch[]> {
  if (isMockMode) {
    const data = readMockData();
    return degreeId
      ? data.batches.filter((batch) => batch.degreeId === degreeId)
      : data.batches;
  }

  const query = degreeId
    ? `?degreeId=${encodeURIComponent(degreeId)}`
    : "";

  const dtos = await request<BatchResponseDto[]>(`/batches${query}`, {
    method: "GET",
  });

  return dtos.map((dto) => ({
    ...dto,
    status: "Active" as const,
    studentCount: 120,
    createdAt: "Active",
  }));
}


export async function createBatch(dto: BatchRequestDto): Promise<BatchResponseDto> {
  const payload: BatchRequestDto = {
    name: dto.name.trim(),
    year: dto.year.trim(),
    batchNumber: dto.batchNumber?.trim().toUpperCase() || undefined,
    degreeId: dto.degreeId,
  };

  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "batch", "create", undefined, payload);
    const degree = data.degrees.find(
      (item) => item.id === payload.degreeId
    );

    if (!degree) {
      throw new Error("Degree not found in mock data.");
    }

    const batch: BatchResponseDto = {
      id: crypto.randomUUID(),
      name: payload.name,
      year: payload.year,
      batchNumber: payload.batchNumber ?? null,
      degreeId: payload.degreeId,
      degreeName: degree.name,
    };

    data.batches.push({
      ...batch,
      facultyName: degree.facultyName,
      studentCount: 0,
      status: "Upcoming",
      createdAt: "Active",
    });

    saveMockData(data);
    return batch;
  }

  return await request<BatchResponseDto>("/batches", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

 
export async function updateBatch(
  id: string,
  dto: BatchRequestDto
): Promise<BatchResponseDto> {
  const payload: BatchRequestDto = {
    name: dto.name.trim(),
    year: dto.year.trim(),
    batchNumber: updateBatchNumberPayload(dto.batchNumber),
    degreeId: dto.degreeId,
  };

  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "batch", "update", id, payload);
    const batch = data.batches.find((item) => item.id === id);
    const degree = data.degrees.find(
      (item) => item.id === payload.degreeId
    );

    if (!batch || !degree) {
      throw new Error("Batch or degree not found in mock data.");
    }

    batch.name = payload.name;
    batch.year = payload.year;
    if (payload.batchNumber !== undefined) {
      batch.batchNumber = payload.batchNumber;
    }
    batch.degreeId = payload.degreeId;
    batch.degreeName = degree.name;
    batch.facultyName = degree.facultyName;

    saveMockData(data);
    return {
      id,
      name: payload.name,
      year: payload.year,
      batchNumber: batch.batchNumber ?? null,
      degreeId: payload.degreeId,
      degreeName: degree.name,
    };
  }

  return await request<BatchResponseDto>(`/batches/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function deleteBatch(id: string): Promise<void> {
  if (isMockMode) {
    const data = readMockData();
    validateMockWrite(data, "batch", "delete", id);
    const index = data.batches.findIndex((item) => item.id === id);

    if (index === -1) {
      throw new Error("Batch not found in mock data.");
    }

    data.batches.splice(index, 1);
    saveMockData(data);
    return;
  }

  await request<void>(`/batches/${id}`, {
    method: "DELETE",
  });
}


 
// --- System Summary & Metrics ---

export async function getAcademicSummary(): Promise<AcademicSummary> {
  const [faculties, degrees, batches] = await Promise.all([
    getFaculties(), getDegrees(), getBatches(),
  ]);
  return {
    totalFaculties: faculties.length,
    totalDegrees: degrees.length,
    totalBatches: batches.length,
    activeBatches: batches.filter((b) => b.status === "Active").length,
    activeAdmins: faculties.length * 2,
    activeInvites: 8,
    uptime: isMockMode ? "Mock Mode" : "99.9%",
  };
}

// --- Invitations (D-A3) & Moderation (D-A4) Client State ---

export async function getInvitations(): Promise<FacultyInvitation[]> {
  return initialInvitations;
}

export async function dispatchInvitation(
  facultyId: string,
  inviteeEmail: string,
  facultyName: string
): Promise<FacultyInvitation> {
  const email = inviteeEmail.trim();
  if (!isUuid(facultyId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, "Bad Request", "Choose a faculty and enter a valid email.");
  }
  if (isMockMode) {
    throw new ApiError(400, "Bad Request", "Faculty administrator invitations require live backend mode.");
  }

  const response = await authenticatedFetch("/api/admin/faculty-invitations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ facultyId, email }),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    throw new ApiError(
      response.status,
      typeof error.error === "string" ? error.error : "Invitation failed",
      typeof error.message === "string" ? error.message : "Email dispatch failed."
    );
  }
  if (
    response.status !== 200 ||
    !data ||
    typeof data !== "object" ||
    (data as Record<string, unknown>).success !== true
  ) {
    throw new ApiError(502, "Bad Gateway", "Email dispatch could not be confirmed.");
  }

  return {
    id: `inv-${Date.now()}`,
    facultyName,
    inviteeEmail: email,
    sentDate: new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date()),
    status: "Pending",
  };
}

export async function getNotices(): Promise<ModerationNotice[]> {
  return initialNotices;
}

export async function deleteNotice(id: string): Promise<boolean> {
  return !!id;
}
