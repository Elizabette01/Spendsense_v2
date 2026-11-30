"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { checkDeletionProof, type DeletionProofField } from "@/lib/deletion-proof";
import { LIMITS, rateLimit } from "@/lib/rate-limit";

export type DeleteImportedDataState =
  | { status: "idle" }
  | {
      status: "error";
      message: string;
      fieldErrors?: Partial<Record<DeletionProofField, string[]>>;
    }
  | { status: "done"; statementsDeleted: number; transactionsDeleted: number };

/**
 * Settings → Danger zone → "Delete all imported data".
 *
 * Deletes every statement the user imported; their transactions go with them
 * (the database cascades the delete). Everything else is kept on purpose:
 * merchant rules (category corrections and remembered AI answers), recurring
 * dismissals, onboarding answers, notification choices and the account.
 * Re-importing the same file later reuses those remembered categories.
 */
export async function deleteImportedData(
  _prevState: DeleteImportedDataState,
  formData: FormData,
): Promise<DeleteImportedDataState> {
  // 1. Must be signed in; the user always comes from the session
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { status: "error", message: "Please sign in again." };

  // 2. Rate limit per user (also slows down password guessing)
  const limit = await rateLimit(`deleteimported:user:${userId}`, LIMITS.deleteImportedDataUser);
  if (!limit.allowed) {
    return { status: "error", message: "Too many attempts. Please try again in an hour." };
  }

  // 3. Proof: the database decides whether this user gives a password or their email
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, passwordHash: true },
  });
  if (!user?.email) return { status: "error", message: "Please sign in again." };

  const proof = await checkDeletionProof({ email: user.email, passwordHash: user.passwordHash }, formData);
  if (!proof.ok) {
    return {
      status: "error",
      message: "Please check the highlighted field.",
      fieldErrors: { [proof.field]: [proof.message] },
    };
  }

  // 4. Count, then delete, in one database transaction so the numbers match
  //    exactly what was removed. The userId filter means only this user's rows.
  let result: { statementsDeleted: number; transactionsDeleted: number };
  try {
    result = await db.$transaction(async (tx) => {
      const transactionsDeleted = await tx.transaction.count({ where: { userId } });
      const { count: statementsDeleted } = await tx.statement.deleteMany({ where: { userId } });
      return { statementsDeleted, transactionsDeleted };
    });
  } catch (error) {
    console.error("[imports] delete all failed:", error instanceof Error ? error.name : "unknown error");
    return { status: "error", message: "Something went wrong. Please try again." };
  }

  // 5. Refresh every view that showed imported data
  revalidatePath("/imports");
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  revalidatePath("/recurring");
  revalidatePath("/settings");

  return { status: "done", ...result };
}
