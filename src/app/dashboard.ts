import { blankExample } from "../core/envGuard";
import { preflight } from "../core/preflight";
import type { Severity } from "../core/types";

export const tabs = {
  example: ".env.example", code: "App Code", proxy: "Proxy", sql: "SQL Migration", manifest: "package.json"
};
export type Tab = keyof typeof tabs;
export type Filter = Severity | "all";
export type Inputs = Record<Tab, string> & { port: string; lockfile: boolean };

export function sample(mode: "passing" | "broken" | "clear"): Inputs {
  if (mode === "clear") return {
    example: "", code: "", proxy: "", sql: "", manifest: "", port: "3000", lockfile: false
  };
  const ok = mode === "passing";
  return {
    example: ["DATABASE_URL=", "REDIS_URL=", "", "NEXT_PUBLIC_API_URL=", "NEXT_PUBLIC_APP_NAME=", "",
      ok ? "SESSION_KEY=" : "LEGACY_API_URL=", "LOG_LEVEL="].join("\n"),
    code: [
      "const database = process.env.DATABASE_URL;",
      "const cache = process.env.REDIS_URL;",
      "const api = process.env.NEXT_PUBLIC_API_URL;",
      "const app = process.env.NEXT_PUBLIC_APP_NAME;",
      "const session = process.env['SESSION_KEY'];",
      "const level = process.env.LOG_LEVEL;"
    ].join("\n"),
    proxy: [
      "server {",
      "  location /health { return 200; }",
      "  location / {",
      "    proxy_set_header Host $host;",
      "    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;",
      "    proxy_set_header X-Forwarded-Proto $scheme;",
      "    proxy_pass http://localhost:" + (ok ? 3000 : 8080) + ";",
      "  }",
      "}"
    ].join("\n"),
    sql: "ALTER TABLE users ADD COLUMN status TEXT;\n\n" +
      (ok ? "UPDATE users SET status = 'active' WHERE status IS NULL;" : "UPDATE users SET status = 'active';"),
    manifest: JSON.stringify({ name: "storefront-api", version: "1.2.0",
      scripts: { build: "tsc", start: "node dist/index.js", test: "vitest run" },
      engines: { node: ">=20.19" }, dependencies: { express: "^5.1.0" }
    }, null, 2),
    port: "3000", lockfile: true
  };
}

// Keep incomplete key names editable. Strip values before updating React state.
export function sanitizeExample(value: string) {
  return blankExample(value, true);
}

export function dashboardReport(input: Inputs) {
  const files = (file: string, text: string) => text.trim() ? [{ file, text }] : [];
  return preflight({
    code: files("app.tsx", input.code), example: input.example,
    configs: files("nginx.conf", input.proxy),
    migrations: files("migration.sql", input.sql),
    manifest: input.manifest, hasLockfile: input.lockfile, port: Number(input.port)
  }, { providedOnly: true });
}
