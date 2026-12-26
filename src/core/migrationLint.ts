import type { CheckResult } from "./types";

export function migrationLint(sql: string): CheckResult[] {
  const results: CheckResult[] = [];
  const flag = (message: string) => results.push({ category: "migration", severity: "fail", message });
  const clean = sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`[^`]*`/g, " ");
  for (const statement of clean.split(";")) {
    if (/\bDROP\s+(?:TEMPORARY\s+)?TABLE\b/i.test(statement)) flag("DROP TABLE");
    if (/\bTRUNCATE\b/i.test(statement)) flag("TRUNCATE");
    const deletion = statement.match(/\bDELETE\s+FROM\b([\s\S]*)/i);
    if (deletion) {
      let depth = 0;
      const filtered = Array.from(deletion[1].matchAll(/\(|\)|\bWHERE\b/gi)).some(([token]) => {
        if (token === "(") depth++;
        else if (token === ")") depth--;
        else return depth === 0;
        return false;
      });
      if (!filtered) flag("DELETE without WHERE");
    }
  }
  return results.length ? results : [{ category: "migration", severity: clean.trim() ? "pass" : "warn",
    message: clean.trim() ? "No destructive statements detected" : "No migration SQL found" }];
}
