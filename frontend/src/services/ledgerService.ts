import { ApiError } from './api';
import type { LedgerEntry, LedgerScope, TransactionType } from '@/types/ledger';
import type { LedgerContext } from '@/types/ledger-context';
import { parseLedgerContext } from '@/lib/ledger-context';

export interface LedgerSelection { scope: LedgerScope; facultyId: string; batchId?: string; facultyName?: string; batchName?: string }
export interface LedgerFilters { type?: TransactionType; category?: string; startDate?: string; endDate?: string; page: number; size: number }
export interface LedgerSummary { totalIncome: string; totalExpenses: string; netBalance: string }
export interface LedgerPage { content: LedgerEntry[]; number: number; size: number; totalElements: number; totalPages: number }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function validSelection(selection: LedgerSelection): boolean {
  return uuid.test(selection.facultyId) && (selection.scope === 'FACULTY' ? !selection.batchId : selection.scope === 'BATCH' && !!selection.batchId && uuid.test(selection.batchId));
}
export function formatMoney(value: unknown, aggregate = false): string | null {
  if (typeof value !== 'string') return null;
  const limit = aggregate ? 10000 : 12;
  if (!new RegExp('^-?\\d{1,' + limit + '}(?:\\.\\d{1,2})?$').test(value)) return null;
  const text = value;
  const [whole, fraction = ''] = text.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction.padEnd(2, '0');
}
export async function getLedgerContext(previewRole?: LedgerContext['role'], signal?: AbortSignal): Promise<LedgerContext> {
  const suffix = previewRole && typeof window !== 'undefined' && window.location.pathname.startsWith('/preview/ledger')
    ? '?previewRole=' + encodeURIComponent(previewRole) : '';
  const data = await get('/api/ledger/context' + suffix, signal);
  const context = parseLedgerContext(data);
  if (!context) throw new ApiError(502, 'Invalid response', 'The ledger context service returned an invalid response.');
  return context;
}
let refreshInFlight: Promise<void> | null = null;
async function send(url: string, signal?: AbortSignal): Promise<Response> {
  try { return await fetch(url, { method: 'GET', credentials: 'same-origin', cache: 'no-store', signal }); }
  catch (error) { if (signal?.aborted) throw error; throw new ApiError(0, 'Connection failed', 'Unable to reach the ledger service.'); }
}
async function refresh(): Promise<void> {
  if (!refreshInFlight) refreshInFlight = (async () => {
    let response: Response;
    try { response = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin', cache: 'no-store' }); }
    catch { throw new ApiError(0, 'Session error', 'Session renewal is unavailable.'); }
    if (!response.ok) throw new ApiError(response.status, 'Session error', response.status === 401 ? 'Your session has expired. Please sign in again.' : 'Session renewal is unavailable.');
  })().finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}
async function get(url: string, signal?: AbortSignal): Promise<unknown> {
  let response = await send(url, signal);
  if (response.status === 401) { await refresh(); if (signal?.aborted) throw new DOMException('Aborted', 'AbortError'); response = await send(url, signal); }
  if (!response.ok) {
    const message = response.status === 401 ? 'Your session has expired. Please sign in again.' : response.status === 403 ? 'You do not have access to this ledger.' : 'Unable to load ledger data. Please try again.';
    throw new ApiError(response.status, 'Ledger request failed', message);
  }
  try { return await response.json(); } catch { throw new ApiError(502, 'Invalid response', 'The ledger service returned an invalid response.'); }
}
function scopeQuery(selection: LedgerSelection): URLSearchParams {
  if (!validSelection(selection)) throw new ApiError(400, 'Invalid scope', 'Select a valid faculty and batch.');
  const query = new URLSearchParams({ scope: selection.scope, facultyId: selection.facultyId });
  if (selection.batchId) query.set('batchId', selection.batchId);
  return query;
}
export async function getLedgerEntries(selection: LedgerSelection, filters: LedgerFilters, signal?: AbortSignal): Promise<LedgerPage> {
  const query = scopeQuery(selection);
  query.set('page', String(filters.page)); query.set('size', String(filters.size));
  if (filters.type) query.set('type', filters.type);
  if (filters.category?.trim()) query.set('category', filters.category.trim());
  if (filters.startDate) query.set('startDate', filters.startDate);
  if (filters.endDate) query.set('endDate', filters.endDate);
  const data = await get(`/api/ledger?${query}`, signal);
  if (!object(data) || !Array.isArray(data.content) || !Number.isSafeInteger(data.number) || !Number.isSafeInteger(data.size)
      || !Number.isSafeInteger(data.totalElements) || !Number.isSafeInteger(data.totalPages)) throw new ApiError(502, 'Invalid response', 'The ledger service returned an invalid response.');
  const content = data.content.map((item: unknown): LedgerEntry => {
    if (!object(item) || typeof item.id !== 'string' || !uuid.test(item.id) || typeof item.transactionDate !== 'string'
      || typeof item.category !== 'string' || typeof item.description !== 'string' || (item.type !== 'INCOME' && item.type !== 'EXPENSE')
      || (item.scope !== 'FACULTY' && item.scope !== 'BATCH') || typeof item.hasReceipt !== 'boolean'
      || !(item.reversesEntryId === null || typeof item.reversesEntryId === 'string') || typeof item.hasBeenReversed !== 'boolean') throw new ApiError(502, 'Invalid response', 'The ledger service returned an invalid response.');
    const amount = formatMoney(item.amount);
    if (amount === null) throw new ApiError(502, 'Invalid response', 'A monetary value could not be displayed safely.');
    return { id:item.id, transactionDate:item.transactionDate, category:item.category, description:item.description,
      type:item.type, amount, scope:item.scope, hasReceipt:item.hasReceipt, reversesEntryId:item.reversesEntryId as string | null,
      hasBeenReversed:item.hasBeenReversed };
  });
  return { content, number:data.number as number, size:data.size as number, totalElements:data.totalElements as number, totalPages:data.totalPages as number };
}
export async function getLedgerSummary(selection: LedgerSelection, signal?: AbortSignal): Promise<LedgerSummary> {
  const data = await get(`/api/ledger/summary?${scopeQuery(selection)}`, signal);
  if (!object(data)) throw new ApiError(502, 'Invalid response', 'The ledger service returned an invalid response.');
  const totalIncome = formatMoney(data.totalIncome, true), totalExpenses = formatMoney(data.totalExpenses, true), netBalance = formatMoney(data.netBalance, true);
  if (totalIncome === null || totalExpenses === null || netBalance === null) throw new ApiError(502, 'Invalid response', 'A monetary value could not be displayed safely.');
  return { totalIncome, totalExpenses, netBalance };
}

export interface LedgerCreateRequest extends LedgerSelection {
  type: TransactionType;
  amount: string;
  category: string;
  description: string;
  transactionDate: string;
}
export function validateEntry(input: LedgerCreateRequest, receipt?: File | null): string | null {
  if (!validSelection(input)) return 'Select a valid ledger first.';
  if (!['INCOME', 'EXPENSE'].includes(input.type)) return 'Choose income or expense.';
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(input.amount) || !/[1-9]/.test(input.amount)) return 'Enter a positive amount with up to 12 digits and two decimal places.';
  if (!input.category.trim() || input.category.length > 100) return 'Enter a category of at most 100 characters.';
  if (!input.description.trim() || input.description.length > 10000) return 'Enter a description of at most 10,000 characters.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.transactionDate) || Number.isNaN(Date.parse(input.transactionDate + 'T00:00:00Z'))
      || new Date(input.transactionDate + 'T00:00:00Z').toISOString().slice(0, 10) !== input.transactionDate) return 'Enter a valid transaction date.';
  if (receipt && receipt.size > 10 * 1024 * 1024) return 'Receipt exceeds the 10 MiB file size limit.';
  if (receipt && (!['application/pdf', 'image/jpeg', 'image/png'].includes(receipt.type) || receipt.size < 1)) return 'Choose a non-empty PDF, JPEG or PNG receipt.';
  return null;
}
async function requestWithRefresh(url: string, options: RequestInit): Promise<Response> {
  async function attempt() {
    try { return await fetch(url, { ...options, credentials:'same-origin', cache:'no-store' }); }
    catch (error) { if (options.signal?.aborted) throw error; throw new ApiError(0, 'Connection failed', 'The request could not be confirmed. Check the ledger before retrying.'); }
  }
  let response = await attempt();
  if (response.status === 401) { await refresh(); if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError'); response = await attempt(); }
  if (!response.ok) {
    const message = response.status === 401 ? 'Your session has expired. Please sign in again.'
      : response.status === 403 ? 'You do not have access to this ledger.'
      : response.status === 404 ? 'The requested entry or receipt was not found.'
      : response.status === 409 ? 'This operation could not be completed. The entry may already be reversed.'
      : response.status === 413 ? 'Receipt exceeds the 10 MiB file size limit.'
      : response.status === 400 || response.status === 415 ? 'Check the entry details and receipt type.'
      : 'The request could not be confirmed. Check the ledger before retrying.';
    throw new ApiError(response.status, 'Ledger request failed', message);
  }
  return response;
}
function responseId(value: unknown): string {
  if (!object(value) || typeof value.id !== 'string' || !uuid.test(value.id)) throw new ApiError(502, 'Invalid response', 'The operation may have succeeded. Check the ledger before retrying.');
  return value.id;
}
export async function createLedgerEntry(input: LedgerCreateRequest, receipt?: File | null): Promise<string> {
  const error = validateEntry(input, receipt);
  if (error) throw new ApiError(400, 'Invalid entry', error);
  const body = { scope:input.scope, facultyId:input.facultyId, batchId:input.scope === 'BATCH' ? input.batchId : null,
    type:input.type, amount:input.amount, category:input.category.trim(), description:input.description.trim(), transactionDate:input.transactionDate };
  let options: RequestInit;
  if (receipt) {
    const form = new FormData(); form.append('entry', new Blob([JSON.stringify(body)], { type:'application/json' }), 'entry.json'); form.append('receipt', receipt);
    options = { method:'POST', body:form };
  } else options = { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) };
  const response = await requestWithRefresh('/api/ledger', options);
  try { return responseId(await response.json()); } catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(502, 'Invalid response', 'The operation may have succeeded. Check the ledger before retrying.'); }
}
export async function reverseLedgerEntry(selection: LedgerSelection, id: string, reason: string): Promise<string> {
  if (!uuid.test(id) || reason.length > 1000) throw new ApiError(400, 'Invalid reversal', 'Enter a valid reversal reason of at most 1,000 characters.');
  const response = await requestWithRefresh(`/api/ledger/${id}/reverse?${scopeQuery(selection)}`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ reason:reason.trim() || null }) });
  try { return responseId(await response.json()); } catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(502, 'Invalid response', 'The operation may have succeeded. Check the ledger before retrying.'); }
}
export async function fetchLedgerReceipt(selection: LedgerSelection, id: string, signal?: AbortSignal): Promise<Blob> {
  if (!uuid.test(id)) throw new ApiError(400, 'Invalid entry', 'Invalid receipt request.');
  const response = await requestWithRefresh(`/api/ledger/${id}/receipt?${scopeQuery(selection)}`, { method:'GET', signal });
  const raw = await response.blob();
  if (raw.size < 3 || raw.size > 10 * 1024 * 1024) throw new ApiError(502, 'Invalid receipt', 'The receipt cannot be previewed safely.');
  const bytes = new Uint8Array(await raw.slice(0, 8).arrayBuffer());
  const starts = (signature:number[]) => signature.every((byte, index) => bytes[index] === byte);
  const type = starts([0x25,0x50,0x44,0x46,0x2d]) ? 'application/pdf' : starts([0xff,0xd8,0xff]) ? 'image/jpeg'
    : starts([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]) ? 'image/png' : null;
  if (!type) throw new ApiError(415, 'Invalid receipt', 'The receipt cannot be previewed safely.');
  return new Blob([raw], {type});
}
