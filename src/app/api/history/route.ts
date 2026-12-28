import { auth } from "../../../auth";
import { sessionOwner } from "../../../lib/account";
import { readJson } from "../../../lib/request";
import { StorageError, storage } from "../../../lib/storage";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function history(request: Request) {
  try {
    const owner = sessionOwner(await auth());
    if (!owner) return json({ error: "Sign in to access history." }, 401);
    if (request.method === "GET" || request.method === "HEAD") return json(await storage.list(owner));
    if (request.method === "DELETE") {
      const id = new URL(request.url).searchParams.get("id");
      if (!id || request.headers.get("sec-fetch-site") === "cross-site")
        return json({ error: "Invalid delete request." }, 400);
      return await storage.remove(owner, id) ? json({ deleted: true }) : json({ error: "Record not found." }, 404);
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const body = await readJson(request, 256 * 1024).catch(() => null);
    const record = await storage.save(owner, body);
    return record ? json(record, 201) : json({ error: "Invalid or oversized scan summary." }, 400);
  } catch (error) {
    const reason = error instanceof StorageError ? error.code : "storage_unavailable";
    return json({ error: "History is unavailable. Please retry.", reason }, 503);
  }
}

export { history as GET, history as POST, history as DELETE };
