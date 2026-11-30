import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSettingsData } from "./queries";

type FakeUser = {
  name: string | null;
  email: string | null;
  passwordHash: string | null;
  onboarding: { monthlyIncomeMinor: number | null; goal: string | null } | null;
  notificationPreference: {
    monthlyUploadReminder: boolean;
    spendingSpikeAlerts: boolean;
    monthlySummary: boolean;
  } | null;
};

const fake = vi.hoisted(() => ({
  userId: "user-1" as string | null,
  users: new Map<string, FakeUser>(),
  statements: [] as { userId: string }[],
  transactions: [] as { userId: string }[],
  selects: [] as unknown[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/session", () => ({
  getSession: async () => (fake.userId ? { user: { id: fake.userId } } : null),
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: async ({ where, select }: { where: { id: string }; select: unknown }) => {
        fake.selects.push(select);
        return fake.users.get(where.id) ?? null;
      },
    },
    statement: {
      count: async ({ where }: { where: { userId: string } }) =>
        fake.statements.filter((row) => row.userId === where.userId).length,
    },
    transaction: {
      count: async ({ where }: { where: { userId: string } }) =>
        fake.transactions.filter((row) => row.userId === where.userId).length,
    },
  },
}));

function user(overrides: Partial<FakeUser> = {}): FakeUser {
  return {
    name: "Alex Example",
    email: "alex@example.com",
    passwordHash: "hash",
    onboarding: null,
    notificationPreference: null,
    ...overrides,
  };
}

beforeEach(() => {
  fake.userId = "user-1";
  fake.users.clear();
  fake.statements.length = 0;
  fake.transactions.length = 0;
  fake.selects.length = 0;
});

describe("getSettingsData", () => {
  it("returns null when signed out", async () => {
    fake.userId = null;
    expect(await getSettingsData()).toBeNull();
  });

  it("falls back to empty preferences and all notifications off", async () => {
    fake.users.set("user-1", user());

    expect(await getSettingsData()).toEqual({
      name: "Alex Example",
      email: "alex@example.com",
      deletionProof: "password",
      monthlyIncomePounds: null,
      goal: null,
      notifications: { monthlyUploadReminder: false, spendingSpikeAlerts: false, monthlySummary: false },
      importedCounts: { statements: 0, transactions: 0 },
    });
  });

  it("shows saved income in whole pounds, the goal and saved notifications", async () => {
    fake.users.set(
      "user-1",
      user({
        onboarding: { monthlyIncomeMinor: 320_000, goal: "SAVE_MORE" },
        notificationPreference: { monthlyUploadReminder: true, spendingSpikeAlerts: false, monthlySummary: true },
      }),
    );

    const data = await getSettingsData();
    expect(data?.monthlyIncomePounds).toBe(3200);
    expect(data?.goal).toBe("SAVE_MORE");
    expect(data?.notifications).toEqual({
      monthlyUploadReminder: true,
      spendingSpikeAlerts: false,
      monthlySummary: true,
    });
  });

  it("asks Google-only accounts to type their email, and never returns the hash", async () => {
    fake.users.set("user-1", user({ passwordHash: null }));
    const data = await getSettingsData();
    expect(data?.deletionProof).toBe("email");

    fake.users.set("user-1", user({ passwordHash: "secret-hash" }));
    expect(JSON.stringify(await getSettingsData())).not.toContain("secret-hash");
  });

  it("counts only the signed-in user's statements and transactions", async () => {
    fake.users.set("user-1", user());
    fake.statements.push({ userId: "user-1" }, { userId: "user-2" });
    fake.transactions.push({ userId: "user-1" }, { userId: "user-1" }, { userId: "user-2" });

    expect((await getSettingsData())?.importedCounts).toEqual({ statements: 1, transactions: 2 });
  });
});
