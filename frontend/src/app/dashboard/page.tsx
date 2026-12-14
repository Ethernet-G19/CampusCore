import LogoutButton from "@/components/layout/LogoutButton";
import Link from 'next/link';
export default function DashboardPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-50 p-6">
      <LogoutButton />
      <h1 className="text-3xl font-bold text-[#007B8F]">CampusCore Dashboard</h1>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Link href="/dashboard/notices" className="rounded-xl bg-[#172D49] px-5 py-3 text-sm font-semibold text-white">
          Open Noticeboard
        </Link>
        <Link href="/dashboard/calendar" className="rounded-xl bg-[#007B8F] px-5 py-3 text-sm font-semibold text-white">
          Academic Calendar
        </Link>
        <Link href="/dashboard/slot-matcher" className="rounded-xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white">
          Free Slot Matcher
        </Link>
      </div>
    </div>
  );
}
