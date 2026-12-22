import { Faculty, Degree, Batch, FacultyRequestDto, DegreeRequestDto, BatchRequestDto } from "@/types/academic";
import { initialFaculties, initialDegrees, initialBatches } from "./mockAcademicData";

interface MockAcademicData {
  faculties: Faculty[];
  degrees: Degree[];
  batches: Batch[];
}
const STORAGE_KEY = "campuscore.academic.mock.v1";
let memory: MockAcademicData | undefined;
const clone = (data: MockAcademicData): MockAcademicData => JSON.parse(JSON.stringify(data));

export function readMockData(): MockAcademicData {
  if (!memory) {
    if (typeof window !== "undefined") {
      try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed.faculties) && Array.isArray(parsed.degrees) && Array.isArray(parsed.batches)) memory = parsed;
        }
      } catch {
        console.warn("Mock storage unavailable or invalid; using in-memory data.");
      }
    }
    memory ??= clone({ faculties: initialFaculties, degrees: initialDegrees, batches: initialBatches });
  }
  return clone(memory);
}

export function saveMockData(data: MockAcademicData): void {
  data.degrees.forEach((degree) => {
    degree.facultyName = data.faculties.find((f) => f.id === degree.facultyId)!.name;
  });
  data.batches.forEach((batch) => {
    const degree = data.degrees.find((d) => d.id === batch.degreeId)!;
    batch.degreeName = degree.name;
    batch.facultyName = degree.facultyName;
  });
  memory = clone(data);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
    } catch {
      console.warn("Mock changes are kept in memory; localStorage persistence is unavailable.");
    }
  }
}

export function validateMockWrite(
  data: MockAcademicData,
  entity: "faculty" | "degree" | "batch",
  action: "create" | "update" | "delete",
  id?: string,
  payload?: FacultyRequestDto | DegreeRequestDto | BatchRequestDto,
): void {
  const items = entity === "faculty" ? data.faculties : entity === "degree" ? data.degrees : data.batches;
  if (action !== "create" && !items.some((item) => item.id === id)) throw new Error(entity + " not found.");
  if (action === "delete") {
    if (entity === "faculty" && data.degrees.some((d) => d.facultyId === id)) throw new Error("Cannot delete this faculty. Delete its linked degrees first, and their batches before deleting each degree.");
    if (entity === "degree" && data.batches.some((b) => b.degreeId === id)) throw new Error("Cannot delete this degree. Delete its linked batches first.");
    return;
  }
  if (!payload) throw new Error("Submission is required.");
  const name = payload.name.trim();
  if (!name || name.length > (entity === "batch" ? 100 : 150)) throw new Error("Name is required and must not exceed " + (entity === "batch" ? 100 : 150) + " characters.");
  if ("facultyId" in payload && !data.faculties.some((f) => f.id === payload.facultyId)) throw new Error("Please select an existing parent faculty.");
  if ("degreeId" in payload) {
    if (!data.degrees.some((d) => d.id === payload.degreeId)) throw new Error("Please select an existing parent degree.");
    if (!/^\d{4}$/.test(payload.year)) throw new Error("Year must be a 4-digit number.");
        if (payload.batchNumber && !/^B\d{1,6}$/.test(payload.batchNumber)) throw new Error("Batch number must look like B24.");
  }
  const duplicate = items.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase()
    && (!("facultyId" in payload) || ("facultyId" in item && item.facultyId === payload.facultyId))
    && (!("degreeId" in payload) || ("degreeId" in item && item.degreeId === payload.degreeId)));
  if (duplicate) throw new Error("A " + entity + " with this name already exists in the selected scope.");
}
