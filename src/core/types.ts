export type Severity = "pass" | "warn" | "fail";
export type Category = "env" | "proxy" | "migration" | "build";
export interface SourceFile {
  file: string;
  text: string;
}
export interface CheckResult {
  id: string;
  category: Category;
  severity: Severity;
  message: string;
  suggestion: string;
  file: string;
  line?: number;
  statement?: string;
}
export interface PreflightReport {
  status: Severity;
  results: CheckResult[];
  counts: Record<Severity, number>;
}

export function report(results: CheckResult[]): PreflightReport {
  const counts = { pass: 0, warn: 0, fail: 0 };
  for (const result of results) counts[result.severity]++;
  const status = counts.fail ? "fail" : counts.warn || !results.length ? "warn" : "pass";
  return { status, results, counts };
}

export function jsonReport(value: PreflightReport) {
  return JSON.stringify(value, null, 2);
}

export function locationOf({ file, line }: CheckResult) {
  return line ? file + ":" + line : file;
}

export function markdownReport({ status, results, counts }: PreflightReport) {
  return [
    "## Preflight · " + status.toUpperCase(),
    counts.pass + " pass · " + counts.warn + " warn · " + counts.fail + " fail",
    "",
    ...results.map(r => "- **" + r.severity.toUpperCase() + "** " + r.message +
      " (`" + locationOf(r).replace(/[`\r\n]/g, "") + "`) — " + r.suggestion)
  ].join("\n");
}
