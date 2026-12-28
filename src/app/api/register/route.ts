import { hash } from "bcryptjs";
import { normalizeEmail, registrationError } from "../../../lib/account";
import { readJson } from "../../../lib/request";
import { logDatabaseError, StorageError, storage } from "../../../lib/storage";

const authSecretConfigured = !!(process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim());

export async function POST(request: Request) {
  const body = await readJson(request, 4096).catch(() => null);
  if (!body) return Response.json({ error: "Invalid registration request.", reason: "invalid_request" }, { status: 400 });
  const error = registrationError(body);
  if (error) return Response.json({ error, reason: "invalid_credentials" }, { status: 400 });
  if (!authSecretConfigured && process.env.NODE_ENV === "production")
    return Response.json({ error: "Authentication is not configured.", reason: "missing_auth_secret" }, { status: 503 });
  try {
    const created = await storage.register(body.name.trim(), normalizeEmail(body.email), await hash(body.password, 12));
    if (!created) return Response.json({ error: "This email is already registered. Sign in instead.", reason: "email_already_registered" }, { status: 409 });
    return Response.json({ created: true }, { status: 201 });
  } catch (error) {
    if (process.env.NODE_ENV !== "production") logDatabaseError(error instanceof StorageError ? error.cause ?? error : error);
    const reason = error instanceof StorageError ? error.code : "storage_unavailable";
    return Response.json({ error: "Account storage is unavailable. Please retry.", reason }, { status: 503 });
  }
}
