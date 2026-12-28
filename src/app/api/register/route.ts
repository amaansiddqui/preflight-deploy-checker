import { hash } from "bcryptjs";
import { normalizeEmail, registrationError } from "../../../lib/account";
import { readJson } from "../../../lib/request";
import { storage } from "../../../lib/storage";

export async function POST(request: Request) {
  const body = await readJson(request, 4096).catch(() => null);
  if (!body) return Response.json({ error: "Invalid registration request." }, { status: 400 });
  const error = registrationError(body);
  if (error) return Response.json({ error }, { status: 400 });
  try {
    const created = await storage.register(body.name.trim(), normalizeEmail(body.email), await hash(body.password, 12));
    if (!created) return Response.json({ error: "This email is already registered. Sign in instead." }, { status: 409 });
    return Response.json({ created: true }, { status: 201 });
  } catch {
    return Response.json({ error: "Account storage is unavailable. Please retry." }, { status: 503 });
  }
}
