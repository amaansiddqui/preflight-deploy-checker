import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { jsonReport, locationOf, type PreflightReport } from "../core/types";
import { scan } from "./scan";

const usage = "npm run check -- [--dir <path>] [--port <1-65535>] [--format text|json] [--fail-on fail|warn]";

function renderText({ results, counts }: PreflightReport) {
  const colors = { fail: 31, warn: 33, pass: 32 };
  for (const row of results) {
    const label = row.severity.toUpperCase();
    const icon = process.stdout.isTTY && process.stdout.hasColors()
      ? "\x1b[" + colors[row.severity] + "m" + label + "\x1b[0m" : label;
    console.log(icon, row.id, locationOf(row), "-", row.message);
    if (row.severity !== "pass") console.log("     " + row.suggestion);
  }
  console.log(counts.pass, "pass |", counts.warn, "warn |", counts.fail, "fail");
}

function main(args: string[]) {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, options: {
      dir: { type: "string" }, port: { type: "string" },
      format: { type: "string", default: "text" },
      "fail-on": { type: "string", default: "fail" }, help: { type: "boolean", short: "h" }
    }
  });
  if (values.help) { console.log(usage); return 0; }
  const port = values.port ?? positionals[1] ?? "3000";
  const dir = values.dir ?? positionals[0] ?? ".";
  if (!dir || positionals.length > 2 || (values.dir !== undefined && positionals.length) ||
      (values.port !== undefined && positionals[1] !== undefined) ||
      !/^\d+$/.test(port) || +port < 1 || +port > 65535 ||
      !["text", "json"].includes(values.format) || !["warn", "fail"].includes(values["fail-on"])) throw new Error();
  const result = scan(resolve(dir), Number(port));
  if (values.format === "json") console.log(jsonReport(result));
  else renderText(result);
  return result.status === "fail" || (values["fail-on"] === "warn" && result.status === "warn") ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch {
  console.error("Cannot run checks. Verify arguments, directory access and .preflightrc.json.\n" + usage);
  process.exitCode = 2;
}
