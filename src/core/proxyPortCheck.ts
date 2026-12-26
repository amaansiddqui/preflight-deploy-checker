import type { CheckResult } from "./types";

export function proxyPortCheck(config: string, port: number): CheckResult[] {
  const result = (severity: CheckResult["severity"], message: string): CheckResult =>
    ({ category: "proxy", severity, message });
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return [result("fail", "Invalid application port")];
  const directives = config.replace(/#.*$/gm, "").matchAll(/\b(?:proxy_pass|ProxyPass)\s+(?:\S+\s+)?["']?(https?):\/\/(\[[^\]]+\]|[\w.-]+)(?::(\d+))?(?=[/"';\s]|$)/gi);
  const checks = Array.from(directives, m => {
    const upstream = Number(m[3] ?? (m[1].toLowerCase() === "https" ? 443 : 80));
    return upstream === port ? result("pass", "Proxy matches port " + port)
      : result("fail", "Proxy port " + upstream + " differs from PORT " + port);
  });
  return checks.length ? checks : [result("warn", "No static HTTP proxy found")];
}
