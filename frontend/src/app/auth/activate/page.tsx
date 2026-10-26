'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function ActivatePage() {
  const router = useRouter();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<{ password?: string; confirmPassword?: string; form?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isActivated, setIsActivated] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: { password?: string; confirmPassword?: string; form?: string } = {};

    if (!password) newErrors.password = 'Create password is required.';
    else if (password.length < 8) newErrors.password = 'Password must be at least 8 characters long.';

    if (!confirmPassword) newErrors.confirmPassword = 'Confirm password is required.';
    else if (password !== confirmPassword) newErrors.confirmPassword = 'Passwords do not match.';

    if (Object.keys(newErrors).length > 0) {
      newErrors.form = 'Please check the fields above and try again.';
      setErrors(newErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Using the read-only email from the form
        body: JSON.stringify({ email: 'student.24@uom.lk', password }), 
      });

      if (res.ok) {
        setIsSubmitting(false);
        setIsActivated(true);
        // Route to login after showing the success screen
        setTimeout(() => router.push('/auth/login'), 1800);
      } else {
        setIsSubmitting(false);
        setErrors({ form: 'Activation failed. The invitation may be invalid or expired.' });
      }
    } catch {
      setIsSubmitting(false);
      setErrors({ form: 'An error occurred connecting to the server.' });
    }
  };

  // --------------------------------------------------------------------------
  // SUCCESS VIEW: Rendered when activation is complete (Figma Image 3)
  // --------------------------------------------------------------------------
  if (isActivated) {
    return (
      <div className="w-full max-w-[420px] mx-auto animate-fade-in">
        {/* Subtle Minty Green Circle Icon */}
        <div className="w-12 h-12 rounded-full bg-[#D5F2E8] flex items-center justify-center text-[#0A735E] mb-6">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>

        {/* Heading */}
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">
          Account Activated!
        </h1>
        <p className="mt-2 text-sm text-gray-500 leading-relaxed">
          Your university email has been verified and your password is set. CampusCore is ready to sign you in.
        </p>

        {/* Secure Campus Access Notice Box */}
        <div className="mt-8 rounded-xl bg-[#DEF3F3] p-4">
          <p className="text-[10px] font-bold text-[#007B8F] tracking-widest uppercase mb-1">
            SECURE CAMPUS ACCESS
          </p>
          <p className="text-xs font-medium text-[#007B8F] leading-normal">
            Your dashboard and permissions depend on your assigned university role.
          </p>
        </div>

        {/* Progress Action Button */}
        <div className="mt-8">
          <div className="w-full bg-[#007B8F] text-white font-medium py-3 px-4 rounded-lg text-sm flex items-center justify-center gap-2 shadow-sm">
            <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
                clipRule="evenodd"
              />
            </svg>
            <span>Setup complete &bull; Signing you in</span>
          </div>
          <p className="text-center text-xs text-gray-400 mt-4">
            This is a prototype; live sign-in is handled by CampusCore.
          </p>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // FORM VIEW: Account Setup Form (Figma Image 2)
  // --------------------------------------------------------------------------
  return (
    <div className="w-full max-w-[420px] mx-auto">
      {/* Kicker */}
      <p className="text-[11px] font-bold tracking-widest text-[#007B8F] uppercase mb-1.5">
        CAMPUSCORE / SECURE ACCESS
      </p>

      {/* Main Heading */}
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">
        Activate Your Account
      </h1>
      <p className="mt-1.5 text-sm text-gray-500 leading-relaxed">
        Welcome to CampusCore. Please set up your password to complete your registration.
      </p>

      {/* Light Blue / Mint Badge */}
      <div className="mt-3">
        <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold tracking-wider text-[#007B8F] bg-[#DEF3F3] uppercase">
          ONE-TIME VERIFIED INVITATION
        </span>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        {/* Field 1: Read-Only University Email with Verified Badge */}
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1.5">
            University Email
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#007B8F]">
              {/* Lock Icon */}
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                />
              </svg>
            </div>
            <input
              type="email"
              readOnly
              value="student.24@uom.lk"
              className="w-full pl-10 pr-10 py-2.5 rounded-lg text-sm font-medium text-[#007B8F] bg-[#DEF3F3] border border-[#BBE4E4] cursor-default select-none focus:outline-none"
            />
            {/* Green Checkmark Icon */}
            <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-[#0A735E]">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            </div>
          </div>
        </div>

        {/* Field 2: Create Password */}
        <div>
          <label htmlFor="password" className="block text-xs font-semibold text-gray-700 mb-1.5">
            Create Password
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                />
              </svg>
            </div>
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((prev) => ({ ...prev, password: undefined, form: undefined }));
              }}
              placeholder="••••••••••••"
              className={`w-full pl-10 pr-10 py-2.5 rounded-lg text-sm text-gray-900 placeholder:text-gray-400 transition-all ${
                errors.password
                  ? 'bg-red-50/20 border border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500'
                  : 'bg-gray-50 border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F]'
              }`}
            />
            {/* Visibility Toggle */}
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88"
                  />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              )}
            </button>
          </div>
          {errors.password && (
            <p className="text-xs text-red-500 mt-1 font-medium">{errors.password}</p>
          )}
        </div>

        {/* Field 3: Confirm Password */}
        <div>
          <label htmlFor="confirm-password" className="block text-xs font-semibold text-gray-700 mb-1.5">
            Confirm Password
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                />
              </svg>
            </div>
            <input
              id="confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: undefined, form: undefined }));
              }}
              placeholder="••••••••••••"
              className={`w-full pl-10 pr-10 py-2.5 rounded-lg text-sm text-gray-900 placeholder:text-gray-400 transition-all ${
                errors.confirmPassword
                  ? 'bg-red-50/20 border border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500'
                  : 'bg-gray-50 border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F]'
              }`}
            />
            {/* Visibility Toggle */}
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
              aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
            >
              {showConfirmPassword ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88"
                  />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              )}
            </button>
          </div>
          {errors.confirmPassword && (
            <p className="text-xs text-red-500 mt-1 font-medium">{errors.confirmPassword}</p>
          )}
        </div>

        {/* Requirements Help Text */}
        <p className="text-xs text-gray-400 pt-0.5 leading-normal">
          Use at least 8 characters, including a mix of letters, numbers and symbols.
        </p>

        {/* Complete Setup & Login Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full group bg-[#007B8F] hover:bg-[#006878] active:bg-[#005a68] text-white font-medium py-3 px-4 rounded-lg flex items-center justify-center gap-2 transition-all disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-[#007B8F] focus:ring-offset-2"
          >
            <span>{isSubmitting ? 'Verifying...' : 'Complete Setup & Login'}</span>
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

        {errors.form && (
          <p className="text-xs font-medium text-red-500 pt-1">
            {errors.form}
          </p>
        )}
      </form>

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
        <span>Account setup is only available from your verified invitation link.</span>
      </div>
    </div>
  );
}