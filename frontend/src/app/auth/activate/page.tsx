'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AuthFeedback, PasswordVisibilityButton, authInputClassName, authSubmitClassName } from '@/components/auth/AuthFormControls';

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
  const [errors, setErrors] = useState<{ form?: string; fields?: string[] }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (errors.form) errorRef.current?.focus();
  }, [errors]);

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
    if (isSubmitting) return;
    setErrors({});

    if (!invitationReady) {
      setErrors({ form: 'Invalid or missing activation token.' });
      return;
    }

    if (!firstName || !lastName || !password || !confirmPassword) {
      setErrors({ form: 'All fields are required.', fields: [!firstName && 'firstName', !lastName && 'lastName', !password && 'password', !confirmPassword && 'confirmPassword'].filter((field): field is string => Boolean(field)) });
      return;
    }

    if (password.length < 8) {
      setErrors({ form: 'Password must be at least 8 characters long.', fields: ['password'] });
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      setErrors({ form: 'Password is too long. Please use a shorter password.', fields: ['password'] });
      return;
    }

    if (password !== confirmPassword) {
      setErrors({ form: 'Passwords do not match.', fields: ['confirmPassword'] });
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
      <div className="mb-6 lg:mb-8">
        <p className="mb-2 hidden text-xs font-bold uppercase tracking-widest text-[#007E9B] lg:block">CampusCore / Setup</p>
        <h1 className="text-[28px] font-bold tracking-tight text-gray-900 lg:text-4xl">Activate Account</h1>
        <p className="mt-2 text-sm text-slate-600 lg:mt-3 lg:text-base">Welcome! Please enter your details and set a secure password to complete your registration.</p>
      </div>
      
      <AuthFeedback error={errors.form} errorId="activation-error" errorRef={errorRef} status={isSubmitting ? 'Activating your account...' : !invitationReady && !errors.form ? 'Loading your invitation...' : undefined} />

      <form onSubmit={handleSubmit} noValidate aria-busy={isSubmitting} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="activation-first-name" className="block text-sm font-semibold text-gray-700 mb-1.5">First Name</label>
            <input
              type="text"
              id="activation-first-name"
              name="firstName"
              autoComplete="given-name"
              required
              aria-invalid={errors.fields?.includes('firstName') || undefined}
              aria-describedby={errors.form ? 'activation-error' : undefined}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className={authInputClassName}
              placeholder="Jane"
            />
          </div>
          <div>
            <label htmlFor="activation-last-name" className="block text-sm font-semibold text-gray-700 mb-1.5">Last Name</label>
            <input
              type="text"
              id="activation-last-name"
              name="lastName"
              autoComplete="family-name"
              required
              aria-invalid={errors.fields?.includes('lastName') || undefined}
              aria-describedby={errors.form ? 'activation-error' : undefined}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className={authInputClassName}
              placeholder="Doe"
            />
          </div>
        </div>

        <div>
          <label htmlFor="activation-password" className="block text-sm font-semibold text-gray-700 mb-1.5">Set Password</label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              id="activation-password"
              name="password"
              autoComplete="new-password"
              required
              aria-invalid={errors.fields?.includes('password') || undefined}
              aria-describedby={`activation-password-hint${errors.form ? ' activation-error' : ''}`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${authInputClassName} pr-16`}
              placeholder="••••••••"
            />
            <PasswordVisibilityButton shown={showPassword} onToggle={() => setShowPassword(!showPassword)} controls="activation-password activation-confirm-password" plural />
          </div>
          <p id="activation-password-hint" className="text-xs text-slate-600 mt-1.5">Must be at least 8 characters.</p>
        </div>

        <div>
          <label htmlFor="activation-confirm-password" className="block text-sm font-semibold text-gray-700 mb-1.5">Confirm Password</label>
          <input
            type={showPassword ? 'text' : 'password'}
            id="activation-confirm-password"
            name="confirmPassword"
            autoComplete="new-password"
            required
            aria-invalid={errors.fields?.includes('confirmPassword') || undefined}
            aria-describedby={errors.form ? 'activation-error' : undefined}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={authInputClassName}
            placeholder="••••••••"
          />
        </div>

        <button 
          type="submit" 
          disabled={isSubmitting || !invitationReady}
          className={authSubmitClassName}
        >
          {isSubmitting ? 'Activating...' : 'Activate Account'}
        </button>
      </form>
      <Link href="/auth/login" className="mt-5 inline-block rounded text-sm font-semibold text-[#007E9B] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007E9B]">Back to Sign In</Link>
    </div>
  );
}

export default function ActivatePage() {
  return (
    <Suspense fallback={<div role="status" className="text-center mt-10 text-slate-600">Loading activation form...</div>}>
      <ActivateForm />
    </Suspense>
  );
}