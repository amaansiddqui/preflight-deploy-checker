import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { envGuard, exampleKeys } from "../core/envGuard";
import { proxyPortCheck } from "../core/proxyPortCheck";
import { migrationLint } from "../core/migrationLint";
import { packageCheck } from "../core/packageCheck";
import { report } from "../core/types";

function scan(root: string, port: number) {
  const source: string[] = [], configs: string[] = [], migrations: string[] = [];
  let manifest = "", keys: string[] = [];
  function visit(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name;
      const path = join(dir, name);
      if (entry.isDirectory()) {
        if (!["node_modules", ".git", ".next", "dist", "coverage", "tests", "__tests__", "out"].includes(name))
          visit(path);
        continue;
      }
      if (!entry.isFile()) continue;
      const read = () => readFileSync(path, "utf8");
      if (dir === root && name === ".env.example") keys = exampleKeys(read());
      else if (name.startsWith(".env")) continue;
      else if (dir === root && name === "package.json") manifest = read();
      else if (/\.[cm]?[jt]sx?$/i.test(name) && !/\.(test|spec)\./.test(name)) source.push(read());
      else if (/\.conf$|^\.htaccess$/i.test(name)) configs.push(read());
      else if (/\.sql$/i.test(name)) migrations.push(read());
    }
  }
  visit(root);
  return report([
    ...envGuard(source.join("\n"), keys),
    ...proxyPortCheck(configs.join("\n"), port),
    ...migrationLint(migrations.join("\n;\n")),
    ...packageCheck(manifest)
  ]);
}

try {
  const { results, counts } = scan(resolve(process.argv[2] ?? "."), Number(process.argv[3] ?? 3000));
  for (const row of results) console.log(row.severity.toUpperCase(), row.category, "-", row.message);
  console.log(counts.pass, "pass |", counts.warn, "warn |", counts.fail, "fail");
  process.exitCode = counts.fail ? 1 : 0;
} catch {
  console.error("FAIL - Cannot read target directory or files");
  process.exitCode = 1;
}
