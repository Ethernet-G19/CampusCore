'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

type ScreenView = 'signin' | 'forgot-password' | 'activated';

export default function AuthenticationPage() {
  // 1. Initialize Navigation Hooks
  const router = useRouter();
  const searchParams = useSearchParams();

  // 2. JWT Capture Logic
  useEffect(() => {
    const token = searchParams.get('token');

    if (token) {
      // Instantly hide the token from the browser address bar
      window.history.replaceState(null, '', '/auth/login');
      
      // Send the token to our secure server route
      fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      }).then((res) => {
        if (res.ok) {
          router.push('/dashboard');
        }
      });
    }
  }, [searchParams, router]);

  const [view, setView] = useState<ScreenView>('signin');

  // Sign-in Form States
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ identifier?: string; password?: string }>({});

  // Forgot Password Form States
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState<string | undefined>();
  const [resetSuccess, setResetSuccess] = useState(false);

  // Sign-in Validation Handler
// Sign-in Validation Handler
  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors: { identifier?: string; password?: string } = {};

    if (!identifier.trim()) {
      validationErrors.identifier = 'University email or index number is required.';
    }
    if (!password) {
      validationErrors.password = 'Password is required.';
    }

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});

    try {
      // Execute a real authentication request instead of just changing screens
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });

      if (res.ok) {
        // Secure cookie is set by the API; safe to route to the protected dashboard
        router.push('/dashboard');
      } else {
        setErrors({ identifier: 'Invalid credentials. Please try again.' });
      }
    } catch {
      setErrors({ identifier: 'An error occurred connecting to the server.' });
    }
  };
  // Forgot Password Validation Handler
  const handleResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) {
      setResetError('University email is required.');
      return;
    }
    setResetError(undefined);
    setResetSuccess(true);
  };

  return (
    <div className="w-full">
      {/* ========================================================= */}
      {/* VIEW 1: SIGN IN ("Welcome Back")                          */}
      {/* ========================================================= */}
      {view === 'signin' && (
        <div className="space-y-6">
          {/* Header */}
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-[#007B8F] tracking-wider uppercase">
              CAMPUSCORE / SECURE ACCESS
            </span>
            <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              Welcome Back
            </h2>
            <p className="text-xs text-slate-500 font-normal">
              Sign in to your CampusCore workspace.
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSignInSubmit} className="space-y-4" noValidate>
            {/* Field 1: Email or Index Number */}
            <div>
              <label
                htmlFor="identifier"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                University Email or Index Number
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.75"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                    />
                  </svg>
                </span>
                <input
                  id="identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (errors.identifier) {
                      setErrors((prev) => ({ ...prev, identifier: undefined }));
                    }
                  }}
                  placeholder="name@uom.lk or index number"
                  className={`w-full pl-10 pr-4 py-2.5 bg-[#f8fafc] border rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all ${
                    errors.identifier
                      ? 'border-red-500 focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-red-50/10'
                      : 'border-slate-200 focus:border-[#007B8F] focus:ring-2 focus:ring-[#007B8F]/20'
                  }`}
                />
              </div>
              {errors.identifier && (
                <p className="mt-1.5 text-xs text-red-500 font-medium flex items-center gap-1">
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                    <path
                      fillRule="evenodd"
                      d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                      clipRule="evenodd"
                    />
                  </svg>
                  {errors.identifier}
                </p>
              )}
            </div>

            {/* Field 2: Password */}
            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="1.75"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0110 0v4" />
                  </svg>
                </span>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) {
                      setErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  placeholder="••••••••••••"
                  className={`w-full pl-10 pr-10 py-2.5 bg-[#f8fafc] border rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all ${
                    errors.password
                      ? 'border-red-500 focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-red-50/10'
                      : 'border-slate-200 focus:border-[#007B8F] focus:ring-2 focus:ring-[#007B8F]/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1.5 text-xs text-red-500 font-medium flex items-center gap-1">
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                    <path
                      fillRule="evenodd"
                      d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                      clipRule="evenodd"
                    />
                  </svg>
                  {errors.password}
                </p>
              )}
            </div>

            {/* Forgot Password Link */}
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={() => setView('forgot-password')}
                className="text-xs font-semibold text-[#007B8F] hover:underline hover:text-[#006070] transition-colors"
              >
                Forgot Password?
              </button>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-[#007B8F] hover:bg-[#006a7b] active:bg-[#005a69] text-white text-sm font-semibold rounded-xl shadow-sm flex items-center justify-between transition-all group mt-2"
            >
              <span>Sign In</span>
              <svg
                className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2.25"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </form>

          {/* Divider */}
          <div className="border-t border-slate-100 pt-5">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <svg
                className="w-4 h-4 text-[#007B8F] shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                />
              </svg>
              <span>CampusCore is available to verified university members only.</span>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 2: FORGOT PASSWORD                                   */}
      {/* ========================================================= */}
      {view === 'forgot-password' && (
        <div className="space-y-6">
          <div className="space-y-2">
  <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
    Forgot Password?
  </h2>
  <p className="text-xs text-slate-500 leading-relaxed font-normal">
    Enter your official university email. If your account exists, we&apos;ll
    send a secure password reset link.
  </p>
</div>

          {resetSuccess ? (
            <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs space-y-2">
              <p className="font-semibold">Reset instructions dispatched!</p>
              <p>Check your university inbox for verification steps.</p>
              <button
                type="button"
                onClick={() => {
                  setResetSuccess(false);
                  setView('signin');
                }}
                className="text-[#007B8F] font-semibold underline mt-2 block"
              >
                Return to Sign In
              </button>
            </div>
          ) : (
            <form onSubmit={handleResetSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="reset-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  University Email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  value={resetEmail}
                  onChange={(e) => {
                    setResetEmail(e.target.value);
                    if (resetError) setResetError(undefined);
                  }}
                  placeholder="name@uom.lk"
                  className={`w-full px-4 py-2.5 bg-[#f8fafc] border rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all ${
                    resetError
                      ? 'border-red-500 focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-red-50/10'
                      : 'border-slate-200 focus:border-[#007B8F] focus:ring-2 focus:ring-[#007B8F]/20'
                  }`}
                />
                {resetError && (
                  <p className="mt-1.5 text-xs text-red-500 font-medium flex items-center gap-1">
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                      <path
                        fillRule="evenodd"
                        d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                        clipRule="evenodd"
                      />
                    </svg>
                    {resetError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-[#007B8F] hover:bg-[#006a7b] active:bg-[#005a69] text-white text-sm font-semibold rounded-xl shadow-sm text-center transition-all"
              >
                Send Reset Link
              </button>

              <p className="text-[11px] text-slate-400 text-center font-normal pt-1">
                A recovery email can only be sent to a verified university account.
              </p>
            </form>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                setResetError(undefined);
                setView('signin');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007B8F] hover:underline transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              <span>Back to Sign In</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 3: ACCOUNT ACTIVATED                                 */}
      {/* ========================================================= */}
      {view === 'activated' && (
        <div className="text-center space-y-6">
          {/* Mint Circular Success Badge */}
          <div className="w-12 h-12 rounded-full bg-[#dcfce7] text-[#059669] flex items-center justify-center mx-auto shadow-sm">
            <svg
              className="w-6 h-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>

          {/* Heading & Subtitle */}
          <div className="space-y-2">
            <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              Account Activated!
            </h2>
            <p className="text-xs text-slate-500 font-normal leading-relaxed max-w-xs mx-auto">
              Your university email has been verified and your password is set.
              CampusCore is ready to sign you in.
            </p>
          </div>

          {/* Secure Access Banner */}
          <div className="bg-[#e6f7f8] rounded-xl p-4 text-left border border-[#bcecf1]/50 space-y-1">
            <span className="text-[10px] font-bold text-[#007B8F] tracking-wider uppercase block">
              SECURE CAMPUS ACCESS
            </span>
            <p className="text-xs text-slate-700 font-medium leading-normal">
              Your dashboard and permissions depend on your assigned university
              role.
            </p>
          </div>

          {/* Active Status Button */}
          <button
            type="button"
            onClick={() => setView('signin')}
            className="w-full py-2.5 px-4 bg-[#007B8F] hover:bg-[#006a7b] text-white text-sm font-semibold rounded-xl shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <span>Setup complete • Signing you in</span>
          </button>

          <p className="text-[11px] text-slate-400 font-normal">
            This is a prototype; live sign-in is handled by CampusCore.
          </p>
        </div>
      )}
    </div>
  );
}