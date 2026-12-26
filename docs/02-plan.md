# Stage 2 — Plan

## Architecture

The CLI reads a target directory. The dashboard collects sanitized text in client state. Both call four synchronous pure functions and aggregate their results with report(). Neither executes the target code.

The TypeScript repository keeps the scanners in `src/core/`, the command-line runner in `src/cli/`, the Next.js App Router dashboard in `src/app/` and Vitest cases and fixtures in `tests/`. The CLI exits with code 1 for failures and 0 for passes or warnings alone.

## Core scanners

| Module | Checks |
| --- | --- |
| `envGuard.ts` | Compare literal `process.env.KEY` references with names from `.env.example` or a supplied list of target keys. |
| `proxyPortCheck.ts` | Compare Nginx `proxy_pass` and Apache `ProxyPass` ports with the configured application port. |
| `migrationLint.ts` | Flag `DROP TABLE`, `TRUNCATE` and unfiltered `DELETE FROM` statements. |
| `packageCheck.ts` | Check the package name, version, build and start scripts, and `engines.node`. |

## Unified report

PreflightReport contains results (an array of CheckResult) and counts (numeric totals keyed by pass, warn and fail). Each result has category (env, proxy, migration or build), severity (pass, warn or fail) and a safe message. Counts represent findings, so a category can contribute multiple failures. Any fail blocks deployment when the CLI is used as a gate.

### Proposed report extensions

The initial design used `summary` for `counts` and `checks` for `results`. A future export could derive a top-level status from the highest severity and add stable rule IDs and remediation suggestions. For example, a proposed export for a missing key would look like this.

```json
{
  "status": "fail",
  "summary": { "pass": 0, "warn": 0, "fail": 1 },
  "checks": [
    {
      "id": "env-missing-key",
      "category": "env",
      "severity": "fail",
      "message": "STRIPE_SECRET_KEY is referenced in code but missing in .env.example",
      "suggestion": "Add STRIPE_SECRET_KEY= to .env.example and configure the server environment."
    }
  ]
}
```

Other proposed additions include a standalone `preflight-check` command, color-coded terminal output, configuration uploads, required-directory checks and end-to-end CLI tests.

## Four weeks

1. Define the report contract, example service and privacy rules. Agree on acceptance cases.
2. Implement four scanners and test matching, missing and malformed inputs.
3. Connect directory traversal and dashboard forms. Compare sample results and verify exit codes.
4. Run CI, review false positives, document limitations and rehearse a release with the sample service.
