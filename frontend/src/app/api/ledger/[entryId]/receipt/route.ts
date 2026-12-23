import { NextRequest } from 'next/server';
import { ledgerProxy } from '@/lib/ledger-proxy';
export const dynamic = 'force-dynamic';
export function GET(request: NextRequest, { params }: { params: { entryId: string } }) { return ledgerProxy(request, 'receipt', params.entryId); }
