-- M16-D: shared rate limit counters. UNLOGGED: no WAL, fast upserts; contents are disposable after a crash.
-- Not tenant data, so no organisation_id and no RLS; app_user may only read and write counters.
CREATE UNLOGGED TABLE IF NOT EXISTS rate_limits (
  key text NOT NULL,
  bucket bigint NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (key, bucket)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS rate_limits_expires_idx ON rate_limits (expires_at);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limits TO app_user;
