-- Idempotent schema for the server-side PostgreSQL storage backend.
-- Run as the database role used by DATABASE_URL, or grant that role access afterward.
BEGIN;

CREATE TABLE IF NOT EXISTS public.preflight_accounts (
  email text PRIMARY KEY,
  id uuid UNIQUE NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.preflight_history (
  owner_id text NOT NULL,
  id uuid PRIMARY KEY,
  summary jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS preflight_history_owner_timestamp_idx
  ON public.preflight_history (owner_id, ((summary->>'timestamp')) DESC);

COMMIT;
