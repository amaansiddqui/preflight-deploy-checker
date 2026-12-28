import type { Category, CheckResult } from "../core/types";

const points = { pass: 100, warn: 50, fail: 0 };

// Only evaluated categories count, each weighted equally regardless of file count.
export function readiness(report: { results: Pick<CheckResult, "category" | "severity">[] }) {
  const scores = new Map<Category, number>();
  for (const { category, severity } of report.results) {
    scores.set(category, Math.min(scores.get(category) ?? 100, points[severity]));
  }
  if (!scores.size) return null;
  return Math.round([...scores.values()].reduce((sum, score) => sum + score, 0) / scores.size);
}
