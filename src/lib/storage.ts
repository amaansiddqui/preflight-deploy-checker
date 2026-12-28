import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { summarize, type HistoryRecord } from "./history";

interface Account { id: string; name: string; email: string; passwordHash: string }
export type StorageErrorCode = "db_connection_failed" | "storage_unavailable";
export class StorageError extends Error {
  constructor(readonly code: StorageErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.name = "StorageError";
  }
}
const databaseUrl = process.env.DATABASE_URL?.trim();
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const isError = (error: unknown, code: string) => (error as NodeJS.ErrnoException)?.code === code;
const storageError = (error: unknown): StorageError => {
  if (error instanceof StorageError) return error;
  const cause = (error as { cause?: unknown })?.cause;
  return new StorageError(databaseUrl ? "db_connection_failed" : "storage_unavailable", cause ? { cause } : undefined);
};
export const logDatabaseError = (error: unknown) => {
  const pg = error as { code?: string; message?: string };
  const code = /^[0-9A-Z]{5}$/.test(pg?.code ?? "") ? pg.code : "unknown";
  const message = code === "28P01"
    ? "password authentication failed (credential value suppressed)"
    : "database operation failed (details suppressed)";
  console.error(`[storage] database error code=${code} message=${message}`);
};
const suppressParameterLogging = (_connection: unknown, _query: unknown, parameters: unknown[]) => {
  if (parameters.length > 0) console.error("[storage] query parameters suppressed");
};

async function createFile(dir: string, name: string, data: unknown) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(join(dir, name), JSON.stringify(data), { flag: "wx", mode: 0o600 });
}

export async function checkDatabaseConnection(url: string) {
  const sql = postgres(url, { max: 1, idle_timeout: 5, connect_timeout: 10, ssl: "require", prepare: false, onnotice: () => {} });
  try {
    await sql`SELECT 1`;
    return true;
  } catch (error) {
    logDatabaseError(error);
    return false;
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

async function connect(url: string) {
  const sql = postgres(url, {
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: "require",
    prepare: false,
    onnotice: () => {},
    debug: suppressParameterLogging
  });
  try {
    await sql`CREATE TABLE IF NOT EXISTS public.preflight_accounts (
      email text PRIMARY KEY, id uuid UNIQUE NOT NULL, name text NOT NULL, password_hash text NOT NULL)`;
    await sql`CREATE TABLE IF NOT EXISTS public.preflight_history (
      owner_id text NOT NULL, id uuid PRIMARY KEY, summary jsonb NOT NULL)`;
    await sql`CREATE INDEX IF NOT EXISTS preflight_history_owner_timestamp_idx
      ON public.preflight_history (owner_id, ((summary->>'timestamp')) DESC)`;
    return sql;
  } catch (error) {
    await sql.end({ timeout: 5 }).catch(() => {});
    throw new StorageError("db_connection_failed", { cause: error });
  }
}

export function createStorage(root: string, url?: string) {
  const databaseUrl = url?.trim();
  let connection: ReturnType<typeof connect> | undefined;
  const database = () => connection ??= connect(databaseUrl!).catch(error => { connection = undefined; throw storageError(error); });
  const accounts = join(root, "accounts");
  const folder = (owner: string) => join(root, "history", digest(owner));
  return {
    async register(name: string, email: string, passwordHash: string) {
      const id = randomUUID();
      if (databaseUrl) {
        const sql = await database();
        const rows = await sql`INSERT INTO public.preflight_accounts (id,name,email,password_hash)
          VALUES (${id},${name},${email},${passwordHash}) ON CONFLICT (email) DO NOTHING RETURNING id`;
        return rows.length > 0;
      }
      try {
        await createFile(accounts, digest(email) + ".json", { id, name, email, passwordHash });
        return true;
      } catch (error) {
        if (isError(error, "EEXIST")) return false;
        throw storageError(error);
      }
    },
    async account(email: string): Promise<Account | undefined> {
      if (databaseUrl) {
        const sql = await database();
        const [user] = await sql<Account[]>`SELECT id,name,email,password_hash AS "passwordHash"
          FROM public.preflight_accounts WHERE email=${email}`;
        return user;
      }
      try {
        return JSON.parse(await readFile(join(accounts, digest(email) + ".json"), "utf8"));
      } catch (error) {
        if (!isError(error, "ENOENT")) throw storageError(error);
      }
    },
    async save(owner: string, payload: unknown) {
      const summary = summarize(payload);
      if (!summary) return null;
      const record = { ...summary, id: randomUUID(), timestamp: new Date().toISOString() };
      if (databaseUrl) {
        const sql = await database();
        await sql`INSERT INTO public.preflight_history (owner_id,id,summary)
          VALUES (${owner},${record.id},${sql.json(record)}::jsonb)`;
      } else {
        try { await createFile(folder(owner), record.id + ".json", record); }
        catch (error) { throw storageError(error); }
      }
      return record;
    },
    async list(owner: string): Promise<HistoryRecord[]> {
      if (databaseUrl) {
        const sql = await database();
        const rows = await sql<{ summary: HistoryRecord }[]>`SELECT summary FROM public.preflight_history
          WHERE owner_id=${owner} ORDER BY summary->>'timestamp' DESC`;
        return rows.map(row => row.summary);
      }
      const dir = folder(owner);
      const files = await readdir(dir).catch(error => {
        if (isError(error, "ENOENT")) return [];
        throw storageError(error);
      });
      const records: HistoryRecord[] = [];
      for (const name of files) {
        if (!name.endsWith(".json")) continue;
        try { records.push(JSON.parse(await readFile(join(dir, name), "utf8"))); }
        catch (error) { if (!isError(error, "ENOENT")) throw storageError(error); }
      }
      return records.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    },
    async remove(owner: string, id: string) {
      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) return false;
      if (databaseUrl) {
        const sql = await database();
        const rows = await sql`DELETE FROM public.preflight_history WHERE owner_id=${owner} AND id=${id} RETURNING id`;
        return rows.length === 1;
      }
      try { await unlink(join(folder(owner), id + ".json")); return true; }
      catch (error) {
        if (isError(error, "ENOENT")) return false;
        throw storageError(error);
      }
    }
  };
}

export const storage = createStorage(join(process.cwd(), ".data"), databaseUrl);
