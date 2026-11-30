"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { LIMITS } from "@/lib/rate-limit";

import { logFailure, signedInWithinLimit } from "./guard";
import { NAME_MAX_LENGTH, type SettingsActionState } from "./state";

export type ProfileState = SettingsActionState<"name">;

const nameSchema = z
  .string("Enter your name.")
  .trim()
  .min(1, "Enter your name.")
  .max(NAME_MAX_LENGTH, `Use ${NAME_MAX_LENGTH} characters or fewer.`)
  // Control characters (line breaks, tabs, null bytes…) have no place in a name
  .refine((value) => !/\p{Cc}/u.test(value), "Use letters, spaces and punctuation only.");

/** Settings → Profile: change the display name. The email can't be changed here. */
export async function updateProfileName(
  _prevState: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const user = await signedInWithinLimit("settings-profile", LIMITS.updateProfileUser);
  if ("error" in user) return { status: "error", message: user.error };

  const name = nameSchema.safeParse(formData.get("name") ?? undefined);
  if (!name.success) {
    return {
      status: "error",
      message: "Please check the highlighted field.",
      fieldErrors: { name: [name.error.issues[0]?.message ?? "Enter your name."] },
    };
  }

  try {
    await db.user.update({ where: { id: user.userId }, data: { name: name.data } });
  } catch (error) {
    logFailure("update name", error);
    return { status: "error", message: "Something went wrong. Please try again." };
  }

  // The name is in the sidebar on every signed-in page, so refresh them all.
  // The session picks the new name up from the database (see the jwt callback).
  revalidatePath("/", "layout");
  return { status: "done" };
}
