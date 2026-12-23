import { NextRequest } from 'next/server';
import { ledgerProxy } from '@/lib/ledger-proxy';
export const dynamic = 'force-dynamic';
export function GET(request: NextRequest) { return ledgerProxy(request, 'list'); }
export function POST(request: NextRequest) { return ledgerProxy(request, 'create'); }
