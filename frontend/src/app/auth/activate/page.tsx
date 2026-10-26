'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function ActivateContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<{ password?: string; confirmPassword?: string; form?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isActivated, setIsActivated] = useState(false);
  const [verifiedEmail, setVerifiedEmail] = useState('Hidden for security');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: { password?: string; confirmPassword?: string; form?: string } = {};

    if (!token) newErrors.form = 'No invitation token found in the URL.';
    if (!password) newErrors.password = 'Create password is required.';
    else if (password.length < 8) newErrors.password = 'Password must be at least 8 characters long.';
    if (!confirmPassword) newErrors.confirmPassword = 'Confirm password is required.';
    else if (password !== confirmPassword) newErrors.confirmPassword = 'Passwords do not match.';

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }), 
      });

      const data = await res.json();

      if (res.ok) {
        setIsSubmitting(false);
        setIsActivated(true);
        if (data.email) setVerifiedEmail(data.email);
        setTimeout(() => router.push('/auth/login'), 1800);
      } else {
        setIsSubmitting(false);
        setErrors({ form: data.error || 'Activation failed. The invitation may be invalid or expired.' });
      }
    } catch {
      setIsSubmitting(false);
      setErrors({ form: 'An error occurred connecting to the server.' });
    }
  };

  if (isActivated) {
    return (
      <div className="w-full max-w-[420px] mx-auto animate-fade-in text-center">
        <div className="w-12 h-12 rounded-full bg-[#D5F2E8] flex items-center justify-center text-[#0A735E] mx-auto mb-6">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">Account Activated!</h1>
        <p className="mt-2 text-sm text-gray-500">Your email ({verifiedEmail}) has been verified. Redirecting to login...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[420px] mx-auto">
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">Activate Your Account</h1>
      <p className="mt-1.5 text-sm text-gray-500">Set up your password to complete registration.</p>
      
      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1.5">Create Password</label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full pl-4 pr-12 py-2.5 rounded-lg border bg-gray-50 border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F]"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-xs font-medium text-gray-400 hover:text-gray-600 transition-colors"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {errors.password && <p className="text-xs text-red-500 mt-1">{errors.password}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1.5">Confirm Password</label>
          <div className="relative">
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full pl-4 pr-12 py-2.5 rounded-lg border bg-gray-50 border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F]"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-xs font-medium text-gray-400 hover:text-gray-600 transition-colors"
            >
              {showConfirmPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {errors.confirmPassword && <p className="text-xs text-red-500 mt-1">{errors.confirmPassword}</p>}
        </div>

        <button type="submit" disabled={isSubmitting} className="w-full bg-[#007B8F] text-white py-3 rounded-lg font-medium mt-4">
          {isSubmitting ? 'Verifying...' : 'Complete Setup & Login'}
        </button>

        {errors.form && <p className="text-xs font-medium text-red-500 pt-1">{errors.form}</p>}
      </form>
    </div>
  );
}

export default function ActivatePage() {
  return (
    <Suspense fallback={<div className="text-center p-4">Loading secure environment...</div>}>
      <ActivateContent />
    </Suspense>
  );
}