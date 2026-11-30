import { beforeEach, describe, expect, it, vi } from "vitest";

import { deleteImportedData } from "./delete-imported-data";

const fake = vi.hoisted(() => ({
  userId: "user-1" as string | null,
  allowed: true,
  failWrites: false,
  rateKeys: [] as string[],
  users: new Map<string, { email: string; passwordHash: string | null }>(),
  statements: [] as { id: string; userId: string }[],
  transactions: [] as { id: string; userId: string; statementId: string }[],
  merchantRules: [] as { id: string; userId: string }[],
  recurringDismissals: [] as { id: string; userId: string }[],
  otherCalls: [] as string[],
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
  LIMITS: { deleteImportedDataUser: { limit: 5, windowSeconds: 3600 } },
  rateLimit: async (key: string) => {
    fake.rateKeys.push(key);
    return { allowed: fake.allowed, remaining: 0, resetAt: new Date() };
  },
}));

// The real check hashes with argon2; here the "hash" is just "hash:<password>"
vi.mock("@/lib/password", () => ({
  verifyPassword: async (hash: string, password: string) => hash === `hash:${password}`,
}));

vi.mock("@/lib/db", () => {
  const statement = {
    deleteMany: async ({ where }: { where: { userId: string } }) => {
      if (fake.failWrites) throw new TypeError("database down");
      const gone = new Set(fake.statements.filter((row) => row.userId === where.userId).map((row) => row.id));
      fake.statements = fake.statements.filter((row) => !gone.has(row.id));
      // The database's cascade: a statement's transactions go with it
      fake.transactions = fake.transactions.filter((row) => !gone.has(row.statementId));
      return { count: gone.size };
    },
  };
  const transaction = {
    count: async ({ where }: { where: { userId: string } }) =>
      fake.transactions.filter((row) => row.userId === where.userId).length,
  };
  // Anything touching rules or dismissals would be a bug: record it
  const untouchable = (name: string) =>
    new Proxy({}, { get: (_target, method) => () => fake.otherCalls.push(`${name}.${String(method)}`) });

  const db = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => fake.users.get(where.id) ?? null,
    },
    statement,
    transaction,
    merchantRule: untouchable("merchantRule"),
    recurringDismissal: untouchable("recurringDismissal"),
    $transaction: async <T,>(run: (tx: unknown) => Promise<T>) =>
      run({ statement, transaction, merchantRule: db.merchantRule, recurringDismissal: db.recurringDismissal }),
  };
  return { db };
});

const IDLE = { status: "idle" } as const;

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function seed(userId: string, statements: number, transactionsEach: number) {
  for (let s = 0; s < statements; s++) {
    const statementId = `${userId}-s${s}`;
    fake.statements.push({ id: statementId, userId });
    for (let t = 0; t < transactionsEach; t++) {
      fake.transactions.push({ id: `${statementId}-t${t}`, userId, statementId });
    }
  }
  fake.merchantRules.push({ id: `${userId}-rule`, userId });
  fake.recurringDismissals.push({ id: `${userId}-dismissal`, userId });
}

function snapshot() {
  return {
    statements: fake.statements.length,
    transactions: fake.transactions.length,
  };
}

beforeEach(() => {
  fake.userId = "user-1";
  fake.allowed = true;
  fake.failWrites = false;
  fake.rateKeys = [];
  fake.users.clear();
  fake.users.set("user-1", { email: "alex@example.com", passwordHash: "hash:correct horse battery" });
  fake.users.set("user-google", { email: "Sam@Example.com", passwordHash: null });
  fake.statements = [];
  fake.transactions = [];
  fake.merchantRules = [];
  fake.recurringDismissals = [];
  fake.otherCalls = [];
  fake.revalidated = [];
  seed("user-1", 2, 3);
  seed("user-2", 1, 4);
  seed("user-google", 1, 2);
});

