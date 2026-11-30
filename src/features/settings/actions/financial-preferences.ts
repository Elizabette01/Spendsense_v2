"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/lib/db";
import { goalSchema, monthlyIncomeSchema } from "@/lib/financial-preferences/schemas";
import { LIMITS } from "@/lib/rate-limit";

import { logFailure, signedInWithinLimit } from "./guard";
import type { SettingsActionState } from "./state";

export type FinancialPreferencesState = SettingsActionState<"monthlyIncome" | "goal">;

function text(formData: FormData, field: string): string {
  const value = formData.get(field);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Settings → Financial preferences: monthly income (whole pounds) and goal.
 *
 * They're the same answers onboarding collects, stored on the same
 * `Onboarding` row. Only those two fields are ever written here:
 * `completedAt` and `skippedAt` are never touched, so saving from Settings
 * can't change whether someone is "still in onboarding".
 */
export async function saveFinancialPreferences(
  _prevState: FinancialPreferencesState,
  formData: FormData,
): Promise<FinancialPreferencesState> {
  const user = await signedInWithinLimit("settings-financial", LIMITS.financialPrefsUser);
  if ("error" in user) return { status: "error", message: user.error };

  // Empty means "not set" (null). Otherwise the same rules as onboarding.
  const rawIncome = text(formData, "monthlyIncome");
  const income = rawIncome === "" ? null : monthlyIncomeSchema.safeParse(rawIncome);
  const rawGoal = text(formData, "goal");
  const goal = rawGoal === "" ? null : goalSchema.safeParse(rawGoal);

  const fieldErrors: NonNullable<Extract<FinancialPreferencesState, { status: "error" }>["fieldErrors"]> = {};
  if (income && !income.success) {
    fieldErrors.monthlyIncome = [income.error.issues[0]?.message ?? "Enter your monthly income in pounds."];
  }
  if (goal && !goal.success) fieldErrors.goal = ["Choose one of the goals, or Not set."];
  if (fieldErrors.monthlyIncome || fieldErrors.goal) {
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors };
  }

  const fields = {
    monthlyIncomeMinor: income?.success ? income.data : null,
    goal: goal?.success ? goal.data : null,
  };

  try {
    // One row per user (userId is unique): update it, or create it the first time
    await db.onboarding.upsert({
      where: { userId: user.userId },
      create: { userId: user.userId, ...fields },
      update: fields,
    });
  } catch (error) {
    logFailure("save financial preferences", error);
    return { status: "error", message: "Something went wrong. Please try again." };
  }

  revalidatePath("/settings");
  revalidatePath("/dashboard");
  return { status: "done" };
}
