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

export function preflight(input: ScanInput, options: Ignore = {}) {
  const results = [
    ...envGuard(input.code, input.example, options.ignoreEnvKeys),
    ...proxyPortCheck(input.configs, input.port),
    ...(input.migrations.length
      ? input.migrations.flatMap(m => migrationLint(m.text, m.file))
      : migrationLint("")),
    ...packageCheck(input.manifest, input.hasLockfile)
  ];
  return report(results.filter(r => !options.ignoreRules?.includes(r.id)));
}
