import { prisma } from "@/lib/prisma";

// Single source of truth for "is this session still valid", shared by /api/auth/validate and the SSE stream.
export async function isSessionUserValid(
  userId: string,
  sessionRole: string | undefined,
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, tenant: { select: { isDemo: true, expiresAt: true } } },
  });

  // Missing user or a role that changed in the DB since the token was issued.
  if (!user || user.role !== sessionRole) return false;

  // An expired demo is invalid even if the cleanup has not removed its rows yet.
  if (user.tenant.isDemo && (!user.tenant.expiresAt || user.tenant.expiresAt <= new Date())) {
    return false;
  }

  return true;
}
