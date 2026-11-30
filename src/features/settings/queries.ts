import "server-only";

import { db } from "@/lib/db";
import type { GoalValue } from "@/lib/financial-preferences/goals";
import { getSession } from "@/lib/session";

/** Which proof "delete" needs: the password, or typing the email (Google-only accounts). */
export type DeletionProof = "password" | "email";

export type NotificationChoices = {
  monthlyUploadReminder: boolean;
  spendingSpikeAlerts: boolean;
  monthlySummary: boolean;
};

export type SettingsData = {
  name: string;
  email: string;
  deletionProof: DeletionProof;
  /** Whole pounds, or null when not set. */
  monthlyIncomePounds: number | null;
  goal: GoalValue | null;
  notifications: NotificationChoices;
  importedCounts: { statements: number; transactions: number };
};

/** No saved row yet means every notification is off. */
export const NOTIFICATIONS_OFF: NotificationChoices = {
  monthlyUploadReminder: false,
  spendingSpikeAlerts: false,
  monthlySummary: false,
};

/**
 * Everything the Settings page shows, for the signed-in user only.
 * Null when signed out (the app layout redirects to /login).
 */
export async function getSettingsData(): Promise<SettingsData | null> {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return null;

  const [user, statements, transactions] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        email: true,
        // Only used to choose the proof below; the hash itself never leaves this function
        passwordHash: true,
        onboarding: { select: { monthlyIncomeMinor: true, goal: true } },
        notificationPreference: {
          select: { monthlyUploadReminder: true, spendingSpikeAlerts: true, monthlySummary: true },
        },
      },
    }),
    db.statement.count({ where: { userId } }),
    db.transaction.count({ where: { userId } }),
  ]);
  if (!user) return null;

  const incomeMinor = user.onboarding?.monthlyIncomeMinor ?? null;

  return {
    name: user.name ?? "",
    email: user.email ?? "",
    deletionProof: user.passwordHash ? "password" : "email",
    // Stored in pence; onboarding and Settings only ever save whole pounds
    monthlyIncomePounds: incomeMinor === null ? null : Math.round(incomeMinor / 100),
    goal: user.onboarding?.goal ?? null,
    notifications: user.notificationPreference ?? NOTIFICATIONS_OFF,
    importedCounts: { statements, transactions },
  };
}
