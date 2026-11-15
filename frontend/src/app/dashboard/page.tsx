import LogoutButton from "@/components/layout/LogoutButton";
import Link from 'next/link';
export default function DashboardPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <LogoutButton /><h1 className="text-3xl font-bold text-[#007B8F]">Admin Dashboard (Protected)</h1>
      <Link href="/dashboard/notices" className="ml-6 rounded-xl bg-[#172D49] px-5 py-3 text-sm font-semibold text-white">Open Noticeboard</Link>
    </div>
  );
}
