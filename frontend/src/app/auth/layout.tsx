import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'CampusCore — University Portal',
  description: 'One secure space for academics, campus life, and the people who make it happen.',
};

/**
- CampusCore Logo Icon
- White box container with inner squares having a #007E9B 2.5px stroke.
 */
export function CampusCoreLogo() {
  return (
    <div className="w-9 h-9 rounded-xl bg-white shadow-sm flex items-center justify-center p-1.5 shrink-0">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-5 h-5"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="3.75" y="3.75" width="6.5" height="6.5" rx="1.75" stroke="#007E9B" strokeWidth="2.5" />
        <rect x="13.75" y="3.75" width="6.5" height="6.5" rx="1.75" stroke="#007E9B" strokeWidth="2.5" />
        <rect x="3.75" y="13.75" width="6.5" height="6.5" rx="1.75" stroke="#007E9B" strokeWidth="2.5" />
        <rect x="13.75" y="13.75" width="6.5" height="6.5" rx="1.75" stroke="#007E9B" strokeWidth="2.5" />
      </svg>
    </div>
  );
}

/**
- Campus Building Illustration
- Pixel-accurate vector representation matching Figma screenshots.
 */
export function CampusBuildingIllustration() {
  return (
    <svg
      viewBox="0 0 460 215"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full max-w-[480px] h-auto drop-shadow-sm select-none"
    >
      {/* --- BACKDROP CIRCLES BEHIND BUILDINGS --- */}
      <circle cx="118" cy="120" r="72" fill="#25475e" />
      <circle cx="400" cy="138" r="38" fill="#0e8ba1" />

      {/* --- SIDE BUILDINGS --- */}
      {/* Left Building */}
      <rect x="52" y="66" width="98" height="94" rx="8" fill="#a9dada" />
      <rect x="50" y="63" width="102" height="5" rx="2.5" fill="#8eccd2" />
      {/* Left Building Windows - Row 1 & 2 */}
      <g>
        <rect x="64" y="78" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="67" y="81" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="92" y="78" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="95" y="81" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="120" y="78" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="123" y="81" width="3" height="10" rx="1.5" fill="#9cd5db" />
      </g>
      <g>
        <rect x="64" y="106" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="67" y="109" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="92" y="106" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="95" y="109" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="120" y="106" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="123" y="109" width="3" height="10" rx="1.5" fill="#9cd5db" />
      </g>

      {/* Right Building */}
      <rect x="312" y="60" width="94" height="100" rx="8" fill="#afe0e0" />
      <rect x="310" y="57" width="98" height="5" rx="2.5" fill="#8eccd2" />
      {/* Right Building Windows - Row 1 & 2 */}
      <g>
        <rect x="324" y="72" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="327" y="75" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="351" y="72" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="354" y="75" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="378" y="72" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="381" y="75" width="3" height="10" rx="1.5" fill="#9cd5db" />
      </g>
      <g>
        <rect x="324" y="100" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="327" y="103" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="351" y="100" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="354" y="103" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="378" y="100" width="16" height="16" rx="3.5" fill="#5b9cb0" />
        <rect x="381" y="103" width="3" height="10" rx="1.5" fill="#9cd5db" />
      </g>

      {/* --- CENTER MAIN BUILDING --- */}
      <rect x="142" y="28" width="176" height="132" rx="4" fill="#c3e8e8" />
      <rect x="130" y="14" width="200" height="9" rx="3" fill="#7ac5cc" />
      <rect x="140" y="23" width="180" height="6" fill="#8eccd2" />

      {/* Center Windows - Row 1, 2, 3 */}
      <g>
        <rect x="156" y="40" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="159" y="43" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="187" y="40" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="190" y="43" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="218" y="40" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="221" y="43" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="249" y="40" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="252" y="43" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="280" y="40" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="283" y="43" width="3" height="10" rx="1.5" fill="#9cd5db" />
      </g>
      <g>
        <rect x="156" y="68" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="159" y="71" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="187" y="68" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="190" y="71" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="218" y="68" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="221" y="71" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="249" y="68" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="252" y="71" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="280" y="68" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="283" y="71" width="3" height="10" rx="1.5" fill="#9cd5db" />
      </g>
      <g>
        <rect x="156" y="96" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="159" y="99" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="187" y="96" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="190" y="99" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="249" y="96" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="252" y="99" width="3" height="10" rx="1.5" fill="#9cd5db" />
        <rect x="280" y="96" width="16" height="16" rx="3.5" fill="#5a9db1" />
        <rect x="283" y="99" width="3" height="10" rx="1.5" fill="#9cd5db" />
      </g>

      {/* Center Entrance Door */}
      <rect x="215" y="102" width="36" height="58" rx="5" fill="#2a7189" />
      <rect x="221" y="110" width="4" height="42" rx="2" fill="#94ccd1" />

      {/* --- FOUNDATION PLATFORM & GROUND --- */}
      <rect x="146" y="160" width="168" height="34" rx="4" fill="#26586c" />
      <line x1="32" y1="160" x2="428" y2="160" stroke="#26586c" strokeWidth="2.5" strokeLinecap="round" />
      <text x="230" y="180" textAnchor="middle" fill="#8aa6b1" fontSize="7.5" fontWeight="600" letterSpacing="1.2" className="uppercase font-sans">
        CONNECTED LEARNING • SHARED CAMPUS
      </text>

      {/* --- BUSHES --- */}
      <circle cx="78" cy="150" r="18" fill="#5ebbae" />
      <circle cx="98" cy="154" r="13" fill="#4fa89d" />
      <circle cx="388" cy="150" r="18" fill="#5ebbae" />
      <circle cx="406" cy="154" r="13" fill="#5ebbae" />

      {/* --- LAMP POSTS --- */}
      <line x1="126" y1="127" x2="126" y2="160" stroke="#dbf2f2" strokeWidth="2" strokeLinecap="round" />
      <circle cx="126" cy="124" r="5" fill="#dbf2f2" />
      <line x1="334" y1="127" x2="334" y2="160" stroke="#dbf2f2" strokeWidth="2" strokeLinecap="round" />
      <circle cx="334" cy="124" r="5" fill="#dbf2f2" />
    </svg>
  );
}

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#f8fafc] font-sans antialiased text-slate-800 selection:bg-[#007E9B] selection:text-white">
      {/* ========================================================= */}
      {/* LEFT PANEL: Branding, Illustration & Decorative Elements  */}
      {/* ========================================================= */}
      <header aria-label="CampusCore" className="relative w-full shrink-0 overflow-hidden px-7 pb-6 pt-12 lg:flex lg:min-h-screen lg:w-[55%] lg:flex-col lg:justify-between lg:bg-[#172942] lg:p-14">
        
        {/* --- THREE STRICTLY Z-0 BACKGROUND CIRCLES --- */}
        <div className="absolute hidden lg:block -top-16 -left-16 w-64 h-64 rounded-full bg-[#233e59] z-0 pointer-events-none" aria-hidden="true" />
        <div className="absolute hidden lg:block -top-12 -right-20 w-84 h-84 lg:w-96 lg:h-96 rounded-full bg-[#244b66] z-0 pointer-events-none" aria-hidden="true" />
        <div className="absolute hidden lg:block -bottom-20 -right-20 w-80 h-80 lg:w-88 lg:h-88 rounded-full bg-[#1b425b] z-0 pointer-events-none" aria-hidden="true" />

        {/* --- FOREGROUND CONTENT (z-10) --- */}
        <div className="relative z-10 flex flex-col gap-4 lg:gap-6">
          <div className="flex items-center gap-3">
            <CampusCoreLogo />
            <span className="text-2xl font-bold tracking-tight text-[#202b3c] lg:text-xl lg:text-white">
              CampusCore
            </span>
          </div>

          <div>
            <span className="inline-flex items-center rounded-full border border-transparent bg-[#ddf3f3] px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#005565] lg:border-cyan-700/20 lg:bg-[#254e62] lg:text-cyan-100">
              OFFICIAL UNIVERSITY PLATFORM
            </span>
            <p className="mt-2 text-sm text-slate-600 lg:hidden">For your campus community</p>
          </div>
        </div>

        {/* Central Building Illustration */}
        <div aria-hidden="true" className="relative z-10 my-8 hidden items-center justify-center lg:flex">
          <CampusBuildingIllustration />
        </div>

        {/* Bottom Copy & Members Badge */}
        <div className="relative z-10 hidden flex-col gap-6 lg:flex">
          <div className="space-y-2">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
              Your campus. All connected.
            </h2>
            <p className="text-sm sm:text-base text-slate-300 font-normal leading-relaxed max-w-md">
              One secure space for academics, campus life, and the people who make it happen.
            </p>
          </div>

          <div>
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#244960]/80 backdrop-blur-sm border border-cyan-800/30 text-xs font-medium text-slate-200 shadow-sm">
              <svg className="w-4 h-4 text-cyan-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              <span>For verified university members</span>
            </div>
          </div>
        </div>
      </header>

      {/* ========================================================= */}
      {/* RIGHT PANEL: Form Container & Footer                      */}
      {/* ========================================================= */}
      <main id="auth-main" className="relative flex w-full min-w-0 flex-1 flex-col justify-between px-4 pb-8 lg:min-h-screen lg:w-[45%] lg:bg-white lg:p-14">
        <div className="absolute right-0 top-0 hidden h-48 w-24 rounded-l-full bg-[#f0fafa] lg:block" aria-hidden="true" />

        <div className="relative z-10 mx-auto w-full max-w-[424px] rounded-3xl border border-[#e7eef2] bg-white px-5 py-6 shadow-[0_14px_32px_#1a304f14] sm:px-7 sm:py-8 lg:flex lg:flex-1 lg:flex-col lg:justify-center lg:rounded-none lg:border-0 lg:bg-transparent lg:px-0 lg:py-6 lg:shadow-none">
          {children}
        </div>

        <footer className="relative z-10 text-center pt-6">
          <p className="text-[11px] text-slate-600 font-normal tracking-normal">
            © 2026 CampusCore • University of Moratuwa
          </p>
        </footer>
      </main>
    </div>
  );
}