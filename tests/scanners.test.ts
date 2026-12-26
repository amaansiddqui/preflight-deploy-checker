import { readFileSync } from "node:fs";
import { test, expect } from "vitest";
import { envGuard, exampleKeys } from "../src/core/envGuard";
import { proxyPortCheck } from "../src/core/proxyPortCheck";
import { migrationLint } from "../src/core/migrationLint";
import { packageCheck } from "../src/core/packageCheck";
import { report } from "../src/core/types";

const fixture = (file: string) => readFileSync("tests/fixtures/" + file, "utf8");

test("fixture passes all categories", () => {
  expect(report([
    ...envGuard(fixture("server.js"), exampleKeys(fixture(".env.example"))),
    ...proxyPortCheck(fixture("nginx.conf"), 3000),
    ...migrationLint(fixture("001.sql")),
    ...packageCheck(fixture("package.json"))
  ]).counts).toEqual({ pass: 4, warn: 0, fail: 0 });
});

test("only extracts key names and deduplicates missing references", () => {
  expect(exampleKeys("# IGNORE=\nexport PORT=3000")).toEqual(["PORT"]);
  expect(envGuard("process.env.X + process.env.X", [])).toEqual([
    { category: "env", severity: "fail", message: "Missing key: X" }
  ]);
});

test("Apache and nginx mismatches, HTTP defaults and invalid ports", () => {
  expect(proxyPortCheck("ProxyPass / http://localhost:8080/", 3000)[0].severity).toBe("fail");
  expect(proxyPortCheck(fixture("nginx.conf"), 8080)[0].severity).toBe("fail");
  expect(proxyPortCheck("proxy_pass https://localhost;", 443)[0].severity).toBe("pass");
  expect(proxyPortCheck("", 65536)[0].severity).toBe("fail");
});

test("absent optional inputs warn", () => {
  expect(report([...envGuard("", []), ...proxyPortCheck("", 3000), ...migrationLint("")]).counts.warn).toBe(3);
});

test("flags each destructive statement and ignores misleading WHERE", () => {
  const sql = "DROP /* note */ TABLE old; truncate logs; DELETE FROM users /* WHERE */; DELETE FROM a USING (SELECT * FROM b WHERE x) b;";
  expect(report(migrationLint(sql)).counts.fail).toBe(4);
  expect(migrationLint("SELECT 'DROP TABLE x;'; -- TRUNCATE t")[0].severity).toBe("pass");
});

test("requires all package fields and handles malformed JSON", () => {
  expect(packageCheck("{}").map(r => r.message.split(" ").pop())).toEqual(
    ["name", "version", "scripts.build", "scripts.start", "engines.node"]);
  expect(packageCheck("{")[0].severity).toBe("fail");
  expect(packageCheck('{"name":"  "}')[0].severity).toBe("fail");
});
