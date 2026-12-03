import { NextRequest } from 'next/server';
import { ledgerProxy } from '@/lib/ledger-proxy';
export const dynamic = 'force-dynamic';
export function POST(request: NextRequest, { params }: { params: { entryId: string } }) { return ledgerProxy(request, 'reverse', params.entryId); }
