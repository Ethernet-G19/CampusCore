import { NextRequest } from 'next/server';
import { pollProxy } from '@/lib/poll-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: { pollId: string } }) {
  return pollProxy(request, params.pollId, 'close');
}