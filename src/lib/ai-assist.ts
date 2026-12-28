import { exampleKeys } from "../core/envGuard";
import type { CheckResult } from "../core/types";
import { checks } from "./history";

const rules = { env: "env", code: "env", proxy: "proxy", sql: "migration", package: "package" };
export type AssistTab = keyof typeof rules;
export const maxContent = 12_000;
export const maxQuestion = 1_000;

interface AssistInput {
  tab: AssistTab;
  content: string;
  findings: Pick<CheckResult, "id" | "severity" | "line">[];
  question: string;
}

function keyNames(text: string) {
  // The browser sends bare names. An API caller may instead send a template.
  const names = text.includes("=") ? exampleKeys(text) :
    text.split(/\r?\n/).map(line => line.trim()).filter(line => /^[A-Za-z_]\w*$/.test(line));
  return [...new Set(names)].join("\n");
}

// Catch accidental dotenv pastes outside the template editor and common inline credentials.
const assignment = /^[ \t]*(?:export[ \t]+)?[a-z_]\w*[ \t]*=(?![=>])/im;
const credential = /\b(?:[\w-]*(?:password|secret|token|api[_-]?key|private[_-]?key|database_url)|process\.env\.\w+)["']?\s*[:=]\s*(?![=>]|process\.env\b|import\.meta\.env\b)\S|:\/\/[^\s/]+:[^\s/]+@|\bBearer\s+\S+|-----BEGIN [\w ]*PRIVATE KEY-----/i;

// Both endpoints use this projection. Never forward finding messages, paths,
// suggestions, or arbitrary request fields, even when the caller bypasses the UI.
export function prepareAssist(input: unknown): { data: AssistInput } | { error: string; status: number } {
  const invalid = { status: 400, error: "Choose a supported tab and provide text to review." };
  if (!input || typeof input !== "object") return invalid;
  const { tab, content, findings = [], question = "" } = input as Record<string, unknown>;
  if (typeof tab !== "string" || !Object.hasOwn(rules, tab) || typeof content !== "string" ||
      typeof question !== "string" || !Array.isArray(findings)) return invalid;
  if (content.length > maxContent || question.length > maxQuestion)
    return { status: 413, error: "Limit the active tab to 12,000 characters and the question to 1,000." };
  if (credential.test(question) || /\b[A-Za-z_]\w*\s*=(?![=>])/.test(question) ||
      (tab !== "env" && (assignment.test(content) || credential.test(content))))
    return { status: 400, error: "Remove credentials and environment assignments. Use the .env.example tab for key names." };

  const safe = tab === "env" ? keyNames(content) : content.trim();
  if (!safe) return { status: 400, error: tab === "env" ? "Add environment key names to review." : "Add content to this tab first." };
  const active = tab as AssistTab;
  const selected: AssistInput["findings"] = [];
  for (const finding of findings) {
    if (!finding || typeof finding.id !== "string" || !finding.id.startsWith(rules[active] + "-") ||
        !Object.hasOwn(checks, finding.id) || !["pass", "warn", "fail"].includes(finding.severity)) continue;
    const { id, severity, line } = finding;
    selected.push({ id, severity, ...(Number.isSafeInteger(line) && line > 0 ? { line } : {}) });
    if (selected.length === 20) break;
  }
  return { data: { tab: active, content: safe, findings: selected, question: question.trim() } };
}
