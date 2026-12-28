import { beforeEach, expect, test, vi } from "vitest";

const db = vi.hoisted(() => ({
  postgres: vi.fn(),
  query: vi.fn(),
  end: vi.fn()
}));
vi.mock("postgres", () => ({ default: db.postgres }));

import { checkDatabaseConnection, createStorage, StorageError } from "../src/lib/storage";

beforeEach(() => {
  vi.clearAllMocks();
  db.query.mockReset();
  db.end.mockReset();
  db.postgres.mockReset();
  db.query.mockResolvedValue([]);
  db.end.mockResolvedValue(undefined);
  db.postgres.mockReturnValue(Object.assign(db.query, { end: db.end }));
});

test("database connectivity check requires TLS and never leaks connection errors", async () => {
  const privateFailureText = "connection failed with a private credential marker";
  db.query.mockRejectedValueOnce(new Error(privateFailureText));

  await expect(checkDatabaseConnection("postgres://redacted.invalid/db")).resolves.toBe(false);
  expect(db.postgres).toHaveBeenCalledWith("postgres://redacted.invalid/db", expect.objectContaining({
    ssl: "require",
    connect_timeout: 10
  }));
  expect(db.end).toHaveBeenCalledWith({ timeout: 5 });
});

test("database connectivity check succeeds and closes its connection", async () => {
  await expect(checkDatabaseConnection("postgres://redacted.invalid/db")).resolves.toBe(true);
  expect(db.query).toHaveBeenCalledTimes(1);
  expect(db.end).toHaveBeenCalledWith({ timeout: 5 });
});

test("Postgres storage trims the URL, prepares its schema, and uses a TLS pooler-safe connection", async () => {
  const storage = createStorage("unused", "  postgres://redacted.invalid/db  ");
  db.query.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "test" }]);
  await expect(storage.register("Test", "test@example.org", "hash")).resolves.toBe(true);
  expect(db.postgres).toHaveBeenCalledWith("postgres://redacted.invalid/db", expect.objectContaining({
    ssl: "require", prepare: false, connect_timeout: 10
  }));
  expect(db.query).toHaveBeenCalledTimes(4);
  const statements = db.query.mock.calls.map(([parts]) => Array.from(parts as TemplateStringsArray).join(" "));
  expect(statements).toEqual(expect.arrayContaining([
    expect.stringContaining("CREATE TABLE IF NOT EXISTS public.preflight_accounts"),
    expect.stringContaining("email text PRIMARY KEY, id uuid UNIQUE NOT NULL, name text NOT NULL, password_hash text NOT NULL"),
    expect.stringContaining("CREATE TABLE IF NOT EXISTS public.preflight_history"),
    expect.stringContaining("owner_id text NOT NULL, id uuid PRIMARY KEY, summary jsonb NOT NULL"),
    expect.stringContaining("CREATE INDEX IF NOT EXISTS preflight_history_owner_timestamp_idx")
  ]));
});

test("Postgres storage maps connection and schema failures to a sanitized error code", async () => {
  const privateFailureText = "private credential marker";
  db.query.mockRejectedValueOnce(new Error(privateFailureText));
  const storage = createStorage("unused", "postgres://redacted.invalid/db");
  const error = await storage.register("Test", "test@example.org", "hash").catch(reason => reason);
  expect(error).toBeInstanceOf(StorageError);
  expect(error.code).toBe("db_connection_failed");
  expect(error.message).not.toContain(privateFailureText);
  expect(db.end).toHaveBeenCalledWith({ timeout: 5 });
});
