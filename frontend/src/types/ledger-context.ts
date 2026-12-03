import type { LedgerRole } from './ledger';

export interface AuthorizedLedgerBatch {
  id: string;
  name: string;
  year: string;
  degreeName: string;
}

export interface LedgerContext {
  displayName: string;
  role: LedgerRole;
  facultyId: string;
  facultyName: string;
  batches: AuthorizedLedgerBatch[];
}
