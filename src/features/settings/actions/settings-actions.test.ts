import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveFinancialPreferences } from "./financial-preferences";
import { saveNotificationPreferences } from "./notification-preferences";
import { updateProfileName } from "./update-profile";

type Upsert = { where: { userId: string }; create: Record<string, unknown>; update: Record<string, unknown> };

const fake = vi.hoisted(() => ({
  userId: "user-1" as string | null,
  allowed: true,
  failWrites: false,
  rateKeys: [] as string[],
  userUpdates: [] as { where: { id: string }; data: Record<string, unknown> }[],
  onboardingUpserts: [] as Upsert[],
  notificationUpserts: [] as Upsert[],
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => {
    fake.revalidated.push(path);
  },
}));

vi.mock("@/auth", () => ({
  auth: async () => (fake.userId ? { user: { id: fake.userId } } : null),
}));

vi.mock("@/lib/rate-limit", () => ({
  LIMITS: {
    updateProfileUser: { limit: 20, windowSeconds: 3600 },
    financialPrefsUser: { limit: 30, windowSeconds: 3600 },
    notificationPrefsUser: { limit: 60, windowSeconds: 3600 },
  },
  rateLimit: async (key: string) => {
    fake.rateKeys.push(key);
    return { allowed: fake.allowed, remaining: 0, resetAt: new Date() };
  },
}));

function write<T>(list: T[]) {
  return async (args: T) => {
    if (fake.failWrites) throw new TypeError("database down");
    list.push(args);
  };
}

vi.mock("@/lib/db", () => ({
  db: {
    user: { update: write(fake.userUpdates) },
    onboarding: { upsert: write(fake.onboardingUpserts) },
    notificationPreference: { upsert: write(fake.notificationUpserts) },
  },
}));

const IDLE = { status: "idle" } as const;

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function nothingWritten() {
  expect(fake.userUpdates).toEqual([]);
  expect(fake.onboardingUpserts).toEqual([]);
  expect(fake.notificationUpserts).toEqual([]);
}

beforeEach(() => {
  fake.userId = "user-1";
  fake.allowed = true;
  fake.failWrites = false;
  fake.rateKeys = [];
  // Cleared in place: the fake database holds these same arrays
  fake.userUpdates.length = 0;
  fake.onboardingUpserts.length = 0;
  fake.notificationUpserts.length = 0;
  fake.revalidated = [];
});

const ACTIONS = [
  ["updateProfileName", () => updateProfileName(IDLE, form({ name: "Alex" }))],
  ["saveFinancialPreferences", () => saveFinancialPreferences(IDLE, form({ monthlyIncome: "3200", goal: "SAVE_MORE" }))],
  ["saveNotificationPreferences", () => saveNotificationPreferences(IDLE, form({ monthlySummary: "on" }))],
] as const;

describe.each(ACTIONS)("%s: guards", (_name, run) => {
  it("refuses when signed out", async () => {
    fake.userId = null;
    expect(await run()).toEqual({ status: "error", message: "Please sign in again." });
    nothingWritten();
  });

  it("refuses when rate limited", async () => {
    fake.allowed = false;
    expect(await run()).toMatchObject({ status: "error", message: expect.stringContaining("Too many") });
    expect(fake.rateKeys[0]).toContain(":user:user-1");
    nothingWritten();
  });

  it("reports a failed write without throwing", async () => {
    fake.failWrites = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await run()).toMatchObject({ status: "error" });
    // Only the error's name is logged, never what the user typed
    expect(spy.mock.calls.flat().join(" ")).not.toMatch(/Alex|3200|database down/);
    spy.mockRestore();
  });
});

