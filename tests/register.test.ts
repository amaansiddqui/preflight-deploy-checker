import { beforeEach, expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({ register: vi.fn() }));
vi.mock("../src/lib/storage", () => ({
  StorageError: class StorageError extends Error {
    constructor(readonly code: "db_connection_failed" | "storage_unavailable") { super(code); }
  },
  logDatabaseError: vi.fn(),
  storage: { register: state.register }
}));

import { POST } from "../src/app/api/register/route";
import { StorageError } from "../src/lib/storage";

const validInput = {
  name: "Test User",
  email: "test@example.org",
  password: "correct-horse-battery",
  confirmPassword: "correct-horse-battery"
};
const request = (body: unknown) => new Request("http://localhost/api/register", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body)
});

beforeEach(() => {
  state.register.mockReset();
  vi.stubEnv("NODE_ENV", "test");
});

test("registration returns a created status without exposing its password", async () => {
  state.register.mockResolvedValueOnce(true);
  const response = await POST(request(validInput));
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ created: true });
});

test("registration returns a sanitized database error reason", async () => {
  state.register.mockRejectedValueOnce(new StorageError("db_connection_failed"));
  const response = await POST(request(validInput));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Account storage is unavailable. Please retry.", reason: "db_connection_failed" });
});

test("registration never includes raw storage error messages in responses", async () => {
  state.register.mockRejectedValueOnce(new Error("private credential marker"));
  const response = await POST(request(validInput));
  expect(response.status).toBe(503);
  const body = await response.text();
  expect(body).toContain("storage_unavailable");
  expect(body).not.toContain("private credential marker");
});

test("invalid registration data returns a reason code without writing storage", async () => {
  const response = await POST(request({ ...validInput, password: "short" }));
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ reason: "invalid_credentials" });
  expect(state.register).not.toHaveBeenCalled();
});
