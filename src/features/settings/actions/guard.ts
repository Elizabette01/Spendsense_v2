import "server-only";

import { auth } from "@/auth";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Steps 1 and 2 of every Settings action: who is asking (always from the
 * session, never the form) and whether they're within this action's limit.
 */
export async function signedInWithinLimit(
  name: string,
  limit: { limit: number; windowSeconds: number },
): Promise<{ userId: string } | { error: string }> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { error: "Please sign in again." };

  const result = await rateLimit(`${name}:user:${userId}`, limit);
  if (!result.allowed) return { error: "Too many attempts. Please try again later." };

  return { userId };
}

/** Log a failed write without any user data: the error's name only. */
export function logFailure(action: string, error: unknown): void {
  console.error(`[settings] ${action} failed:`, error instanceof Error ? error.name : "unknown error");
}
