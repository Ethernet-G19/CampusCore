import LogoutButton from "@/components/layout/LogoutButton";
export default function DashboardPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <LogoutButton /><h1 className="text-3xl font-bold text-[#007B8F]">Admin Dashboard (Protected)</h1>
    </div>
  );
}