import type { AuthorizedLedgerBatch, LedgerContext } from '@/types/ledger-context';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const roles = ['FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'];
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseLedgerContext(value: unknown): LedgerContext | null {
  if (!object(value) || typeof value.displayName !== 'string' || typeof value.role !== 'string'
      || !roles.includes(value.role) || typeof value.facultyId !== 'string' || !uuid.test(value.facultyId)
      || typeof value.facultyName !== 'string' || !value.facultyName.trim() || !Array.isArray(value.batches)) return null;
  const batches: AuthorizedLedgerBatch[] = [];
  for (const batch of value.batches) {
    if (!object(batch) || typeof batch.id !== 'string' || !uuid.test(batch.id)
        || typeof batch.name !== 'string' || !batch.name.trim() || typeof batch.year !== 'string'
        || typeof batch.degreeName !== 'string' || !batch.degreeName.trim()) return null;
    batches.push({ id: batch.id, name: batch.name, year: batch.year, degreeName: batch.degreeName });
  }
  if (value.role !== 'FACULTY_ADMIN' && batches.length !== 1) return null;
  return { displayName: value.displayName, role: value.role as LedgerContext['role'],
    facultyId: value.facultyId, facultyName: value.facultyName, batches };
}
