'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AuthFeedback, PasswordVisibilityButton, authInputClassName, authSubmitClassName } from '@/components/auth/AuthFormControls';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ form?: string; credentials?: boolean }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activated, setActivated] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('logout') === 'unconfirmed') {
      setErrors({ form: 'Signed out on this device. Server session revocation could not be confirmed.' });
    } else if (params.get('activated') === 'true') {
      setActivated(true);
    }
  }, []);

  useEffect(() => {
    if (errors.form) errorRef.current?.focus();
  }, [errors]);

  useEffect(() => {
    if (activated) statusRef.current?.focus();
  }, [activated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrors({});
    setActivated(false);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: email, password }), 
      });

      const data = await res.json();

      if (res.ok) {
        // Issue 9: Route users based on their authorized backend role
        if (data.role === 'SYSTEM_ADMIN') {
          router.push('/admin/academic');
        } else {
          router.push('/dashboard');
        }
      } else {
        setErrors({ form: data.error || 'Login failed.', credentials: res.status === 400 || res.status === 401 });
        setIsSubmitting(false);
      }
    } catch {
      setErrors({ form: 'Authentication service unavailable' });
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-[420px] mx-auto animate-fade-in">
      <div className="mb-6 lg:mb-8">
        <p className="mb-2 hidden text-xs font-bold uppercase tracking-widest text-[#007E9B] lg:block">CampusCore / Secure Access</p>
        <h1 className="text-[28px] font-bold tracking-tight text-gray-900 lg:text-4xl">Welcome Back</h1>
        <p className="mt-2 text-sm text-slate-600 lg:mt-3 lg:text-base">Enter your university email and password to access your dashboard.</p>
      </div>

      <AuthFeedback error={errors.form} errorId="login-error" errorRef={errorRef} statusRef={statusRef} status={activated ? 'Account activated. Sign in with your university email and password.' : isSubmitting ? 'Signing in...' : undefined} />

      <form onSubmit={handleSubmit} noValidate aria-busy={isSubmitting} className="space-y-5">
        <div>
          <label htmlFor="login-identifier" className="block text-sm font-semibold text-gray-700 mb-1.5">University Email</label>
          <input
            id="login-identifier"
            name="identifier"
            type="email"
            autoComplete="username"
            required
            aria-invalid={errors.credentials || undefined}
            aria-describedby={errors.form ? 'login-error' : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={authInputClassName}
            placeholder="name@uom.lk"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="block text-sm font-semibold text-gray-700 mb-1.5">Password</label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              aria-invalid={errors.credentials || undefined}
              aria-describedby={errors.form ? 'login-error' : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${authInputClassName} pr-16`}
              placeholder="••••••••"
            />
            <PasswordVisibilityButton shown={showPassword} onToggle={() => setShowPassword(!showPassword)} controls="login-password" />
          </div>
        </div>

        <button 
          type="submit" 
          disabled={isSubmitting} 
          className={authSubmitClassName}
        >
          {isSubmitting ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
    </div>
  );
}
