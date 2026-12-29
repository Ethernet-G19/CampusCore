'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import LogoutButton from '@/components/layout/LogoutButton';
import { getNoticeContext } from '@/services/noticeService';
import type { NoticeContext } from '@/types/notice-context';
import { canAccessAcademicAdmin, canAccessOnboarding, workspaceInitials, workspaceRoleLabels } from '@/lib/workspace';

const IdentityContext = createContext<NoticeContext | null>(null);

export function useWorkspaceIdentity() {
  return useContext(IdentityContext);
}

type Destination = { label: string; icon: string; href?: string };

const workspace: Destination[] = [
  { label: 'Home', icon: 'home', href: '/dashboard' },
  { label: 'Noticeboard', icon: 'book', href: '/dashboard/notices' },
  { label: 'Calendar', icon: 'calendar', href: '/dashboard/calendar' },
];

const utilities: Destination[] = [
  { label: 'Study Resources', icon: 'book' },
  { label: 'Lost & Found', icon: 'search' },
  { label: 'Facility Booking', icon: 'calendar', href: '/dashboard/bookings' },
  { label: 'Free Slot Matcher', icon: 'clock', href: '/dashboard/slot-matcher' },
];

function NavigationGroup({
  title, items, pathname, close,
}: {
  title: string;
  items: Destination[];
  pathname: string;
  close: (href: string) => void;
}) {
  return (
    <div className="border-t border-[#E8EEF2] px-4 py-4 first:border-t-0">
      <h2 className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#728496]">{title}</h2>
      <nav aria-label={title} className="space-y-1">
        {items.map((item) => {
          const active = Boolean(item.href && pathname === item.href);
          const content = <>
            {active && <span aria-hidden="true" className="absolute bottom-1.5 left-0 top-1.5 w-1 rounded bg-[#007E9B]" />}
            <Image src={`/shell-icons/${item.icon}.svg`} width={20} height={20} alt="" />
            <span className="flex-1">{item.label}</span>
            {!item.href && <span className="text-[10px] font-normal text-slate-400">Planned</span>}
          </>;
          const classes = `relative flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-[13px] transition-colors ${active
            ? 'bg-[#DDF3F3] font-semibold text-[#006F8B]'
            : item.href ? 'font-medium text-[#202B3C] hover:bg-slate-50' : 'cursor-default text-slate-500'}`;
          return item.href ? (
            <Link key={item.label} href={item.href} aria-current={active ? 'page' : undefined}
              onClick={() => close(item.href!)} className={classes}>
              {content}
            </Link>
          ) : (
            <div key={item.label} aria-disabled="true" className={classes}>{content}</div>
          );
        })}
      </nav>
    </div>
  );
}

