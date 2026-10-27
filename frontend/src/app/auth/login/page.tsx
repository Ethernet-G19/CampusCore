'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ form?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('logout') === 'unconfirmed') {
      setErrors({ form: 'Signed out on this device. Server session revocation could not be confirmed.' });
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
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
        setErrors({ form: data.error || 'Login failed.' }); 
        setIsSubmitting(false);
      }
    } catch {
      setErrors({ form: 'Authentication service unavailable' });
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-[420px] mx-auto animate-fade-in">
      <div className="mb-8">
        <p className="text-xs font-bold tracking-widest text-[#007B8F] uppercase mb-2">CampusCore / Secure Access</p>
        <h1 className="text-4xl font-bold tracking-tight text-gray-900">Sign In</h1>
        <p className="mt-3 text-gray-500">Enter your university email and password to access your dashboard.</p>
      </div>
      
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">University Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-4 py-3 rounded-lg border bg-[#F3F6F8] border-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007B8F]/20 focus:border-[#007B8F] transition-colors"
            placeholder="email@university.edu"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1.5">Password</label>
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
        </div>

        <button 
          type="submit" 
          disabled={isSubmitting} 
          className="w-full bg-[#007B8F] hover:bg-[#006677] text-white py-3.5 rounded-lg font-medium mt-2 transition-colors disabled:opacity-70"
        >
          {isSubmitting ? 'Signing in...' : 'Sign In'}
        </button>

        {errors.form && (
          <p className="text-sm font-medium text-red-500 text-center pt-3">{errors.form}</p>
        )}
      </form>
    </div>
  );
}