export const SYSTEM_ADMIN_EMAILS = [
  'ouluon87@gmail.com',
  'ouluonit@gmail.com',
] as const;

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function isSystemAdminEmail(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return (SYSTEM_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export type AppRole = 'system_admin' | 'school_admin' | 'teacher';
export type AccountApprovalStatus = 'active' | 'pending' | 'disabled';
