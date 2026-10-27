'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function ForgotPasswordPage() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!email.trim()) {
      setError('Official university email is required.');
      return;
    }

    if (!email.includes('@') || !email.includes('.')) {
      setError('Please enter a valid university email address (e.g. name@uom.lk).');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    // Simulate sending reset email and route to inbox check
    setTimeout(() => {
      setIsSubmitting(false);
      router.push('/auth/check-inbox');
    }, 600);
  };

  return (
    <div className="w-full max-w-[420px] mx-auto">
      {/* Kicker */}
      <p className="text-[11px] font-bold tracking-widest text-[#007B8F] uppercase mb-1.5">
        CAMPUSCORE / SECURE ACCESS
      </p>

      {/* Main Heading */}
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">
        Forgot Password?
      </h1>

      {/* Dynamic Subtitle */}
      {error ? (
        <p className="mt-1.5 text-sm font-medium text-red-500">
          Please enter your official university email.
        </p>
      ) : (
        <p className="mt-1.5 text-sm text-gray-500 leading-relaxed">
          Enter your official university email. If your account exists, we&apos;ll send a secure password reset link.
        </p>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-4">
        <div>
          <label htmlFor="email" className="block text-xs font-semibold text-gray-700 mb-1.5">
            University Email
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75"
                />
              </svg>
            </div>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder="name@uom.lk"
              className={`w-full pl-10 pr-4 py-2.5 rounded-lg text-sm text-gray-900 placeholder:text-gray-400 transition-all ${
                error
                  ? 'bg-red-50/20 border border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500'
                  : 'bg-gray-50 border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F]'
              }`}
            />
          </div>
          {error && (
            <p className="text-xs text-red-500 mt-1 font-medium">{error}</p>
          )}
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full group bg-[#007B8F] hover:bg-[#006878] active:bg-[#005a68] text-white font-medium py-3 px-4 rounded-lg flex items-center justify-center gap-2 transition-all disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-[#007B8F] focus:ring-offset-2"
          >
            <span>{isSubmitting ? 'Sending Link...' : 'Send Reset Link'}</span>
            <svg
              className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
            </svg>
          </button>
        </div>

        {error && (
          <p className="text-xs font-medium text-red-500 pt-1">
            Please check the field above and try again.
          </p>
        )}
      </form>

      {/* Back to Sign In Link */}
      <div className="mt-6 text-center">
        <Link
          href="/auth/login"
          className="text-xs font-semibold text-[#007B8F] hover:underline inline-flex items-center gap-1.5"
        >
          <span>&larr;</span> Back to Sign In
        </Link>
      </div>

      {/* Bottom Verification Trust Badge */}
      <div className="mt-10 pt-6 border-t border-gray-100 flex items-center gap-2 text-xs text-gray-500">
        <svg className="w-4 h-4 text-[#007B8F] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
          />
        </svg>
        <span>CampusCore is available to verified university members only.</span>
      </div>
    </div>
  );
}