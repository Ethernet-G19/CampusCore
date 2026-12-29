import type { NoticeRole } from '@/types/notice-context';

export const workspaceRoleLabels: Record<NoticeRole, string> = {
  SYSTEM_ADMIN: 'System Administrator',
  FACULTY_ADMIN: 'Faculty Administrator',
  MAIN_REP: 'Main Representative',
  SUB_REP: 'Sub Representative',
  STUDENT: 'Student',
};

export function workspaceInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join('') || '?';
}

export function canAccessAcademicAdmin(role: NoticeRole | undefined): boolean {
  return role === 'SYSTEM_ADMIN';
}

export function canAccessOnboarding(role: NoticeRole | undefined): boolean {
  return role === 'SYSTEM_ADMIN' || role === 'FACULTY_ADMIN' || role === 'MAIN_REP';
}
