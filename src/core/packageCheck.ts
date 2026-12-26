import type { CheckResult } from "./types";

export function packageCheck(text: string): CheckResult[] {
  const fail = (message: string): CheckResult => ({ category: "build", severity: "fail", message });
  try {
    const pkg = JSON.parse(text);
    const fields = {
      name: pkg?.name, version: pkg?.version, "scripts.build": pkg?.scripts?.build,
      "scripts.start": pkg?.scripts?.start, "engines.node": pkg?.engines?.node
    };
    const errors = Object.entries(fields)
      .filter(([, value]) => typeof value !== "string" || !value.trim())
      .map(([key]) => fail("Missing or invalid " + key));
    return errors.length ? errors : [{ category: "build", severity: "pass", message: "Package fields present" }];
  } catch {
    return [fail("Missing or malformed package.json")];
  }
}
