"use client";

import { BookmarkPlus, Check } from "lucide-react";
import { SessionContext } from "next-auth/react";
import { useContext, useState } from "react";
import type { PreflightReport } from "../../core/types";
import { summarize } from "../../lib/history";
import { sessionOwner } from "../../lib/account";

export function SaveHistory({ report }: { report: PreflightReport }) {
  const session = useContext(SessionContext);
  const account = session?.status === "authenticated" ? session.data : null;
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ report: PreflightReport; account: typeof account; state: "login" | "saved" | "error" | "invalid" }>();
  const state = feedback?.report === report && feedback.account === account ? feedback.state : undefined;

  async function save() {
    if (!sessionOwner(account) || state === "login") return setFeedback({ report, account, state: "login" });
    const summary = summarize(report);
    if (!summary) return setFeedback({ report, account, state: "invalid" });
    setSaving(true);
    try {
      const response = await fetch("/api/history", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(summary)
      });
      setFeedback({ report, account, state: response.ok ? "saved" : response.status === 401 ? "login" : "error" });
    } catch {
      setFeedback({ report, account, state: "error" });
    } finally {
      setSaving(false);
    }
  }

  return <div className="saveHistory">
    <div className="muted text-xs" role="status">
      {state === "login" ? <><a href="/login?callbackUrl=/dashboard" target="_blank" rel="noopener" className="accent underline">Sign in</a> in a new tab, then return here to save this scan.</> :
        state === "saved" ? <>Saved to <a className="accent underline" href="/history">History</a></> :
        state === "error" ? "Could not save this scan. Please retry." :
        state === "invalid" ? "Unsupported report or more than 2,000 findings. Export JSON instead." :
        "Save only the source, score, counts and check summaries."}
    </div>
    <button className="action small" onClick={save} disabled={saving || !report.results.length || state === "saved" || session?.status === "loading"}>
      {state === "saved" ? <Check size={16}/> : <BookmarkPlus size={16}/>}
      {saving ? "Saving…" : "Save to History"}
    </button>
  </div>;
}
