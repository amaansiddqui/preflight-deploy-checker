import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { summarize, type HistoryRecord } from "./history";

interface Account { id: string; name: string; email: string; passwordHash: string }
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const isError = (error: unknown, code: string) => (error as NodeJS.ErrnoException)?.code === code;

async function createFile(dir: string, name: string, data: unknown) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(join(dir, name), JSON.stringify(data), { flag: "wx", mode: 0o600 });
}

async function connect(url: string) {
  const sql = postgres(url, { max: 3, idle_timeout: 20, onnotice: () => {} });
  await sql`CREATE TABLE IF NOT EXISTS preflight_accounts (
    email text PRIMARY KEY, id uuid UNIQUE NOT NULL, name text NOT NULL, password_hash text NOT NULL)`;
  await sql`CREATE TABLE IF NOT EXISTS preflight_history (
    owner_id text NOT NULL, id uuid PRIMARY KEY, summary jsonb NOT NULL)`;
  return sql;
}

export function createStorage(root: string, url?: string) {
  let connection: ReturnType<typeof connect> | undefined;
  const database = () => connection ??= connect(url!).catch(error => { connection = undefined; throw error; });
  const accounts = join(root, "accounts");
  const folder = (owner: string) => join(root, "history", digest(owner));
  return {
    async register(name: string, email: string, passwordHash: string) {
      const id = randomUUID();
      if (url) {
        const sql = await database();
        const rows = await sql`INSERT INTO preflight_accounts (id,name,email,password_hash)
          VALUES (${id},${name},${email},${passwordHash}) ON CONFLICT (email) DO NOTHING RETURNING id`;
        return rows.length > 0;
      }
      try {
        await createFile(accounts, digest(email) + ".json", { id, name, email, passwordHash });
        return true;
      } catch (error) {
        if (isError(error, "EEXIST")) return false;
        throw error;
      }
    },
    async account(email: string): Promise<Account | undefined> {
      if (url) {
        const sql = await database();
        const [user] = await sql<Account[]>`SELECT id,name,email,password_hash AS "passwordHash"
          FROM preflight_accounts WHERE email=${email}`;
        return user;
      }
      try {
        return JSON.parse(await readFile(join(accounts, digest(email) + ".json"), "utf8"));
      } catch (error) {
        if (!isError(error, "ENOENT")) throw error;
      }
    },
    async save(owner: string, payload: unknown) {
      const summary = summarize(payload);
      if (!summary) return null;
      const record = { ...summary, id: randomUUID(), timestamp: new Date().toISOString() };
      if (url) {
        const sql = await database();
        await sql`INSERT INTO preflight_history (owner_id,id,summary)
          VALUES (${owner},${record.id},${sql.json(record)}::jsonb)`;
      } else await createFile(folder(owner), record.id + ".json", record);
      return record;
    },
    async list(owner: string): Promise<HistoryRecord[]> {
      if (url) {
        const sql = await database();
        const rows = await sql<{ summary: HistoryRecord }[]>`SELECT summary FROM preflight_history
          WHERE owner_id=${owner} ORDER BY summary->>'timestamp' DESC`;
        return rows.map(row => row.summary);
      }
      const dir = folder(owner);
      const files = await readdir(dir).catch(error => {
        if (isError(error, "ENOENT")) return [];
        throw error;
      });
      const records: HistoryRecord[] = [];
      for (const name of files) {
        if (!name.endsWith(".json")) continue;
        try { records.push(JSON.parse(await readFile(join(dir, name), "utf8"))); }
        catch (error) { if (!isError(error, "ENOENT")) throw error; }
      }
      return records.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    },
    async remove(owner: string, id: string) {
      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) return false;
      if (url) {
        const sql = await database();
        const rows = await sql`DELETE FROM preflight_history WHERE owner_id=${owner} AND id=${id} RETURNING id`;
        return rows.length === 1;
      }
      try { await unlink(join(folder(owner), id + ".json")); return true; }
      catch (error) {
        if (isError(error, "ENOENT")) return false;
        throw error;
      }
    }
  };
}

export const storage = createStorage(join(process.cwd(), ".data"), process.env.DATABASE_URL);