describe("deleteImportedData: guards", () => {
  it("refuses when signed out", async () => {
    fake.userId = null;
    const before = snapshot();
    expect(await deleteImportedData(IDLE, form({ password: "correct horse battery" }))).toEqual({
      status: "error",
      message: "Please sign in again.",
    });
    expect(snapshot()).toEqual(before);
  });

  it("refuses when rate limited", async () => {
    fake.allowed = false;
    const before = snapshot();
    const result = await deleteImportedData(IDLE, form({ password: "correct horse battery" }));
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("Too many") });
    expect(fake.rateKeys).toEqual(["deleteimported:user:user-1"]);
    expect(snapshot()).toEqual(before);
  });

  it.each([
    ["a wrong password", { password: "wrong password" }],
    ["no password", {}],
    ["an email instead of the password", { confirmEmail: "alex@example.com" }],
  ])("refuses a password user giving %s, and deletes nothing", async (_label, fields) => {
    const before = snapshot();
    expect(await deleteImportedData(IDLE, form(fields))).toEqual({
      status: "error",
      message: "Please check the highlighted field.",
      fieldErrors: { password: ["Your password is incorrect."] },
    });
    expect(snapshot()).toEqual(before);
  });

  it.each([
    ["the wrong email", { confirmEmail: "someone@example.com" }],
    ["no email", {}],
    ["a password instead of the email", { password: "anything" }],
  ])("refuses a Google-only user giving %s, and deletes nothing", async (_label, fields) => {
    fake.userId = "user-google";
    const before = snapshot();
    expect(await deleteImportedData(IDLE, form(fields))).toMatchObject({
      status: "error",
      fieldErrors: { confirmEmail: ["This doesn't match your account email."] },
    });
    expect(snapshot()).toEqual(before);
  });

  it("reports a failed delete without throwing or logging details", async () => {
    fake.failWrites = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await deleteImportedData(IDLE, form({ password: "correct horse battery" }))).toMatchObject({
      status: "error",
    });
    expect(spy.mock.calls.flat().join(" ")).not.toMatch(/database down|alex|correct horse/);
    spy.mockRestore();
  });
});

describe("deleteImportedData", () => {
  it("deletes only the signed-in user's statements and transactions, with correct counts", async () => {
    expect(await deleteImportedData(IDLE, form({ password: "correct horse battery" }))).toEqual({
      status: "done",
      statementsDeleted: 2,
      transactionsDeleted: 6,
    });
    expect(fake.statements.some((row) => row.userId === "user-1")).toBe(false);
    expect(fake.transactions.some((row) => row.userId === "user-1")).toBe(false);
    // Other users keep everything
    expect(fake.statements.filter((row) => row.userId === "user-2")).toHaveLength(1);
    expect(fake.transactions.filter((row) => row.userId === "user-2")).toHaveLength(4);
  });

  it("leaves merchant rules and recurring dismissals untouched", async () => {
    await deleteImportedData(IDLE, form({ password: "correct horse battery" }));
    expect(fake.otherCalls).toEqual([]);
    expect(fake.merchantRules.filter((row) => row.userId === "user-1")).toHaveLength(1);
    expect(fake.recurringDismissals.filter((row) => row.userId === "user-1")).toHaveLength(1);
  });

  it("accepts a Google-only user's email in any case, with spaces", async () => {
    fake.userId = "user-google";
    expect(await deleteImportedData(IDLE, form({ confirmEmail: "  SAM@example.COM " }))).toEqual({
      status: "done",
      statementsDeleted: 1,
      transactionsDeleted: 2,
    });
  });

  it("reports zero when there is nothing to delete", async () => {
    await deleteImportedData(IDLE, form({ password: "correct horse battery" }));
    expect(await deleteImportedData(IDLE, form({ password: "correct horse battery" }))).toEqual({
      status: "done",
      statementsDeleted: 0,
      transactionsDeleted: 0,
    });
  });

  it("refreshes every view that showed imported data", async () => {
    await deleteImportedData(IDLE, form({ password: "correct horse battery" }));
    expect(fake.revalidated).toEqual(
      expect.arrayContaining(["/imports", "/transactions", "/dashboard", "/recurring", "/settings"]),
    );
  });
});
