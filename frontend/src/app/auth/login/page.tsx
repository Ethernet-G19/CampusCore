'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function LoginContent() {
  const router = useRouter();
  // useSearchParams is what triggers the need for a Suspense boundary in Next.js static builds
  const searchParams = useSearchParams();
  const message = searchParams.get('message');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });

      const data = await res.json();

      if (res.ok) {
        // Route directly to the protected dashboard on success
        router.push('/dashboard'); 
      } else {
        setIsSubmitting(false);
        setError(data.error || 'Invalid credentials');
      }
    } catch {
      setIsSubmitting(false);
      setError('An error occurred connecting to the server.');
    }
  };

  return (
    <div className="w-full max-w-[420px] mx-auto animate-fade-in">
      {/* Kicker */}
      <p className="text-[11px] font-bold tracking-widest text-[#007B8F] uppercase mb-1.5">
        CAMPUSCORE / SECURE ACCESS
      </p>

      <h1 className="text-3xl font-bold tracking-tight text-gray-900">
        Sign In
      </h1>
      <p className="mt-1.5 text-sm text-gray-500 leading-relaxed mb-6">
        Enter your university email and password to access your dashboard.
      </p>

      {message && (
        <div className="mb-4 p-3 bg-[#DEF3F3] text-[#007B8F] font-medium rounded-lg text-xs">
          {message}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1.5">
            University Email
          </label>
          <input
            type="email"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="admin@uom.lk"
            className="w-full px-4 py-2.5 rounded-lg text-sm bg-gray-50 border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F]"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1.5">
            Password
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full pl-4 pr-12 py-2.5 rounded-lg text-sm bg-gray-50 border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F]"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-xs font-medium text-gray-400 hover:text-gray-600 transition-colors"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-[#007B8F] hover:bg-[#006878] active:bg-[#005a68] text-white font-medium py-3 px-4 rounded-lg mt-2 transition-all disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-[#007B8F] focus:ring-offset-2"
        >
          {isSubmitting ? 'Authenticating...' : 'Sign In'}
        </button>

        {error && (
          <p className="text-xs font-medium text-red-500 text-center pt-2">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}

// Wrapping the component in Suspense resolves the Next.js production build error
export default function AuthenticationPage() {
  return (
    <Suspense fallback={<div className="text-center text-sm p-4 text-gray-500">Loading secure environment...</div>}>
      <LoginContent />
    </Suspense>
  );
}