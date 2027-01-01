import Link from 'next/link';
import { authSubmitClassName } from './AuthFormControls';

export default function RecoveryUnavailable() {
  return (
    <div className="mx-auto w-full max-w-[420px]">
      <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[#007E9B]">CampusCore / Secure Access</p>
      <h1 className="text-[28px] font-bold tracking-tight text-slate-900">Password recovery is unavailable</h1>
      <p className="mt-4 text-sm leading-relaxed text-slate-600">This page cannot send password reset emails. Contact your university administrator for help accessing your account.</p>
      <Link href="/auth/login" className={`${authSubmitClassName} mt-6 block text-center`}>Back to Sign In</Link>
    </div>
  );
}
