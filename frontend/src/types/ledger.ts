export type LedgerRole = 'FACULTY_ADMIN' | 'MAIN_REP' | 'SUB_REP' | 'STUDENT';
export type LedgerScope = 'FACULTY' | 'BATCH';
export type TransactionType = 'INCOME' | 'EXPENSE';
export interface LedgerEntry {
  id: string;
  transactionDate: string;
  category: string;
  description: string;
  type: TransactionType;
  amount: string;
  scope: LedgerScope;
  hasReceipt: boolean;
  reversesEntryId: string | null;
  hasBeenReversed: boolean;
}
