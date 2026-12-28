import { readFileSync } from "node:fs";
import { describe, test, expect } from "vitest";
import { blankExample, envGuard, exampleKeys } from "../src/core/envGuard";
import { proxyPortCheck } from "../src/core/proxyPortCheck";
import { migrationLint } from "../src/core/migrationLint";
import { packageCheck } from "../src/core/packageCheck";
import { jsonReport, markdownReport, report } from "../src/core/types";

const fixture = (file: string) => readFileSync("tests/fixtures/" + file, "utf8");

test("fixture passes all categories", () => {
  expect(report([
    ...envGuard(fixture("server.js"), exampleKeys(fixture(".env.example"))),
    ...proxyPortCheck(fixture("nginx.conf"), 3000),
    ...migrationLint(fixture("001.sql")),
    ...packageCheck(fixture("package.json"), true)
  ]).counts).toEqual({ pass: 4, warn: 0, fail: 0 });
});

describe("environment", () => {
  test("ignores multiline value content, quoted hashes, comments, escapes and exports", () => {
    const value = '# OMIT=\r\nexport TEXT = "first # \\"\nNESTED=\nend" # note\nB=\'a # b\'\nC= # note';
    expect(exampleKeys(value)).toEqual(["TEXT", "B", "C"]);
    expect(blankExample(value)).toBe("\nTEXT=\n\n\nB=\nC=");
    expect(envGuard("process.env.TEXT + process.env.B", value)).toMatchObject([
      { id: "env-unused", file: ".env.example", severity: "warn", line: 6 }
    ]);
  });

  test("deduplicates uses per file and reports first line across JavaScript and TypeScript", () => {
    const code = [
      { file: "src/app.ts", text: "// process.env.NONE\nprocess.env['DB'].length;\nprocess.env.DB;" },
      { file: "ui.jsx", text: "const x = <div>{import.meta.env.VITE_API}</div>;" }
    ];
    expect(envGuard(code, "OLD=")).toMatchObject([
      { id: "env-missing", message: "Missing key: DB", severity: "fail", file: "src/app.ts", line: 2 },
      { id: "env-missing", message: "Missing key: VITE_API", file: "ui.jsx", line: 1 },
      { id: "env-unused", file: ".env.example", line: 1 }
    ]);
    expect(envGuard(code, "DB=\nVITE_API=")[0].severity).toBe("pass");
  });

  test("recognizes optional chains, aliases and template expressions while ignoring dynamic keys and strings", () => {
    const code = [
      "const { API: endpoint } = process.env;",
      "const title = `Hello ${process.env.NEXT_PUBLIC_TITLE}`;",
      "const url = import.meta.env?.['VITE_URL'];",
      "process['env'].OTHER; process.env[key]; 'process.env.IGNORE'; /* process.env.OMIT */"
    ].join("\n");
    expect(envGuard(code, ["API", "NEXT_PUBLIC_TITLE", "VITE_URL", "OTHER"])[0].severity).toBe("pass");
  });

  test("ignores default keys, custom keys and safely reports unparseable code", () => {
    expect(envGuard("process.env.NODE_ENV; process.env.HOME; process.env.X;", "PORT=\nPWD=", ["X"])[0].severity).toBe("pass");
    expect(envGuard("const = ", "")[0].id).toBe("env-parse");
    expect(envGuard("", [])[0].severity).toBe("warn");
  });
});

describe("reverse proxy", () => {
  test("resolves all active servers, including upstream definitions in a different file", () => {
    const results = proxyPortCheck([
      { file: "nginx.conf", text: fixture("nginx.conf").replace("127.0.0.1:3000", "api") },
      { file: "pool.conf", text: "upstream api {\n server 127.0.0.1:3000;\n server localhost:4000 weight=2; server localhost:4001 down; }" }
    ], 3000);
    expect(results).toMatchObject([{ file: "pool.conf", line: 2, severity: "pass" }, { line: 3, severity: "fail" }]);
  });
  test("checks multiple Apache directives without counting ProxyPassReverse", () => {
    const config = [
      "<VirtualHost *:80>", "ProxyPreserveHost On", "ProxyAddHeaders On",
      "RequestHeader set X-Forwarded-Proto https", 'ProxyPass "/health" "http://0.0.0.0:3000/health"',
      "ProxyPass / http://localhost:4000/", "ProxyPassReverse / http://localhost:4000/", "</VirtualHost>"
    ].join("\n");
    expect(proxyPortCheck(config, 3000)).toMatchObject([{ severity: "pass", line: 5 }, { severity: "fail", line: 6 }]);
  });
  test("keeps siblings isolated and detects missing headers and health checks", () => {
    const config = fixture("nginx.conf") + "\n# proxy_pass http://localhost:4000;\nserver { location / { proxy_pass http://localhost:3000; }}";
    const results = proxyPortCheck(config, 3000);
    expect(results.map(r => r.id)).toEqual(["proxy-port", "proxy-port", "proxy-headers", "proxy-health"]);
    expect(results[2].message).toContain("Host, X-Forwarded-For, X-Forwarded-Proto");
  });
  test("supports default HTTP(S) ports and warns on dynamic or missing configs", () => {
    expect(proxyPortCheck("proxy_pass https://localhost;", 443)[0].severity).toBe("pass");
    expect(proxyPortCheck("proxy_pass http://localhost;", 80)[0].severity).toBe("pass");
    expect(proxyPortCheck("proxy_pass http://localhost:$port;", 3000)[0].id).toBe("proxy-unresolved");
    expect(proxyPortCheck("", 3000)[0].severity).toBe("warn");
    expect(proxyPortCheck("", 65536)[0].severity).toBe("fail");
  });
  test("inherits Nginx headers until a child overrides the set", () => {
    const inherited = fixture("nginx.conf").replace("  location / {", "").replace("    proxy_pass", "  location / { proxy_pass");
    expect(proxyPortCheck(inherited, 3000)).toHaveLength(1);
    const local = inherited.replace("proxy_pass", "proxy_set_header Host $host; proxy_pass");
    expect(proxyPortCheck(local, 3000)[1].message).toBe("Missing headers: X-Forwarded-For, X-Forwarded-Proto");
  });
});

