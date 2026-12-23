import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import LedgerDashboard from '@/components/ledger/LedgerDashboardImproved';

export const metadata: Metadata = { title: 'Financial Ledger | CampusCore' };
export const dynamic = 'force-dynamic';

export default async function LedgerPage() {
  const token = cookies().get(AUTH_COOKIE_NAME)?.value;
  const session = token ? await verifyToken(token) : null;
  if (!session) redirect('/auth/login');
  if (session.role === 'SYSTEM_ADMIN') redirect('/dashboard');
  if (!['FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'].includes(session.role)) redirect('/dashboard');
  return <LedgerDashboard role={session.role as 'FACULTY_ADMIN' | 'MAIN_REP' | 'SUB_REP' | 'STUDENT'} />;
}
