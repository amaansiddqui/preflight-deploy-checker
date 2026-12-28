import { report, type PreflightReport } from "./types";

export interface RepoReport extends PreflightReport {
  repo: string;
  branch: string;
  filesScanned: number;
  skippedFiles: number;
}

export const maxBytes = 100 * 1024;
const maxFiles = 40;
const maxSources = 15;
const reservedPaths = new Set(["settings", "orgs", "organizations", "users", "login", "account", "dashboard", "notifications", "sessions", "new", "search"]);

// Validate the original string before any URL parser can collapse dot segments.
export function parseRepoUrl(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 180) return null;
  const match = /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,104})\/?$/i.exec(url);
  if (!match || reservedPaths.has(match[1].toLowerCase()) || match[1].endsWith("-") || match[1].includes("--")) return null;
  const repo = match[2].replace(/\.git$/i, "");
  if (!repo || repo.length > 100 || /^\.+$/.test(repo) || /\.git$/i.test(repo)) return null;
  return match[1] + "/" + repo;
}

export function validBranch(value: unknown): value is string {
  return typeof value === "string" && value.length <= 255 && /^[\w][\w./+-]*$/.test(value) &&
    !value.includes("..") && !value.endsWith(".") &&
    value.split("/").every(part => !!part && !part.startsWith(".") && !part.endsWith(".lock"));
}

export function parseScanRequest(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.keys(body).some(key => !["repoUrl", "branch", "port"].includes(key))) return null;
  const { repoUrl, branch, port = 3000 } = body as Record<string, unknown>;
  const repo = parseRepoUrl(repoUrl);
  if (!repo || (branch !== undefined && !validBranch(branch)) ||
      typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { repo, branch, port };
}

// Don't display or export a stale, incomplete or internally inconsistent response.
export function isRepoReport(value: unknown, request: NonNullable<ReturnType<typeof parseScanRequest>>): value is RepoReport {
  if (!value || typeof value !== "object") return false;
  const data = value as RepoReport;
  if (data.repo !== request.repo || !validBranch(data.branch) || (request.branch && request.branch !== data.branch) ||
      !Number.isSafeInteger(data.filesScanned) || data.filesScanned < 1 || data.filesScanned > maxFiles ||
      !Number.isSafeInteger(data.skippedFiles) || data.skippedFiles < 0 ||
      !Array.isArray(data.results) || !data.results.length || !data.counts) return false;
  for (const row of data.results) {
    if (!row || !["pass", "warn", "fail"].includes(row.severity) ||
        !["env", "proxy", "migration", "build"].includes(row.category) ||
        ![row.id, row.message, row.file, row.suggestion].every(field => typeof field === "string") ||
        (row.line !== undefined && (!Number.isSafeInteger(row.line) || row.line < 1))) return false;
  }
  const derived = report(data.results);
  return data.status === derived.status && (["pass", "warn", "fail"] as const)
    .every(key => data.counts[key] === derived.counts[key]);
}

const excluded = new Set(["node_modules", ".git", ".next", "dist", "build", "tests", "__tests__", "coverage"]);
const templates = new Set([".env.example", ".env.sample", ".env.template"]);
const locks = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml"]);
const priority = { manifest: 0, example: 1, configs: 2, code: 3, migrations: 4 };
type Kind = keyof typeof priority;
interface Candidate { path: string; kind: Kind }
interface TreeEntry { path: string; type: string; mode?: string; size?: number }

export function classifyPath(path: string): Kind | "lock" | null {
  if (!path || path.length > 1024 || /[\\%\x00-\x1f\x7f]/.test(path)) return null;
  const parts = path.split("/");
  const name = parts.pop()!;
  if (parts.some(p => !p || p === "." || p === ".." || excluded.has(p.toLowerCase()) || /^\.env/i.test(p))) return null;
  if (templates.has(name)) return "example";
  if (/^\.env/i.test(name)) return null;
  if (path === "package.json") return "manifest";
  if (locks.has(path)) return "lock";
  if (/\.conf$/i.test(name)) return "configs";
  if (/\.sql$/i.test(name) && parts.some(p => /^(migrations|db|sql)$/i.test(p))) return "migrations";
  if (/\.(js|ts|jsx|tsx|mjs)$/i.test(name) && !/\.(test|spec|d)\./i.test(name)) return "code";
  return null;
}

export function selectFiles(tree: TreeEntry[]) {
  let hasLockfile = false, skippedFiles = 0, sources = 0;
  const candidates: Candidate[] = [];
  for (const { type, mode, path, size } of tree) {
    // Git symlinks are also blobs. Only regular files are eligible.
    if (type !== "blob" || (mode && mode !== "100644" && mode !== "100755")) continue;
    const kind = classifyPath(path);
    if (!kind) continue;
    if (kind === "lock") { hasLockfile = true; continue; }
    if (size === undefined || !Number.isSafeInteger(size) || size < 0 || size > maxBytes) {
      skippedFiles++;
      continue;
    }
    candidates.push({ path, kind });
  }
  // Reserve a slot for every represented category before filling the remaining budget.
  candidates.sort((a, b) => priority[a.kind] - priority[b.kind] || a.path.length - b.path.length);
  const first = new Set<Kind>();
  const rest: Candidate[] = [];
  const files: Candidate[] = [];
  for (const file of candidates) {
    if (first.has(file.kind)) { rest.push(file); continue; }
    first.add(file.kind);
    files.push(file);
    if (file.kind === "code") sources++;
  }
  for (const file of rest) {
    if (files.length >= maxFiles || (file.kind === "code" && sources >= maxSources)) {
      skippedFiles++;
      continue;
    }
    if (file.kind === "code") sources++;
    files.push(file);
  }
  return { files, hasLockfile, skippedFiles };
}
