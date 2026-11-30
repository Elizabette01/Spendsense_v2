"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { LIMITS } from "@/lib/rate-limit";

import { logFailure, signedInWithinLimit } from "./guard";
import type { SettingsActionState } from "./state";

export type NotificationPreferencesState = SettingsActionState;

// A switch sends "on"/"true" when on; "off"/"false" or nothing when off
const choice = z
  .enum(["on", "true", "off", "false"])
  .optional()
  .transform((value) => value === "on" || value === "true");

const choicesSchema = z.object({
  monthlyUploadReminder: choice,
  spendingSpikeAlerts: choice,
  monthlySummary: choice,
});

function field(formData: FormData, name: string): unknown {
  return formData.get(name) ?? undefined;
}

/**
 * Settings → Notifications: store the three choices. Nothing is emailed yet;
 * the choices are kept for when sending is built.
 */
export async function saveNotificationPreferences(
  _prevState: NotificationPreferencesState,
  formData: FormData,
): Promise<NotificationPreferencesState> {
  const user = await signedInWithinLimit("settings-notifications", LIMITS.notificationPrefsUser);
  if ("error" in user) return { status: "error", message: user.error };

  const choices = choicesSchema.safeParse({
    monthlyUploadReminder: field(formData, "monthlyUploadReminder"),
    spendingSpikeAlerts: field(formData, "spendingSpikeAlerts"),
    monthlySummary: field(formData, "monthlySummary"),
  });
  if (!choices.success) {
    return { status: "error", message: "Couldn't save that choice. Please try again." };
  }

  try {
    // userId comes from the session, so only the signed-in user's row is touched
    await db.notificationPreference.upsert({
      where: { userId: user.userId },
      create: { userId: user.userId, ...choices.data },
      update: choices.data,
    });
  } catch (error) {
    logFailure("save notifications", error);
    return { status: "error", message: "Couldn't save that choice. Please try again." };
  }

  revalidatePath("/settings");
  return { status: "done" };
}
