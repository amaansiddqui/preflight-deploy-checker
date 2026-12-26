import type { Category, PreflightReport } from "../core/types";

const categories: Category[] = ["env", "proxy", "migration", "build"];
const points = { pass: 25, warn: 12.5, fail: 0 };

// Weight each category equally, regardless of how many files or proxy targets it has.
export function readiness(report: PreflightReport) {
  return Math.round(categories.reduce((total, category) => {
    const findings = report.results.filter(item => item.category === category);
    return total + (findings.length ? findings.reduce((n, item) => Math.min(n, points[item.severity]), 25) : 0);
  }, 0));
}
