export type Severity = "pass" | "warn" | "fail";
export type Category = "env" | "proxy" | "migration" | "build";
export interface CheckResult {
  category: Category;
  severity: Severity;
  message: string;
}
export interface PreflightReport {
  results: CheckResult[];
  counts: Record<Severity, number>;
}

export function report(results: CheckResult[]): PreflightReport {
  const counts = { pass: 0, warn: 0, fail: 0 };
  for (const result of results) counts[result.severity]++;
  return { results, counts };
}
