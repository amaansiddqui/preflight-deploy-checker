# Plan

The CLI reads a target directory. The dashboard collects sanitized text in client state. Both call four synchronous pure functions and aggregate their results with report(). Neither executes the target code.

## Unified report

PreflightReport contains results (an array of CheckResult) and counts (numeric totals keyed by pass, warn and fail). Each result has category (env, proxy, migration or build), severity (pass, warn or fail) and a safe message. Counts represent findings, so a category can contribute multiple failures. Any fail blocks deployment when the CLI is used as a gate.

## Four weeks

1. Define the report contract, example service and privacy rules. Agree on acceptance cases.
2. Implement four scanners and test matching, missing and malformed inputs.
3. Connect directory traversal and dashboard forms. Compare sample results and verify exit codes.
4. Run CI, review false positives, document limitations and rehearse a release with the sample service.
