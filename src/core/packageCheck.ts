import { intersects, validRange } from "semver";
import type { CheckResult } from "./types";

const placeholder = /^(?:echo\b|true$|exit\s+[01]$|(?:todo|placeholder|noop)$|:$)/i;

export function packageCheck(text: string, hasLockfile: boolean): CheckResult[] {
  const file = "package.json";
  const results: CheckResult[] = [];
  function issue(id: string, message: string, suggestion: string, severity: "warn" | "fail" = "fail") {
    results.push({ id: "package-" + id, category: "build", severity, file, message, suggestion });
  }
  let pkg;
  try {
    pkg = JSON.parse(text);
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) throw new Error();
  } catch {
    issue("json", "Missing or malformed package.json", "Provide a valid JSON object in the project root.");
    return results;
  }
  for (const key of ["name", "version"]) {
    if (typeof pkg[key] !== "string" || !pkg[key].trim())
      issue(key, "Missing or invalid " + key, "Set a non-empty " + key + " field.");
  }
  for (const key of ["build", "start", "test"]) {
    const script = pkg.scripts?.[key];
    const fix = "Configure scripts." + key + " to run a real command.";
    if (typeof script !== "string") issue(key, "Missing or invalid scripts." + key, fix);
    else if (!script.trim() || script.split(/&&|\|\||;/).every((part: string) => placeholder.test(part.trim())))
      issue(key, "Empty or placeholder scripts." + key, fix, "warn");
  }
  const engine = pkg.engines?.node;
  if (typeof engine !== "string" || !engine.trim() || !validRange(engine) || !intersects(engine, ">=20.19.0"))
    issue("node", "Missing or incompatible engines.node", "Use a valid semver range supporting Node.js 20.19.0 or newer.");
  if (!hasLockfile) issue("lockfile", "Missing dependency lockfile", "Commit the lockfile from your package manager.", "warn");
  if (!pkg.dependencies || typeof pkg.dependencies !== "object" || Array.isArray(pkg.dependencies) || !Object.keys(pkg.dependencies).length)
    issue("dependencies", "No production dependencies", "Check that runtime packages are listed under dependencies.", "warn");
  return results.length ? results : [{ id: "package-ready", category: "build", severity: "pass", file,
    message: "Package configuration ready", suggestion: "Verify a clean install and build in CI." }];
}
