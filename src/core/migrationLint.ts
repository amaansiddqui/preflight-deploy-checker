import type { CheckResult } from "./types";

interface Token { word: string; line: number; depth: number }

// Skip comments, literals and quoted identifiers without shifting line numbers.
function* tokenize(sql: string): Generator<Token> {
  let line = 1, depth = 0, comment = 0;
  const words = /[a-z_][a-z_0-9$]*/iy;
  const dollar = /\$(?:[a-z_]\w*)?\$/iy;
  for (let i = 0; i < sql.length;) {
    if (sql[i] === "\n") { line++; i++; continue; }
    if (sql.startsWith("/*", i)) { comment++; i += 2; continue; }
    if (comment) {
      if (sql.startsWith("*/", i)) { comment--; i += 2; }
      else i++;
      continue;
    }
    if (sql.startsWith("--", i)) {
      while (i < sql.length && sql[i] !== "\n") i++;
      continue;
    }
    const char = sql[i];
    dollar.lastIndex = i;
    const quote = /['"`]/.test(char) ? char : dollar.exec(sql)?.[0];
    if (quote) {
      i += quote.length;
      while (i < sql.length && !sql.startsWith(quote, i)) {
        if (sql[i] === "\n") line++;
        i++;
      }
      i += quote.length;
      continue;
    }
    if (char === "(") depth++;
    if (char === ")") depth = Math.max(0, depth - 1);
    words.lastIndex = i;
    const match = words.exec(sql);
    if (match || ";()".includes(char)) yield { word: (match?.[0] ?? char).toUpperCase(), line, depth };
    i += match?.[0].length ?? 1;
  }
}

export function migrationLint(sql: string, file = "migration.sql"): CheckResult[] {
  const results: CheckResult[] = [];
  let seen = false;
  let tokens: Token[] = [];
  function inspect() {
    if (!tokens.length) return;
    seen = true;
    const flag = (id: string, statement: string, line: number, suggestion: string) =>
      results.push({ id: "migration-" + id, statement, category: "migration", severity: "fail",
        message: statement + (["DELETE", "UPDATE"].includes(statement) ? " without WHERE" : ""),
        line, file, suggestion });
    for (let i = 0; i < tokens.length; i++) {
      const { word, depth, line } = tokens[i];
      const next = tokens[i + 1]?.word;
      const prev = tokens[i - 1]?.word;
      if (word === "DROP") {
        const kind = next === "TEMPORARY" ? tokens[i + 2]?.word : next;
        if (kind === "TABLE" || kind === "DATABASE")
          flag("drop-" + kind.toLowerCase(), "DROP " + kind, line, "Back up the data and review the removal separately.");
      }
      if (word === "TRUNCATE" && next !== "(")
        flag("truncate", word, line, "Confirm a full purge is intended and prepare a restore plan.");
      if (word === "ALTER" && next === "TABLE" && tokens.some((t, j) =>
        j > i && t.depth === depth && t.word === "DROP" && tokens[j + 1]?.word === "COLUMN"))
        flag("drop-column", "ALTER TABLE DROP COLUMN", line, "Migrate existing data and remove all column references first.");
      const deletion = word === "DELETE" && next === "FROM";
      const update = word === "UPDATE" && !["FOR", "ON", "DO", "KEY", "OF"].includes(prev);
      if (!deletion && !update) continue;
      let filtered = false;
      for (let j = i + 1; j < tokens.length && tokens[j].depth >= depth; j++) {
        if (tokens[j].depth === depth && tokens[j].word === "WHERE") { filtered = true; break; }
      }
      if (!filtered) flag(word.toLowerCase(), word, line, "Add a WHERE clause and preview the affected rows.");
    }
  }
  for (const token of tokenize(sql)) {
    if (token.word === ";") { inspect(); tokens = []; }
    else tokens.push(token);
  }
  inspect();
  return results.length ? results : [{ id: "migration-scan", category: "migration", severity: seen ? "pass" : "warn",
    file, message: seen ? "No destructive statements detected" : "No migration SQL found",
    suggestion: "Review migrations against a staging database before deploying." }];
}
