import { readFileSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { POST } from "../src/app/api/scan-repo/route";
import { classifyPath, maxBytes, parseRepoUrl, parseScanRequest, selectFiles } from "../src/core/githubScan";
import { sample } from "../src/app/dashboard";

const repoUrl = "https://github.com/example/web-app";
const api = "https://api.github.com/repos/example/web-app";
const raw = "https://raw.githubusercontent.com/example/web-app/refs/heads/";
const blob = (path: string, size = 120) => ({ path, size, type: "blob", mode: "100644" });

function post(body: unknown) {
  return POST(new Request("http://localhost/api/scan-repo", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body)
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe("public repo URL and options", () => {
  test.each(["", "/", ".git", ".git/"])("normalizes suffix %s", suffix => {
    expect(parseRepoUrl(repoUrl + suffix)).toBe("example/web-app");
  });

  test.each([
    "http://github.com/user/project", "https://other.com/user/project", "https://github.com.evil.test/a/b",
    "https://github.com/settings/profile", "https://github.com/orgs/example",
    "https://user@github.com/a/b", "https://github.com:443/a/b", "https://github.com/a",
    repoUrl + "/tree/private", repoUrl + "/settings", repoUrl + "?branch=main", repoUrl + "#secret",
    "https://github.com/org/..", "https://github.com/user/%2e%2e", "https://github.com/user/.git",
    "https://github.com/-user/app", "https://github.com/org//app", "https://github.com/org/my repo"
  ])("rejects invalid URL %s", url => {
    expect(parseRepoUrl(url)).toBeNull();
  });

  test("accepts branch names with slashes and defaults to port 3000", () => {
    expect(parseScanRequest({ repoUrl, branch: "feature/check-1.1" })).toEqual({
      repo: "example/web-app", branch: "feature/check-1.1", port: 3000
    });
  });

  test("malformed bodies, private paths and invalid options fail before network access", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    for (const body of ["{", null, {}, [], { repoUrl: 1 }, { repoUrl, token: "unused" },
      { repoUrl: repoUrl + "/private/file" }, { repoUrl, branch: "../main" }, { repoUrl, branch: "main?x" },
      { repoUrl, branch: "release//new" }, { repoUrl, branch: null }, { repoUrl, branch: "a".repeat(5000) },
      ...[0, -1, 65536, 1.2, "3000", null].map(port => ({ repoUrl, port }))]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("repository file selection", () => {
  test("only named templates are eligible and live env variants are never code or config", () => {
    for (const name of [".env.example", ".env.sample", "api/.env.template"])
      expect(classifyPath(name)).toBe("example");
    for (const name of [".env", ".env.local", ".env.production", "nested/.ENV.local", ".env.test.js",
      ".env.production.conf", "db/.env.sql", ".env.example.ts", ".env.local/code.js", "src/../.env.example",
      "src/%2e%2e/x.ts", "src/\\x.js"]) expect(classifyPath(name)).toBeNull();
  });

  test("selects SQL only in migration paths and skips generated files, links and submodules", () => {
    const paths = ["package.json", "servers/nginx-site.conf", "httpd.conf", "apache-vhost.conf",
      "migrations/a.sql", "prisma/migrations/v1/migration.sql", "db/b.sql", "app/sql/c.sql",
      "index.js", "src/view.tsx", "src/api.ts", "src/entry.jsx", "worker.mjs"];
    const ignored = ["query.sql", "app/package.json", "node_modules/a.js", "src/.next/b.ts", "dist/c.ts",
      "tests/d.js", "build/bundle.js", "view.test.ts", "src/schema.d.ts"];
    const selection = selectFiles([...paths, ...ignored].map(p => blob(p)).concat([
      { ...blob("link.js"), mode: "120000" }, { ...blob("sub.js"), type: "commit" }
    ]));
    expect(selection.files.map(f => f.path).sort()).toEqual(paths.sort());
    expect(selection.skippedFiles).toBe(0);
  });

  test("enforces file count, byte and source limits while prioritizing manifest and templates", () => {
    const selection = selectFiles([
      ...Array.from({ length: 32 }, (_, i) => blob("db/" + i + ".sql")),
      ...Array.from({ length: 23 }, (_, i) => blob(i + ".js")),
      blob("big.conf", maxBytes + 1), blob("package.json", maxBytes), blob(".env.example")
    ]);
    expect(selection.files).toHaveLength(40);
    expect(selection.files.filter(f => f.kind === "code")).toHaveLength(15);
    expect(selection.files.slice(0, 2).map(f => f.path)).toEqual(["package.json", ".env.example"]);
    expect(selection.skippedFiles).toBe(18);
    for (const name of ["package-lock.json", "pnpm-lock.yaml", "yarn.lock"]) {
      expect(selectFiles([blob(name, 900000)])).toMatchObject({ hasLockfile: true, files: [] });
    }
  });

  test("a large config directory cannot crowd out the other categories", () => {
    const { files } = selectFiles([...Array.from({ length: 44 }, (_, i) => blob(i + ".conf")),
      blob("db/001.sql"), blob("app.js"), blob(".env.example"), blob("package.json")]);
    expect(files).toHaveLength(40);
    expect(new Set(files.map(f => f.kind)).size).toBe(5);
  });
});

describe("GitHub route", () => {
  test("POST scans fixture files through GitHub HTTP and changes with each repository revision", async () => {
    const files = new Map([
      ["package.json", "package.json"], [".env.example", ".env.example"], ["src/server.js", "server.js"],
      ["deploy/nginx.conf", "nginx.conf"], ["prisma/migrations/v1/migration.sql", "001.sql"]
    ].map(([path, fixture]) => [path, readFileSync("tests/fixtures/" + fixture, "utf8")]));
    const paths = [...files.keys(), "pnpm-lock.yaml", ".env", ".env.production", "app/.env.local"];
    const fetcher = vi.fn<typeof fetch>(async url => {
      if (url === api) return Response.json({ private: false, default_branch: "release" });
      if (url === api + "/git/trees/release?recursive=1") return Response.json({ tree: paths.map(p => blob(p)) });
      for (const [path, text] of files) if (url === raw + "release/" + path) return new Response(text);
      throw new Error("Unexpected request");
    });
    vi.stubGlobal("fetch", fetcher);
    expect(await (await post({ repoUrl })).json()).toMatchObject({
      repo: "example/web-app", branch: "release", filesScanned: 5, skippedFiles: 0,
      status: "pass", counts: { pass: 4, warn: 0, fail: 0 }
    });
    files.set("src/server.js", files.get("src/server.js") + "\nprocess.env.WAREHOUSE;");
    files.set("prisma/migrations/v1/migration.sql", "-- changed\nDROP TABLE shipments;");
    paths.splice(paths.indexOf("pnpm-lock.yaml"), 1);
    const response = await post({ repoUrl, port: 8080 });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "fail", counts: { pass: 0, warn: 1, fail: 3 }, filesScanned: 5, skippedFiles: 0,
      results: [
        { file: "src/server.js", message: "Missing key: WAREHOUSE" },
        { file: "deploy/nginx.conf", message: "Proxy port 3000 differs from PORT 8080" },
        { file: "prisma/migrations/v1/migration.sql", line: 2, statement: "DROP TABLE" },
        { file: "package.json", id: "package-lockfile" }
      ]
    });
    expect(fetcher).toHaveBeenCalledTimes(14);
  });

  test("empty selections and network failures never produce a report", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ tree: [blob(".env.local"), blob("yarn.lock")] }))
      .mockResolvedValueOnce(Response.json({ tree: [blob("src/main.ts")] }))
      .mockRejectedValueOnce(new Error("internal details"));
    vi.stubGlobal("fetch", fetcher);
    for (const status of [422, 502]) {
      const response = await post({ repoUrl, branch: "main" });
      expect(response.status).toBe(status);
      const data = await response.json();
      expect(data.error).toMatch(status === 422 ? /No supported/ : /could not read/i);
      expect(data.error).not.toContain("internal details");
      expect(data.results).toBeUndefined();
    }
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  test("scans the default branch in memory, exports metadata and omits raw inputs", async () => {
    const passing = sample("passing");
    const content: Record<string, string> = {
      "package.json": passing.manifest, ".env.sample": passing.example + "\nEXTRA=example-marker",
      "src/index.ts": passing.code, "nginx config.conf": passing.proxy, "db/change.sql": passing.sql
    };
    const tree = [...Object.keys(content), "package-lock.json", ".env", "api/.env.local", "tests/skip.ts"].map(p => blob(p));
    const fetcher = vi.fn<typeof fetch>(async (url, options) => {
      expect(options).toMatchObject({ cache: "no-store", credentials: "omit", redirect: "error" });
      if (url === api) return Response.json({ private: false, default_branch: "trunk" });
      if (url === api + "/git/trees/trunk?recursive=1") return Response.json({ tree });
      const file = decodeURIComponent(String(url).slice((raw + "trunk/").length));
      if (!(file in content)) throw new Error("Unexpected file");
      return new Response(content[file]);
    });
    vi.stubGlobal("fetch", fetcher);
    const response = await post({ repoUrl });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const data = await response.json();
    expect(data).toMatchObject({ repo: "example/web-app", branch: "trunk", filesScanned: 5,
      skippedFiles: 0, status: "warn", counts: { warn: 1, fail: 0, pass: 3 } });
    expect(data.results[0]).toMatchObject({ id: "env-unused", file: ".env.sample", line: 9 });
    expect(JSON.stringify(data)).not.toMatch(/example-marker|const database|storefront-api|UPDATE users/);
    expect(fetcher).toHaveBeenCalledTimes(7);
    expect(fetcher.mock.calls.map(([url]) => url)).toContain(raw + "trunk/nginx%20config.conf");
  });

  test("uses the supplied branch and port and rejects oversized bodies even with stale tree sizes", async () => {
    const fetcher = vi.fn<typeof fetch>(async url => {
      if (url === api + "/git/trees/feat%2Fnew?recursive=1")
        return Response.json({ tree: [blob("nginx.conf"), blob("db/large.sql"), blob("db/huge.sql", maxBytes+1)] });
      if (url === raw + "feat/new/nginx.conf") return new Response(sample("passing").proxy);
      if (url === raw + "feat/new/db/large.sql") return new Response("x".repeat(maxBytes + 1));
      throw new Error("Unexpected URL");
    });
    vi.stubGlobal("fetch", fetcher);
    const data = await (await post({ repoUrl, branch: "feat/new", port: 8080 })).json();
    expect(data).toMatchObject({ filesScanned: 1, skippedFiles: 2, branch: "feat/new" });
    expect(data.results).toContainEqual(expect.objectContaining({ id: "proxy-port", severity: "fail", file: "nginx.conf" }));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  test("maps combined declaration lines back to their own templates", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.startsWith(api)) return Response.json({ tree: [blob(".env.sample"), blob("app/.env.template")] });
      return new Response(url.endsWith(".sample") ? "A=\n" : "\nB=");
    });
    const data = await (await post({ repoUrl, branch: "main" })).json();
    expect(data.results.slice(0, 2)).toMatchObject([
      { file: ".env.sample", line: 1 }, { file: "app/.env.template", line: 2 }
    ]);
  });

  test.each([403, 404, 429, 500])("returns a safe error for upstream HTTP %i", async status => {
    vi.stubGlobal("fetch", async () => new Response("untrusted details", { status }));
    const response = await post({ repoUrl });
    expect(response.status).toBe(status === 500 ? 502 : status);
    const { error } = await response.json();
    expect(error).not.toContain("untrusted");
    if (status === 403 || status === 429) expect(error).toMatch(/rate limit/i);
    if (status === 404) expect(error).toMatch(/not found/i);
  });

  test("rejects private metadata and incomplete trees without downloading files", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ private: true }))
      .mockResolvedValueOnce(Response.json({ truncated: true, tree: [blob("app.ts")] }));
    vi.stubGlobal("fetch", fetcher);
    expect((await post({ repoUrl })).status).toBe(400);
    expect((await post({ repoUrl, branch: "main" })).status).toBe(422);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
