import "server-only";

import { z } from "zod";

import { verifyPassword } from "@/lib/password";
import { PASSWORD_MAX_LENGTH, countCharacters, normalizePassword } from "@/lib/password-rules";

/*
 * The proof a user gives before deleting something permanent:
 *   - an account with a password types that password
 *   - a Google-only account (no password) types its email address exactly
 *
 * The database decides which one applies (does this user have a password
 * hash?), never the form. Otherwise someone could claim to be a "Google user"
 * and skip the password. These rules match Delete account's
 * (features/auth/actions/delete-account.ts).
 */

export type DeletionProofField = "password" | "confirmEmail";

export type DeletionProofResult =
  | { ok: true }
  | { ok: false; field: DeletionProofField; message: string };

const passwordSchema = z
  .string()
  .min(1)
  .refine((value) => countCharacters(normalizePassword(value)) <= PASSWORD_MAX_LENGTH);

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => value.normalize("NFKC"))
  .pipe(z.email().max(254));

export async function checkDeletionProof(
  user: { email: string; passwordHash: string | null },
  formData: FormData,
): Promise<DeletionProofResult> {
  if (user.passwordHash) {
    const password = passwordSchema.safeParse(formData.get("password"));
    if (!password.success || !(await verifyPassword(user.passwordHash, password.data))) {
      return { ok: false, field: "password", message: "Your password is incorrect." };
    }
    return { ok: true };
  }

  const confirmEmail = emailSchema.safeParse(formData.get("confirmEmail"));
  const accountEmail = user.email.toLowerCase().normalize("NFKC");
  if (!confirmEmail.success || confirmEmail.data !== accountEmail) {
    return { ok: false, field: "confirmEmail", message: "This doesn't match your account email." };
  }
  return { ok: true };
}