describe("SQL migrations", () => {
  test("preserves exact line numbers and returns each statement type", () => {
    const sql = "-- DROP TABLE ignored;\nDROP /* note */ TABLE old;\ndrop DATABASE db;\nTRUNCATE t;\nDELETE FROM a;\nUPDATE b SET v=0;\nALTER TABLE b\n DROP COLUMN old;";
    expect(migrationLint(sql, "001.sql").map(r => [r.statement, r.line, r.file, r.severity])).toEqual(
      ["DROP TABLE", "DROP DATABASE", "TRUNCATE", "DELETE", "UPDATE", "ALTER TABLE DROP COLUMN"]
        .map((s, i) => [s, i + 2, "001.sql", "fail"]));
  });
  test("ignores nested comments, quoted keywords and semicolons", () => {
    const sql = "/* DROP TABLE x; /* nested */ TRUNCATE t; */\nSELECT 'it''s; DROP DATABASE x', $$UPDATE x;$$; -- DELETE FROM y;\nUPDATE t SET v=1 WHERE id=2; DELETE FROM a WHERE id=1;";
    expect(migrationLint(sql)[0].severity).toBe("pass");
    expect(migrationLint("-- comment only")[0].severity).toBe("warn");
    expect(migrationLint("SELECT * FROM accounts FOR UPDATE; ALTER TABLE x DROP CONSTRAINT c;")[0].severity).toBe("pass");
  });
  test.each(["DELETE FROM t /* WHERE */", "DELETE FROM t USING (SELECT id FROM b WHERE x) b",
    "UPDATE t SET a='WHERE'", "UPDATE t SET a=(SELECT id FROM b WHERE x)"])("rejects misleading WHERE in %s", sql => {
    expect(migrationLint(sql)[0]).toMatchObject({ severity: "fail", message: expect.stringContaining("without WHERE") });
  });
});

describe("package metadata", () => {
  const pkg = JSON.parse(fixture("package.json"));
  test("checks all required fields and handles malformed input", () => {
    expect(packageCheck("{}", true).map(r => r.id)).toEqual(["package-name","package-version","package-build",
      "package-start","package-test","package-node","package-dependencies"]);
    for (const input of ["{", "[]", "null"]) expect(packageCheck(input, false)[0].id).toBe("package-json");
  });
  test.each(["<20", "18.x", "not-a-range", "   ", ">=22 <19"])("rejects incompatible range %s", node => {
    expect(packageCheck(JSON.stringify({ ...pkg, engines: { node } }), true)[0].severity).toBe("fail");
  });
  test.each(["^20.19.0 || >=22", ">=20", "22.x"])("allows compatible range %s", node => {
    expect(packageCheck(JSON.stringify({ ...pkg, engines: { node } }), true)[0].severity).toBe("pass");
  });
  test("warns on empty scripts, placeholders, missing dependencies and lockfile", () => {
    const text = JSON.stringify({ ...pkg, dependencies: {}, scripts: { build: "  ", start: "TODO", test: 'echo "Error: no test specified" && exit 1' } });
    const results = packageCheck(text, false);
    expect(results.map(r => r.id)).toEqual(["package-build","package-start","package-test","package-lockfile","package-dependencies"]);
    expect(results.every(r => r.severity === "warn")).toBe(true);
  });
});

test("JSON and Markdown only export report fields and never assignment or SQL values", () => {
  const result = report([...envGuard("process.env.API;", "OTHER=example-marker"), ...migrationLint("DELETE FROM example_table;")]);
  expect(JSON.parse(jsonReport(result))).toEqual(result);
  expect(result).toMatchObject({ status: "fail", counts: { fail: 2, warn: 1, pass: 0 } });
  expect(markdownReport(result)).toContain("app.tsx:1");
  expect(markdownReport(result)).toContain("0 pass · 1 warn · 2 fail");
  for (const output of [jsonReport(result), markdownReport(result)]) expect(output).not.toMatch(/example-marker|example_table/);
});
