import { readiness } from "../app/score";
import { parseRepoUrl, validBranch } from "../core/githubScan";
import type { Category, Severity } from "../core/types";

// Only these identifiers can cross the history boundary. Render labels locally.
export const checks = {
  "env-coverage": "Environment coverage",
  "env-parse": "Application syntax",
  "env-missing": "Missing declaration",
  "env-unused": "Unused declaration",
  "proxy-port": "Application port",
  "proxy-unresolved": "Unresolved upstream",
  "proxy-health": "Health check",
  "proxy-headers": "Forwarded headers",
  "proxy-missing": "Missing proxy",
  "migration-scan": "Migration review",
  "migration-drop-table": "DROP TABLE",
  "migration-drop-database": "DROP DATABASE",
  "migration-drop-column": "ALTER TABLE DROP COLUMN",
  "migration-truncate": "TRUNCATE",
  "migration-update": "UPDATE without WHERE",
  "migration-delete": "DELETE without WHERE",
  "package-json": "Package manifest",
  "package-name": "Package name",
  "package-version": "Package version",
  "package-build": "Build script",
  "package-start": "Start script",
  "package-test": "Test script",
  "package-node": "Node.js compatibility",
  "package-lockfile": "Dependency lockfile",
  "package-dependencies": "Production dependencies",
  "package-ready": "Package configuration"
};

interface Summary {
  source: "Manual Paste" | "GitHub";
  repo?: string;
  branch?: string;
  score: number;
  counts: Record<Severity, number>;
  results: { id: keyof typeof checks; category: Category; severity: Severity }[];
}
export interface HistoryRecord extends Summary {
  id: string;
  timestamp: string;
}

// Run before JSON serialization in the browser and again before persistence.
export function summarize(value: unknown): Summary | null {
  if (!value || typeof value !== "object") return null;
  const { results, repo, branch } = value as Record<string, unknown>;
  if (!Array.isArray(results) || !results.length || results.length > 2000) return null;
  const safe: Summary["results"] = [];
  const counts = { pass: 0, warn: 0, fail: 0 };
  for (const item of results) {
    if (!item || typeof item.id !== "string" || !Object.hasOwn(checks, item.id)) return null;
    const { id, severity } = item;
    if (severity !== "pass" && severity !== "warn" && severity !== "fail") return null;
    const category = id.startsWith("package-") ? "build" : id.split("-")[0];
    safe.push({ id, category, severity });
    counts[severity as Severity]++;
  }
  const base = { score: readiness({ results: safe })!, results: safe, counts };
  if (repo === undefined && branch === undefined) return { ...base, source: "Manual Paste" };
  if (typeof repo !== "string" || parseRepoUrl("https://github.com/" + repo) !== repo || !validBranch(branch)) return null;
  return { ...base, source: "GitHub", repo, branch };
}
