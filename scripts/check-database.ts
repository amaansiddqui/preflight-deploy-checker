import { loadEnvConfig } from "@next/env";
import { checkDatabaseConnection } from "../src/lib/storage";

loadEnvConfig(process.cwd());

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url?.trim()) {
    console.error("DATABASE_URL is not set. Add it to .env or the process environment.");
    process.exitCode = 1;
    return;
  }

  if (await checkDatabaseConnection(url)) {
    console.log("Database connection succeeded (TLS required). Credentials were not displayed.");
  } else {
    console.error("Database connection failed. Check the connection string, password encoding, network access and Supabase connection mode. Credentials were not displayed.");
    process.exitCode = 1;
  }
}

void main().catch(() => {
  console.error("Database connectivity check failed. Credentials were not displayed.");
  process.exitCode = 1;
});
