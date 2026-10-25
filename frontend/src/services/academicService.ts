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
import { request, ApiError } from "./api";
import {
  initialFaculties,
  initialDegrees,
  initialBatches,
  initialInvitations,
  initialNotices,
} from "./mockAcademicData";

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
  try {
    const dtos = await request<FacultyResponseDto[]>("/faculties", {
      method: "GET",
    });

    return dtos.map((dto) => ({
      ...dto,
      code: deriveAcronym(dto.name),
      adminName: "Union Head - " + dto.name.split(" ").slice(-1)[0],
      createdAt: "Active",
    }));
  } catch {
    return initialFaculties;
  }
}


export async function createFaculty(dto: FacultyRequestDto): Promise<FacultyResponseDto> {
  const payload: FacultyRequestDto = {
    name: dto.name.trim(),
  };

  try {
    return await request<FacultyResponseDto>("/faculties", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch {
    const faculty: FacultyResponseDto = {
      id: crypto.randomUUID(),
      name: payload.name,
    };

    initialFaculties.push({
      ...faculty,
      code: deriveAcronym(faculty.name),
      adminName: "Union Head - " + faculty.name.split(" ").slice(-1)[0],
      createdAt: "Active",
    });

    return faculty;
  }
}

 
 
export async function updateFaculty(
  id: string,
  dto: FacultyRequestDto
): Promise<FacultyResponseDto> {
  const payload: FacultyRequestDto = {
    name: dto.name.trim(),
  };

  try {
    return await request<FacultyResponseDto>(`/faculties/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  } catch {
    const faculty = initialFaculties.find((item) => item.id === id);

    if (!faculty) {
      throw new Error("Faculty not found in mock data.");
    }

    faculty.name = payload.name;
    faculty.code = deriveAcronym(payload.name);
    faculty.adminName =
      "Union Head - " + payload.name.split(" ").slice(-1)[0];

    return { id, name: payload.name };
  }
}

 
export async function deleteFaculty(id: string): Promise<void> {
  try {
    await request<void>(`/faculties/${id}`, {
      method: "DELETE",
    });
  } catch {
    const index = initialFaculties.findIndex((item) => item.id === id);

    if (index === -1) {
      throw new Error("Faculty not found in mock data.");
    }

    initialFaculties.splice(index, 1);
  }
}

export async function getDegreesByFacultyId(facultyId: string): Promise<DegreeResponseDto[]> {
  return await request<DegreeResponseDto[]>(`/faculties/${facultyId}/degrees`, {
    method: "GET",
  });
}

// --- Live REST API Methods for Degrees ---

 
export async function getDegrees(facultyId?: string): Promise<Degree[]> {
  try {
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
  } catch {
    return facultyId
      ? initialDegrees.filter((degree) => degree.facultyId === facultyId)
      : initialDegrees;
  }
}

 
export async function createDegree(dto: DegreeRequestDto): Promise<DegreeResponseDto> {
  const payload: DegreeRequestDto = {
    name: dto.name.trim(),
    facultyId: dto.facultyId,
  };

  try {
    return await request<DegreeResponseDto>("/degrees", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch {
    const faculty = initialFaculties.find(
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

    initialDegrees.push({
      ...degree,
      code: deriveDegreeCode(payload.name),
      durationYears: 4,
      createdAt: "Active",
    });

    return degree;
  }
}


export async function updateDegree(
  id: string,
  dto: DegreeRequestDto
): Promise<DegreeResponseDto> {
  const payload: DegreeRequestDto = {
    name: dto.name.trim(),
    facultyId: dto.facultyId,
  };

  try {
    return await request<DegreeResponseDto>(`/degrees/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  } catch {
    const degree = initialDegrees.find((item) => item.id === id);
    const faculty = initialFaculties.find(
      (item) => item.id === payload.facultyId
    );

    if (!degree || !faculty) {
      throw new Error("Degree or faculty not found in mock data.");
    }

    degree.name = payload.name;
    degree.facultyId = payload.facultyId;
    degree.facultyName = faculty.name;
    degree.code = deriveDegreeCode(payload.name);

    return {
      id,
      name: payload.name,
      facultyId: payload.facultyId,
      facultyName: faculty.name,
    };
  }
}

 
export async function deleteDegree(id: string): Promise<void> {
  try {
    await request<void>(`/degrees/${id}`, {
      method: "DELETE",
    });
  } catch {
    const index = initialDegrees.findIndex((item) => item.id === id);

    if (index === -1) {
      throw new Error("Degree not found in mock data.");
    }

    initialDegrees.splice(index, 1);
  }
}

 

export async function getBatchesByDegreeId(degreeId: string): Promise<BatchResponseDto[]> {
  return await request<BatchResponseDto[]>(`/degrees/${degreeId}/batches`, {
    method: "GET",
  });
}

// --- Live REST API Methods for Batches ---

 

export async function getBatches(degreeId?: string): Promise<Batch[]> {
  try {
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
  } catch {
    return degreeId
      ? initialBatches.filter((batch) => batch.degreeId === degreeId)
      : initialBatches;
  }
}


export async function createBatch(dto: BatchRequestDto): Promise<BatchResponseDto> {
  const payload: BatchRequestDto = {
    name: dto.name.trim(),
    year: dto.year.trim(),
    degreeId: dto.degreeId,
  };

  try {
    return await request<BatchResponseDto>("/batches", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch {
    const degree = initialDegrees.find(
      (item) => item.id === payload.degreeId
    );

    if (!degree) {
      throw new Error("Degree not found in mock data.");
    }

    const batch: BatchResponseDto = {
      id: crypto.randomUUID(),
      name: payload.name,
      year: payload.year,
      degreeId: payload.degreeId,
      degreeName: degree.name,
    };

    initialBatches.push({
      ...batch,
      facultyName: degree.facultyName,
      studentCount: 0,
      status: "Upcoming",
      createdAt: "Active",
    });

    return batch;
  }
}

 
export async function updateBatch(
  id: string,
  dto: BatchRequestDto
): Promise<BatchResponseDto> {
  const payload: BatchRequestDto = {
    name: dto.name.trim(),
    year: dto.year.trim(),
    degreeId: dto.degreeId,
  };

  try {
    return await request<BatchResponseDto>(`/batches/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  } catch {
    const batch = initialBatches.find((item) => item.id === id);
    const degree = initialDegrees.find(
      (item) => item.id === payload.degreeId
    );

    if (!batch || !degree) {
      throw new Error("Batch or degree not found in mock data.");
    }

    batch.name = payload.name;
    batch.year = payload.year;
    batch.degreeId = payload.degreeId;
    batch.degreeName = degree.name;
    batch.facultyName = degree.facultyName;

    return {
      id,
      name: payload.name,
      year: payload.year,
      degreeId: payload.degreeId,
      degreeName: degree.name,
    };
  }
}

export async function deleteBatch(id: string): Promise<void> {
  try {
    await request<void>(`/batches/${id}`, {
      method: "DELETE",
    });
  } catch {
    const index = initialBatches.findIndex((item) => item.id === id);

    if (index === -1) {
      throw new Error("Batch not found in mock data.");
    }

    initialBatches.splice(index, 1);
  }
}


 
// --- System Summary & Metrics ---

export async function getAcademicSummary(): Promise<AcademicSummary> {
  try {
    const [faculties, degrees, batches] = await Promise.all([
      getFaculties(),
      getDegrees(),
      getBatches(),
    ]);

    return {
      totalFaculties: faculties.length,
      totalDegrees: degrees.length,
      totalBatches: batches.length,
      activeBatches: batches.length,
      activeAdmins: faculties.length * 2 || 24,
      activeInvites: 8,
      uptime: "99.9%",
    };
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    return {
      totalFaculties: 0,
      totalDegrees: 0,
      totalBatches: 0,
      activeBatches: 0,
      activeAdmins: 0,
      activeInvites: 0,
      uptime: "Offline",
    };
  }
}

// --- Invitations (D-A3) & Moderation (D-A4) Client State ---

export async function getInvitations(): Promise<FacultyInvitation[]> {
  return initialInvitations;
}

export async function dispatchInvitation(
  facultyName: string,
  inviteeEmail: string
): Promise<FacultyInvitation> {
  return {
    id: `inv-${Date.now()}`,
    facultyName,
    inviteeEmail,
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

export function getOfflineFallbackData(): {
  faculties: Faculty[];
  degrees: Degree[];
  batches: Batch[];
} {
  return {
    faculties: initialFaculties,
    degrees: initialDegrees,
    batches: initialBatches,
  };
}
