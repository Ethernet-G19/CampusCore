import { NextRequest } from 'next/server';
import { noticeDeleteProxy } from '@/lib/notice-delete-proxy';

export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest, { params }: { params: { noticeId: string } }) {
  return noticeDeleteProxy(request, params.noticeId);
}