import { blankExample } from "../../core/envGuard";
import type { Tab } from "../dashboard";

export const accept: Record<Tab, string> = {
  example: ".env.example,.env.sample,.env.template",
  code: ".js,.ts,.tsx,.jsx,.mjs,.mts,.cjs,.cts",
  proxy: ".conf,.htaccess",
  sql: ".sql",
  manifest: ".json"
};

// Validate before reading. Names and paths are never copied into state or reports.
export async function readLocal(tab: Tab, file: File) {
  const name = file.name.toLowerCase();
  const valid = tab === "example" ? accept.example.split(",").includes(name)
    : !name.startsWith(".env") && accept[tab].split(",").some(ext => name.endsWith(ext));
  if (!valid || file.size > 1024 * 1024) throw new Error("Unsupported input");
  const text = file.text ? await file.text() : await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reader.onabort = () => reject(new Error("Could not read file"));
    reader.readAsText(file);
  });
  if (text.includes("\0")) throw new Error("Expected text");
  return tab === "example" ? blankExample(text) : text;
}
