'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function ActivateForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [urlToken] = useState(() => searchParams.get('token'));
  const [invitationReady, setInvitationReady] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ form?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const captureInvitation = async () => {
      if (urlToken) window.history.replaceState(null, '', '/auth/activate');
      try {
        const response = await fetch('/api/auth/invitation', urlToken ? {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: urlToken }),
        } : { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok || !data.ready) throw new Error('Invalid or missing activation token. Please reopen your invitation email.');
        if (active) setInvitationReady(true);
      } catch {
        if (active) setErrors({ form: 'Unable to load invitation. Please reopen your invitation email.' });
      }
    };
    captureInvitation();
    return () => { active = false; };
  }, [urlToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    if (!invitationReady) {
      setErrors({ form: 'Invalid or missing activation token.' });
      return;
    }

    if (!firstName || !lastName || !password || !confirmPassword) {
      setErrors({ form: 'All fields are required.' });
      return;
    }

    if (password.length < 8) {
      setErrors({ form: 'Password must be at least 8 characters long.' });
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      setErrors({ form: 'Password is too long. Please use a shorter password.' });
      return;
    }

    if (password !== confirmPassword) {
      setErrors({ form: 'Passwords do not match.' });
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch('/api/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName, lastName, password }),
      });

      const data = await res.json();

      if (res.ok) {
        router.push('/auth/login?activated=true');
      } else {
        setErrors({ form: data.error || 'Activation failed.' });
        setIsSubmitting(false);
      }
    } catch {
      setErrors({ form: 'Activation service unavailable' });
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-[420px] mx-auto animate-fade-in">
      <div className="mb-8">
        <p className="text-xs font-bold tracking-widest text-[#007B8F] uppercase mb-2">CampusCore / Setup</p>
        <h1 className="text-4xl font-bold tracking-tight text-gray-900">Activate Account</h1>
        <p className="mt-3 text-gray-500">Welcome! Please enter your details and set a secure password to complete your registration.</p>
      </div>
      
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">First Name</label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full px-4 py-3 rounded-lg border bg-[#F3F6F8] border-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F] transition-colors"
              placeholder="Jane"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">Last Name</label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full px-4 py-3 rounded-lg border bg-[#F3F6F8] border-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F] transition-colors"
              placeholder="Doe"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Set Password</label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full pl-4 pr-16 py-3 rounded-lg border bg-[#F3F6F8] border-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F] transition-colors"
              placeholder="••••••••"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-4 flex items-center text-sm font-medium text-gray-400 hover:text-gray-600 transition-colors"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          <p className="text-xs text-gray-500 mt-1.5">Must be at least 8 characters.</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Confirm Password</label>
          <input
            type={showPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-4 py-3 rounded-lg border bg-[#F3F6F8] border-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F] transition-colors"
            placeholder="••••••••"
          />
        </div>

        <button 
          type="submit" 
          disabled={isSubmitting || !invitationReady}
          className="w-full bg-[#007B8F] hover:bg-[#006677] text-white py-3.5 rounded-lg font-medium mt-2 transition-colors disabled:opacity-70"
        >
          {isSubmitting ? 'Activating...' : 'Activate Account'}
        </button>

        {errors.form && (
          <p className="text-sm font-medium text-red-500 text-center pt-3">{errors.form}</p>
        )}
      </form>
    </div>
  );
}

export default function ActivatePage() {
  return (
    <Suspense fallback={<div className="text-center mt-10 text-gray-500">Loading activation form...</div>}>
      <ActivateForm />
    </Suspense>
  );
}