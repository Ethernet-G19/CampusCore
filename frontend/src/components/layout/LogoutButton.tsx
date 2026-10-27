"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return <div><button disabled={pending} className="text-xs text-slate-600 underline disabled:opacity-50" onClick={async () => {
    setPending(true); setError('');
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) { setError('Signed out locally. Server revocation could not be confirmed.'); }
      router.replace(response.ok ? '/auth/login' : '/auth/login?logout=unconfirmed'); router.refresh();
    } catch { setError('Unable to sign out. Please retry.'); setPending(false); }
  }}>{pending ? 'Signing out...' : 'Sign out'}</button>{error && <p role="alert" className="text-xs text-red-600">{error}</p>}</div>;
}
