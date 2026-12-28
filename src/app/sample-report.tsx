"use client";

import { useState } from "react";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { locationOf, type PreflightReport } from "../core/types";
import { readiness } from "./score";

export function SampleReport({ before, after, sql }: { before: PreflightReport; after: PreflightReport; sql: string }) {
  const [fixed, setFixed] = useState(false);
  const report = fixed ? after : before;
  const migration = report.results.find(row => row.category === "migration")!;
  const Icon = { pass: CircleCheck, warn: TriangleAlert, fail: CircleX }[migration.severity];
  return <div className="card sample" aria-live="polite">
    <div>
      <div className="font-mono text-xs muted">{locationOf(migration)} · {migration.id}</div>
      <h3 data-tone={migration.severity}><Icon size={18}/>{migration.message}</h3>
      <p>{migration.suggestion}</p>
      {fixed && <pre><code>{sql}</code></pre>}
    </div>
    <div className="flex flex-col gap-3">
      <strong className="font-mono text-sm">{readiness(report)} / 100 · {report.counts.pass} Pass · {report.counts.warn} Warn · {report.counts.fail} Fail</strong>
      <button className="action" onClick={() => setFixed(!fixed)}>{fixed ? "Reset example" : "Add sample migration"}</button>
    </div>
  </div>;
}
