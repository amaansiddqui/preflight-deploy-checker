import type { CheckResult } from "./types";

export function exampleKeys(text: string): string[] {
  return Array.from(text.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=/gm), m => m[1]);
}

export function envGuard(source: string, keys: string[]): CheckResult[] {
  const known = new Set(keys);
  const used = new Set(Array.from(source.matchAll(/\bprocess\.env\.([A-Za-z_]\w*)/g), m => m[1]));
  const missing = [...used].filter(key => !known.has(key));
  if (missing.length) return missing.map(key => ({
    category: "env", severity: "fail", message: "Missing key: " + key
  }));
  return [{ category: "env", severity: used.size ? "pass" : "warn",
    message: used.size ? "All referenced keys declared" : "No environment references found" }];
}
