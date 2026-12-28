"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Copy, LoaderCircle, LockKeyhole, Send, Sparkles, TriangleAlert } from "lucide-react";
import type { CheckResult } from "../../core/types";
import { maxQuestion, prepareAssist, type AssistTab } from "../../lib/ai-assist";
import { tabs, type Tab } from "../dashboard";

const contexts: Record<Tab, { tab: AssistTab; focus: string; tip: string }> = {
  example: { tab: "env", focus: "missing and unused environment key names", tip: "Key naming tips" },
  code: { tab: "code", focus: "runtime environment access and client exposure", tip: "Runtime safety" },
  proxy: { tab: "proxy", focus: "upstream ports, forwarded headers and health checks", tip: "Proxy hardening" },
  sql: { tab: "sql", focus: "destructive SQL and safe database migrations", tip: "Rollback tips" },
  manifest: { tab: "package", focus: "build scripts, Node compatibility and lockfiles", tip: "Production builds" }
};

interface Props {
  tab: Tab;
  content: string;
  findings: CheckResult[];
}

function AssistantBody({ tab, content, findings }: Props) {
  const context = contexts[tab];
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const question = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    setBusy(false);
    setAnswer("");
    setError("");
    setCopied(false);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [content, findings]);

  async function ask(prompt: string) {
    if (active.current) return;
    const input = prepareAssist({ tab: context.tab, content, findings, question: prompt });
    setError("");
    setCopied(false);
    setAnswer("");
    if ("error" in input) return setError(input.error);
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      const response = await fetch("/api/ai-assist", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input.data),
        signal: controller.signal, redirect: "error", credentials: "omit", cache: "no-store"
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok || typeof data?.suggestion !== "string" || !data.suggestion.trim()) {
        setError(typeof data?.error === "string" ? data.error : "No suggestion received. Please retry.");
      } else setAnswer(data.suggestion);
    } catch {
      if (!controller.signal.aborted) setError("Could not reach the assistant. Check your connection and retry.");
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      setError("");
    } catch {
      setError("Clipboard unavailable. Select and copy the suggestion manually.");
    }
  }

  const prompts = [
    ["Explain issues", "Explain the findings for " + context.focus + "."],
    ["Suggest fixes", "Suggest specific fixes for " + context.focus + " with a copy-ready example."],
    [context.tip, "Give production best practices for " + context.focus + "."]
  ];
  return <div id="ai-body" className="aiBody">
    <p className="muted">Choosing a shortcut or asking sends {tab === "example" ? "key names only" : "the active " + tabs[tab] + " snippet"},
      relevant check summaries and your question to OpenRouter. Remove credentials from code and questions.</p>
    <div className="flex flex-wrap gap-2">
      {prompts.map(([label, prompt]) => <button type="button" className="aiChip" disabled={busy} key={label}
        onClick={() => ask(prompt)}>{label}</button>)}
    </div>
    <form className="aiQuestion" onSubmit={event => {
      event.preventDefault();
      void ask(question.current?.value || "");
    }}>
      <input ref={question} aria-label="Question for AI" autoComplete="off" spellCheck={false} maxLength={maxQuestion}
        placeholder={"Ask about " + tabs[tab] + " (optional)"} disabled={busy}/>
      <button className="action primary" disabled={busy}>
        {busy ? <><LoaderCircle className="animate-spin" size={15}/>Asking…</> : <><Send size={15}/>Ask AI</>}
      </button>
    </form>
    <p className="aiPrivacy muted"><LockKeyhole size={13}/>Secret values are stripped automatically before sending to OpenRouter.</p>
    {error && <div role="alert" className="repoError" data-tone="fail"><TriangleAlert size={16}/>{error}</div>}
    {answer && <div className="aiReply">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <strong className="accent">AI Junior Assistant</strong>
        <button className="action small" onClick={copy}>{copied ? <Check size={14}/> : <Copy size={14}/>}
          {copied ? "Copied" : "Copy Suggestion"}</button>
      </div>
      <div className="aiText" role="status">
        {answer.split("```").map((part, i) => i % 2
          ? <pre key={i}><code>{part.replace(/^[\w.+-]*\r?\n/, "").trimEnd()}</code></pre>
          : <p key={i}>{part.trim()}</p>)}
      </div>
    </div>}
  </div>;
}

export function AiAssistant(props: Props) {
  const [open, setOpen] = useState(false);
  return <section aria-label="AI Junior Assistant" className="aiDock">
    <button type="button" className="aiToggle" aria-label="Ask AI Assistant" aria-expanded={open} aria-controls="ai-body" onClick={() => setOpen(!open)}>
      <Sparkles size={18}/>Ask AI Assistant
      <span className="ml-auto muted font-mono text-xs">OpenRouter</span><ChevronDown size={16}/>
    </button>
    {open && <AssistantBody key={props.tab} {...props}/>}
  </section>;
}
