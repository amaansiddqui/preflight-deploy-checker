import { parse } from "@babel/parser";
import type { Node, Expression, PrivateName } from "@babel/types";
import type { CheckResult, SourceFile } from "./types";

const runtimeKeys = ["NODE_ENV", "PORT", "PWD", "HOME"];
const assignment = /^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=[ \t]*/;

// Carry only the quote delimiter across lines. Never collect assignment values.
export function blankExample(text: string, editing = false): string {
  let quote = "";
  return text.split(/\r?\n/).map(line => {
    const match = quote ? null : assignment.exec(line);
    if (!quote && !match) {
      return editing && /^(?:export )?[A-Za-z_]\w* *$/.test(line) ? line : "";
    }
    let i = match?.[0].length ?? 0;
    if (match && /["'`]/.test(line[i] ?? "")) quote = line[i++];
    if (quote) {
      for (; i < line.length; i++) {
        if (line[i] === "\\") i++;
        else if (line[i] === quote) { quote = ""; break; }
      }
    }
    return match ? match[1] + "=" : "";
  }).join("\n");
}

export function exampleKeys(text: string): string[] {
  return blankExample(text).split("\n").filter(Boolean).map(line => line.slice(0, -1));
}

function memberName(property: Expression | PrivateName, computed: boolean) {
  if (!computed && property.type === "Identifier") return property.name;
  if (computed && property.type === "StringLiteral") return property.value;
}

function isEnv(node: Node) {
  if (node.type !== "MemberExpression" && node.type !== "OptionalMemberExpression") return false;
  if (memberName(node.property, node.computed) !== "env") return false;
  const obj = node.object;
  return (obj.type === "Identifier" && obj.name === "process") ||
    (obj.type === "MetaProperty" && obj.meta.name === "import" && obj.property.name === "meta");
}

// Walk syntax nodes only, so comments and string examples cannot become references.
function references({ file, text }: SourceFile, add: (name: string, line: number) => void) {
  const tree = parse(text, {
    sourceType: "unambiguous", errorRecovery: true, allowReturnOutsideFunction: true,
    plugins: ["typescript", "decorators-legacy", ...(/\.([cm]?ts)$/i.test(file) ? [] : ["jsx" as const])]
  });
  const pending: Node[] = [tree.program];
  while (pending.length) {
    const node = pending.pop()!;
    if ((node.type === "MemberExpression" || node.type === "OptionalMemberExpression") && isEnv(node.object)) {
      const key = memberName(node.property, node.computed);
      if (key && /^[A-Za-z_]\w*$/.test(key)) add(key, node.loc?.start.line ?? 1);
    }
    if (node.type === "VariableDeclarator" && node.init && isEnv(node.init) && node.id.type === "ObjectPattern") {
      for (const prop of node.id.properties) {
        if (prop.type === "ObjectProperty" && prop.key.type === "Identifier" && !prop.computed)
          add(prop.key.name, prop.loc?.start.line ?? 1);
      }
    }
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child.type === "string") pending.push(child);
      }
    }
  }
}

export function envGuard(source: string | SourceFile[], example: string | string[], ignored: string[] = []): CheckResult[] {
  const files = typeof source === "string" ? [{ file: "app.tsx", text: source }] : source;
  const skip = new Set([...runtimeKeys, ...ignored]);
  const names = Array.isArray(example) ? example : blankExample(example).split("\n").map(s => s.slice(0, -1));
  const declared = new Map<string, number>();
  names.forEach((key, i) => {
    if (/^[A-Za-z_]\w*$/.test(key) && !skip.has(key) && !declared.has(key)) declared.set(key, i + 1);
  });
  const used = new Set<string>();
  const results: CheckResult[] = [];
  for (const input of files) {
    const first = new Map<string, number>();
    try {
      references(input, (key, line) => {
        if (!skip.has(key)) first.set(key, Math.min(line, first.get(key) ?? Infinity));
      });
    } catch {
      results.push({ id: "env-parse", category: "env", severity: "warn", file: input.file,
        message: "Could not parse application code", suggestion: "Check the JavaScript or TypeScript syntax." });
      continue;
    }
    for (const [key, line] of [...first].sort((a, b) => a[1] - b[1])) {
      used.add(key);
      if (!declared.has(key)) results.push({ id: "env-missing", category: "env", severity: "fail",
        message: "Missing key: " + key, file: input.file, line,
        suggestion: "Add " + key + "= to .env.example and configure it in the deployment environment." });
    }
  }
  for (const [key, line] of declared) {
    if (!used.has(key)) results.push({ id: "env-unused", category: "env", severity: "warn",
      message: "Unused key: " + key, file: ".env.example", line,
      suggestion: "Check for dynamic access before removing this declaration." });
  }
  if (results.length) return results;
  const hasSource = files.some(f => f.text.trim());
  return [{ id: "env-coverage", category: "env", severity: hasSource ? "pass" : "warn",
    file: ".env.example", message: used.size ? "All referenced keys declared" :
      hasSource ? "No required keys found" : "No application code found",
    suggestion: "Keep the example in sync with static application references." }];
}
