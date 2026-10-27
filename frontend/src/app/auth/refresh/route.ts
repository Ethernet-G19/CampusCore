import { NextRequest } from 'next/server';
import { refreshSession } from '@/lib/refresh';

export async function GET(request: NextRequest) {
  const next = request.nextUrl.searchParams.get('next') || '/dashboard';
  const safe = next === '/dashboard' || next.startsWith('/dashboard/') || next.startsWith('/admin/');
  return refreshSession(request, new URL(safe && !next.includes('\\') ? next : '/dashboard', request.url));
}
