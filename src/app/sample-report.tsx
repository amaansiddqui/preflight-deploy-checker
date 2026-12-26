"use client";

import { useState } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";
import type { PreflightReport } from "../core/types";
import { readiness } from "./score";

export function SampleReport({ before, after }: { before: PreflightReport; after: PreflightReport }) {
  const [fixed, setFixed] = useState(false);
  const report = fixed ? after : before;
  const migration = report.results.find(row => row.category === "migration")!;
  return <div className="card sample" aria-live="polite">
    <div>
      <div className="font-mono text-xs muted">migration.sql · {migration.id}</div>
      <h3 data-tone={migration.severity}>{fixed ? <CircleCheck size={18}/> : <TriangleAlert size={18}/>}{migration.message}</h3>
      <p>{fixed ? migration.suggestion : "The SQL input is empty. Add a migration to check it before release."}</p>
      {fixed && <pre><code>UPDATE users SET status = 'active' WHERE status IS NULL;</code></pre>}
    </div>
    <div className="flex flex-col gap-3">
      <strong className="font-mono text-sm">{readiness(report)} / 100 · {report.counts.pass} Pass · {report.counts.warn} Warn</strong>
      <button className="action" onClick={() => setFixed(!fixed)}>{fixed ? "Reset example" : "Add sample migration"}</button>
    </div>
  </div>;
}
