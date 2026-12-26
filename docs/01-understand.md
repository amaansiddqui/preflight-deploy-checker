# Understand

A build can pass while production still lacks an environment key, routes traffic to the wrong port, runs a destructive migration or has no startup command. Developers preparing releases, reviewers and platform engineers need feedback before deploying.

## Success criteria

- Detect a missing declared key without exposing values.
- Identify mismatched static upstream ports and each supported destructive SQL operation.
- List missing package fields individually.
- Return identical results for identical scanner inputs across CLI and browser.
- Pass the sample project at port 3000 and block it at 8080 with exit code 1.
