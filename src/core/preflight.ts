import { envGuard } from "./envGuard";
import { migrationLint } from "./migrationLint";
import { packageCheck } from "./packageCheck";
import { proxyPortCheck } from "./proxyPortCheck";
import { report, type SourceFile } from "./types";

export interface ScanInput {
  code: SourceFile[];
  example: string;
  configs: SourceFile[];
  migrations: SourceFile[];
  manifest: string;
  hasLockfile: boolean;
  port: number;
}

export interface Ignore {
  ignoreRules?: string[];
  ignoreEnvKeys?: string[];
}

// Project scans check for absent files. In the editor, an empty tab is out of scope.
export function preflight(input: ScanInput, options: Ignore & { providedOnly?: boolean } = {}) {
  const full = !options.providedOnly;
  const results = [
    ...(full || input.code.length || input.example.trim()
      ? envGuard(input.code, input.example, options.ignoreEnvKeys) : []),
    ...(full || input.configs.length ? proxyPortCheck(input.configs, input.port) : []),
    ...(input.migrations.length
      ? input.migrations.flatMap(m => migrationLint(m.text, m.file))
      : full ? migrationLint("") : []),
    ...(full || input.manifest.trim() ? packageCheck(input.manifest, input.hasLockfile) : [])
  ];
  return report(results.filter(r => !options.ignoreRules?.includes(r.id)));
}
