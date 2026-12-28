import type { Session } from "next-auth";

export const historyLogin = "/login?callbackUrl=/history";

// Auth.js verifies the cookie server-side. Reject incomplete identities and
// sessions that expire while a dashboard is left open.
export function sessionOwner(session: Session | null | undefined) {
  const id = session?.user?.id;
  if (typeof id !== "string" || !id.trim()) return;
  if (session?.expires !== undefined && !(Date.parse(session.expires) > Date.now())) return;
  return id;
}

export function normalizeEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

export function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 72 &&
    new TextEncoder().encode(value).length <= 72;
}

export function registrationError(input: Record<string, unknown>) {
  if (typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 64)
    return "Enter a name of up to 64 characters.";
  if (!normalizeEmail(input.email)) return "Enter a valid email address.";
  if (!validPassword(input.password)) return "Use at least 8 characters and at most 72 bytes.";
  if (input.confirmPassword !== input.password) return "Passwords do not match.";
}
