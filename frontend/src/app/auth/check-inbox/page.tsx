import React from 'react';
import Link from 'next/link';

export default function CheckInboxPage() {
  return (
    <div className="w-full max-w-[420px] mx-auto">
      {/* Subtle Minty Green Circle Icon matching Figma */}
      <div className="w-12 h-12 rounded-full bg-[#D5F2E8] flex items-center justify-center text-[#0A735E] mb-6">
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
        </svg>
      </div>

      {/* Heading */}
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">
        Check your inbox
      </h1>

      {/* Subtitle */}
      <p className="mt-2 text-sm text-gray-500 leading-relaxed">
        If the university email is associated with an active CampusCore account, password reset instructions will arrive shortly.
      </p>

      {/* Light Mint/Cyan Information Box matching Figma */}
      <div className="mt-8 rounded-xl bg-[#DEF3F3] p-4">
        <p className="text-xs font-medium text-[#007B8F] leading-normal">
          Reset links are time-limited and can be used only once.
        </p>
      </div>

      {/* Return to Sign In Button */}
      <div className="mt-8">
        <Link
          href="/auth/login"
          className="w-full bg-[#007B8F] hover:bg-[#006878] active:bg-[#005a68] text-white font-medium py-3 px-4 rounded-lg text-sm text-center block transition-colors focus:outline-none focus:ring-2 focus:ring-[#007B8F] focus:ring-offset-2"
        >
          Return to Sign In
        </Link>
      </div>
    </div>
  );
}