# Stage 1 — Understand

## Problem statement

A build can pass while production still lacks an environment key, routes traffic to the wrong port, runs a destructive migration or has no startup command. Developers preparing releases, reviewers and platform engineers need feedback before deploying.

For Node.js and Next.js applications on a Linux VPS, configuration can span Nginx or Apache, PM2, aaPanel and Docker. A change to one component can leave another pointing at the old port. An empty variable, incompatible Node.js version or missing build directory can also stop a deployment. The current checks cover declared key names and package metadata. They cannot verify live values or the target runtime.

## Target users

- Solo developers and indie hackers deploying services to a Linux VPS.
- Small teams reviewing pull requests and running CI/CD before production releases.

## Success criteria

- Detect a missing declared key without exposing values.
- Identify mismatched static upstream ports and each supported destructive SQL operation.
- List missing package fields individually.
- Return identical results for identical scanner inputs across CLI and browser.
- Pass the sample project at port 3000 and block it at 8080 with exit code 1.
- Catch every supported missing key, port mismatch and destructive SQL case in the regression fixtures.
- Make findings available in the dashboard and let teams block pull requests in GitHub Actions using the CLI exit code.