describe("updateProfileName", () => {
  it("trims the name and saves it for the signed-in user only", async () => {
    expect(await updateProfileName(IDLE, form({ name: "  Alex Example  " }))).toEqual({ status: "done" });
    expect(fake.userUpdates).toEqual([{ where: { id: "user-1" }, data: { name: "Alex Example" } }]);
    expect(fake.revalidated).toContain("/");
  });

  it.each([
    ["empty", "   "],
    ["too long", "a".repeat(101)],
    ["a line break", "Alex\nExample"],
    ["a null byte", "Alex\u0000"],
    ["a tab", "Alex\tExample"],
  ])("rejects %s", async (_label, name) => {
    const result = await updateProfileName(IDLE, form({ name }));
    expect(result).toMatchObject({ status: "error", fieldErrors: { name: [expect.any(String)] } });
    nothingWritten();
  });

  it("rejects a missing field", async () => {
    expect(await updateProfileName(IDLE, form({}))).toMatchObject({ status: "error" });
    nothingWritten();
  });

  it("accepts exactly 100 characters and non-English names", async () => {
    expect(await updateProfileName(IDLE, form({ name: "a".repeat(100) }))).toEqual({ status: "done" });
    expect(await updateProfileName(IDLE, form({ name: "Zoë O'Brien-Nwosu" }))).toEqual({ status: "done" });
  });
});

describe("saveFinancialPreferences", () => {
  it("stores pounds as pence, and the goal", async () => {
    expect(await saveFinancialPreferences(IDLE, form({ monthlyIncome: "£3,200", goal: "BUILD_WEALTH" }))).toEqual({
      status: "done",
    });
    expect(fake.onboardingUpserts).toEqual([
      {
        where: { userId: "user-1" },
        create: { userId: "user-1", monthlyIncomeMinor: 320_000, goal: "BUILD_WEALTH" },
        update: { monthlyIncomeMinor: 320_000, goal: "BUILD_WEALTH" },
      },
    ]);
  });

  it("clears income and goal when empty", async () => {
    await saveFinancialPreferences(IDLE, form({ monthlyIncome: " ", goal: "" }));
    expect(fake.onboardingUpserts[0].update).toEqual({ monthlyIncomeMinor: null, goal: null });

    await saveFinancialPreferences(IDLE, form({}));
    expect(fake.onboardingUpserts[1].update).toEqual({ monthlyIncomeMinor: null, goal: null });
  });

  it("never writes completedAt or skippedAt", async () => {
    await saveFinancialPreferences(IDLE, form({ monthlyIncome: "100", goal: "SAVE_MORE" }));
    await saveFinancialPreferences(IDLE, form({ monthlyIncome: "", goal: "" }));
    for (const call of fake.onboardingUpserts) {
      for (const data of [call.create, call.update]) {
        expect(data).not.toHaveProperty("completedAt");
        expect(data).not.toHaveProperty("skippedAt");
      }
    }
  });

  it.each([
    ["decimals", "3200.50"],
    ["text", "lots"],
    ["a negative number", "-5"],
    ["too much", "1000001"],
  ])("rejects income with %s", async (_label, monthlyIncome) => {
    const result = await saveFinancialPreferences(IDLE, form({ monthlyIncome, goal: "SAVE_MORE" }));
    expect(result).toMatchObject({ status: "error", fieldErrors: { monthlyIncome: [expect.any(String)] } });
    nothingWritten();
  });

  it("rejects an unknown goal", async () => {
    const result = await saveFinancialPreferences(IDLE, form({ monthlyIncome: "100", goal: "GET_RICH" }));
    expect(result).toMatchObject({ status: "error", fieldErrors: { goal: [expect.any(String)] } });
    nothingWritten();
  });
});

describe("saveNotificationPreferences", () => {
  it("saves the three choices, missing meaning off", async () => {
    expect(
      await saveNotificationPreferences(IDLE, form({ monthlyUploadReminder: "on", spendingSpikeAlerts: "false" })),
    ).toEqual({ status: "done" });
    expect(fake.notificationUpserts[0].update).toEqual({
      monthlyUploadReminder: true,
      spendingSpikeAlerts: false,
      monthlySummary: false,
    });
  });

  it("only ever touches the signed-in user's row", async () => {
    const data = form({ monthlySummary: "true", userId: "user-2" });
    await saveNotificationPreferences(IDLE, data);
    fake.userId = "user-3";
    await saveNotificationPreferences(IDLE, data);

    expect(fake.notificationUpserts.map((call) => [call.where.userId, call.create.userId])).toEqual([
      ["user-1", "user-1"],
      ["user-3", "user-3"],
    ]);
    expect(fake.notificationUpserts[0].update).not.toHaveProperty("userId");
  });

  it("rejects values that aren't on or off", async () => {
    expect(await saveNotificationPreferences(IDLE, form({ monthlySummary: "yes please" }))).toMatchObject({
      status: "error",
    });
    nothingWritten();
  });
});