export default function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [identity, setIdentity] = useState<NoticeContext | null>(null);
  const [identityError, setIdentityError] = useState(false);
  const [identityReload, setIdentityReload] = useState(0);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const navigationFocusPending = useRef(false);

  function navigate(href: string) {
    setMobileOpen(false);
    if (!mobileOpen) return;
    if (href === pathname) menuButton.current?.focus();
    else navigationFocusPending.current = true;
  }

  useEffect(() => {
    let active = true;
    setIdentity(null); setIdentityError(false);
    getNoticeContext().then((value) => { if (active) setIdentity(value); })
      .catch(() => { if (active) setIdentityError(true); });
    return () => { active = false; };
  }, [identityReload]);

  useEffect(() => {
    setMobileOpen(false);
    if (!navigationFocusPending.current) return;
    navigationFocusPending.current = false;
    const frame = requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const resetNavigation = () => {
      setMobileOpen(false);
      if (sidebar.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true });
    };
    desktop.addEventListener('change', resetNavigation);
    return () => desktop.removeEventListener('change', resetNavigation);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    closeButton.current?.focus();
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMobileOpen(false); menuButton.current?.focus(); }
      if (event.key !== 'Tab') return;
      const focusable = sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [mobileOpen]);

  return (
    <IdentityContext.Provider value={identity}>
      <div className="min-h-screen bg-[#F8FAFC] text-[#202B3C]">
        <a href="#workspace-main" className="sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-white focus:p-3 focus:not-sr-only">Skip to main content</a>
        {mobileOpen && <button type="button" aria-label="Close navigation menu" onClick={() => { setMobileOpen(false); menuButton.current?.focus(); }}
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" />}
        <aside ref={sidebar} id="workspace-sidebar" aria-label="CampusCore navigation" role={mobileOpen ? 'dialog' : undefined} aria-modal={mobileOpen ? true : undefined} className={`fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col overflow-y-auto border-r border-[#E8EEF2] bg-white transition-transform duration-200 lg:visible lg:translate-x-0 ${mobileOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}>
          <div className="flex min-h-[91px] items-center gap-3 px-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DDF3F3]">
              <Image src="/shell-icons/grid.svg" alt="" width={22} height={22} />
            </div>
            <div className="min-w-0">
              <Link href="/dashboard" onClick={() => navigate('/dashboard')} className="text-xl font-bold tracking-tight">Campus<span className="text-[#007E9B]">Core</span></Link>
              <p className="text-[11px] text-[#728496]">University workspace</p>
            </div>
            <button ref={closeButton} type="button" onClick={() => { setMobileOpen(false); menuButton.current?.focus(); }} aria-label="Close menu" className="ml-auto rounded-lg p-2 text-slate-500 lg:hidden">×</button>
          </div>
          <NavigationGroup title="Workspace" items={identity && ['FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'].includes(identity.role)
              ? [...workspace, { label: 'Financial Ledger', icon: 'wallet', href: '/dashboard/ledger' }]
              : workspace} pathname={pathname} close={navigate} />
          {canAccessOnboarding(identity?.role) && (
            <NavigationGroup title="Governance" items={[{ label: 'Onboarding & Reps', icon: 'shield', href: '/dashboard/onboarding' }]} pathname={pathname} close={navigate} />
          )}
          <NavigationGroup title="Campus Utilities" items={utilities} pathname={pathname} close={navigate} />
          <div className="border-t border-[#E8EEF2] px-4 py-4">
            <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#728496]">Admin Hub</p>
            {canAccessAcademicAdmin(identity?.role) ? (
              <Link href="/admin/academic" onClick={() => navigate('/admin/academic')} className="flex min-h-11 items-center gap-3 rounded-xl px-4 py-3 text-[13px] font-medium text-[#202B3C] hover:bg-slate-50">
                <Image src="/shell-icons/shield.svg" width={20} height={20} alt="" />Academic administration
              </Link>
            ) : <div className="flex items-start gap-3 rounded-xl bg-[#F3F6FA] p-4 text-xs text-[#728496]">
              <Image src="/shell-icons/shield.svg" width={20} height={20} alt="" className="shrink-0" />
              <span><span className="block font-semibold">Role-based access</span><span className="mt-1 block text-[11px]">Admin tools appear when authorized.</span></span>
            </div>}
          </div>
          <div className="mt-auto border-t border-[#E8EEF2] px-6 py-5">
            <div aria-disabled="true" className="mb-3 flex items-center gap-3 text-xs text-[#728496]">
              <Image src="/shell-icons/settings.svg" width={20} height={20} alt="" />Settings <span className="ml-auto text-[10px]">Planned</span>
            </div>
            <div className="flex items-center gap-3"><Image src="/shell-icons/logout.svg" width={20} height={20} alt="" /><LogoutButton /></div>
          </div>
        </aside>

        <div className="min-w-0 lg:pl-[280px]">
          <header className="sticky top-0 z-30 flex min-h-[92px] items-center justify-between gap-4 border-b border-[#E8EEF2] bg-white px-4 py-4 sm:px-8 lg:px-10">
            <button ref={menuButton} type="button" aria-label="Open navigation menu" aria-controls="workspace-sidebar" aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)} className="rounded-xl border border-slate-200 px-3 py-2 text-lg lg:hidden">☰</button>
            <div aria-label="Global search is planned, not yet available" className="hidden min-h-[51px] max-w-[590px] flex-1 items-center gap-3 rounded-2xl bg-[#F8FAFC] px-4 text-sm text-[#728496] sm:flex">
              <Image src="/shell-icons/headerSearch.svg" alt="" width={21} height={21}/>
              <span>Search will be available soon</span>
            </div>
            <div className="flex min-w-0 items-center gap-3">
              {identity ? <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#E8EEF2] bg-white px-3 py-2">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DDF3F3] text-xs font-bold text-[#006F8B]">{workspaceInitials(identity.displayName)}</span>
                <div className="min-w-0"><p className="max-w-40 truncate text-xs font-semibold sm:max-w-56">{identity.displayName}</p><p className="text-[10px] font-bold uppercase tracking-wider text-[#007E9B]">{workspaceRoleLabels[identity.role]}</p></div>
              </div> : identityError ? <button type="button" onClick={() => setIdentityReload((value) => value + 1)} className="text-xs font-semibold text-cyan-800 underline">Retry profile</button>
                : <span role="status" className="text-xs text-slate-500">Loading profile…</span>}
            </div>
          </header>
          <main ref={main} id="workspace-main" tabIndex={-1} className="min-w-0 px-4 py-7 sm:px-8 sm:py-9 lg:px-10">
            {children}
          </main>
        </div>
      </div>
    </IdentityContext.Provider>
  );
}
