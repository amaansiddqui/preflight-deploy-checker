import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import picomatch from "picomatch";
import { blankExample } from "../core/envGuard";
import { preflight, type Ignore, type ScanInput } from "../core/preflight";

const excluded = new Set(["node_modules", ".git", ".next", "dist", "build", "coverage", "tests", "__tests__", "out"]);
const locks = new Set(["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"]);
interface Config extends Ignore { ignorePaths?: string[] }

function parseConfig(text: string): Config {
  const config = JSON.parse(text);
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error();
  for (const [key, list] of Object.entries(config)) {
    if (!["ignorePaths", "ignoreRules", "ignoreEnvKeys"].includes(key) ||
        !Array.isArray(list) || list.some(item => typeof item !== "string" || !item.trim())) throw new Error();
  }
  return config;
}

export function scan(root: string, port: number) {
  const entries = readdirSync(root, { withFileTypes: true });
  const rc = entries.find(entry => entry.name === ".preflightrc.json");
  if (rc && !rc.isFile()) throw new Error();
  const options = rc ? parseConfig(readFileSync(join(root, rc.name), "utf8")) : {};
  const patterns = options.ignorePaths?.map(path => path.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, ""));
  const ignored = patterns?.length ? picomatch(patterns, { dot: true, nonegate: true }) : () => false;
  const input: ScanInput = { code: [], configs: [], migrations: [], manifest: "", example: "", port, hasLockfile: false };

  function visit(dir: string, entriesHere: typeof entries) {
    for (const entry of entriesHere.sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      const name = entry.name;
      const relative = dir ? dir + "/" + name : name;
      // Never follow links, load live env files or inspect ignored files.
      if (entry.isSymbolicLink() || ignored(relative) || (/^\.env/i.test(name) && relative !== ".env.example")) continue;
      const path = join(root, relative);
      if (entry.isDirectory()) {
        if (!excluded.has(name) && !ignored(relative + "/")) visit(relative, readdirSync(path, { withFileTypes: true }));
        continue;
      }
      if (!entry.isFile()) continue;
      const read = () => readFileSync(path, "utf8");
      const file = relative.replace(/[\x00-\x1f\x7f-\x9f]/g, "?");
      if (relative === ".env.example") input.example = blankExample(read());
      else if (relative === "package.json") input.manifest = read();
      else if (!dir && locks.has(name)) input.hasLockfile = true;
      else if (/\.[cm]?[jt]sx?$/i.test(name) && !/\.(test|spec|d)\./.test(name)) input.code.push({ file, text: read() });
      else if (/\.conf$|^\.htaccess$/i.test(name)) input.configs.push({ file, text: read() });
      else if (/\.sql$/i.test(name)) input.migrations.push({ file, text: read() });
    }
  }
  visit("", entries);
  return preflight(input, options);
}
