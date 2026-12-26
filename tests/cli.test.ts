import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, expect, test } from "vitest";
import { scan } from "../src/cli/scan";

const root = mkdtempSync(join(tmpdir(), "preflight-test-"));
const dir = join(root, "service");
cpSync("tests/fixtures", dir, { recursive: true });
afterAll(() => rmSync(root, { recursive: true, force: true }));

function run(...args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", "src/cli/index.ts", ...args],
    { encoding: "utf8", timeout: 20000 });
}

test("excludes generated folders, test files and live env variants, and supports config ignores", () => {
  for (const path of ["node_modules", ".next", ".git", "build", "dist", "src/legacy"]) {
    mkdirSync(join(dir, path), { recursive: true });
    writeFileSync(join(dir, path, "bad.ts"), "process.env.SKIPPED");
  }
  writeFileSync(join(dir, ".env.local.ts"), "process.env.SKIPPED");
  writeFileSync(join(dir, "skip.test.ts"), "process.env.SKIPPED");
  writeFileSync(join(dir, "src", "app.ts"), "process.env.RUNTIME");
  writeFileSync(join(dir, "bad.sql"), "DROP DATABASE test;");
  writeFileSync(join(dir, ".preflightrc.json"), JSON.stringify({
    ignorePaths: ["src/legacy/**"], ignoreEnvKeys: ["RUNTIME"], ignoreRules: ["migration-drop-database"]
  }));
  expect(scan(dir, 3000).counts).toEqual({ pass: 4, warn: 0, fail: 0 });
});

test("defaults to the current directory without treating terminal controls as deployment keys", () => {
  const current = run("--format", "json");
  expect(current.status).toBe(0);
  expect(JSON.parse(current.stdout)).toEqual(scan(resolve("."), 3000));
}, 30000);

test("CLI returns plain text or valid JSON and applies thresholds", () => {
  const fixture = resolve("tests/fixtures");
  const clean = run("--dir", fixture, "--format", "text");
  expect(clean.status).toBe(0);
  expect(clean.stdout).toContain("4 pass | 0 warn | 0 fail");
  expect(clean.stdout).not.toContain("\x1b");
  const fail = run("--dir", fixture, "--port", "8000", "--format=json");
  expect(fail.status).toBe(1);
  expect(JSON.parse(fail.stdout)).toEqual(scan(fixture, 8000));
  const warnings = join(root, "warnings");
  cpSync(fixture, warnings, { recursive: true });
  writeFileSync(join(warnings, "nginx.conf"), "proxy_pass http://localhost:3000;");
  expect(run(warnings, "3000").status).toBe(0);
  expect(run("--dir", warnings, "--fail-on", "warn").status).toBe(1);
}, 60000);

test("rejects malformed configuration and invalid arguments without echoing their contents", () => {
  const bad = join(root, "bad");
  mkdirSync(bad);
  writeFileSync(join(bad, ".preflightrc.json"), '{"ignoreRules":"invalid-marker"}');
  expect(() => scan(bad, 3000)).toThrow();
  const config = run("--dir", bad);
  expect(config.status).toBe(2);
  expect(config.stderr).not.toContain("invalid-marker");
  expect(run("--port", "70000").status).toBe(2);
  expect(run("--format", "csv").status).toBe(2);
  expect(run("--fail-on", "pass").status).toBe(2);
}, 60000);
