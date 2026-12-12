-- M14 lane C: daily rollups for dashboards and reports.
-- One materialised view of daily facts per organisation, metric, user and source (IST days). Materialised views cannot
-- carry RLS, so app_user never reads it directly: it reads the security-barrier view rollup_daily, which filters on
-- app_org_id(). The MV is refreshed concurrently by refresh_rollups(), a SECURITY DEFINER function that the worker
-- calls every minute and that a page may call when the data is stale. NIL uuid stands for "no user" / "no source".;--> statement-breakpoint
CREATE MATERIALIZED VIEW IF NOT EXISTS rollup_daily_mv AS
WITH f AS (
  -- Leads
  SELECT organisation_id, (created_at AT TIME ZONE 'Asia/Kolkata')::date AS day, 'leads_new'::text AS metric, owner_user_id AS user_id, source_id, 1::numeric AS v
    FROM leads WHERE deleted_at IS NULL
  UNION ALL SELECT organisation_id, (created_at AT TIME ZONE 'Asia/Kolkata')::date, 'leads_sla_breached', owner_user_id, source_id, 1
    FROM leads WHERE deleted_at IS NULL AND sla_breached
  UNION ALL SELECT organisation_id, (won_at AT TIME ZONE 'Asia/Kolkata')::date, 'leads_won', owner_user_id, source_id, 1
    FROM leads WHERE deleted_at IS NULL AND won_at IS NOT NULL
  UNION ALL SELECT organisation_id, (lost_at AT TIME ZONE 'Asia/Kolkata')::date, 'leads_lost', owner_user_id, source_id, 1
    FROM leads WHERE deleted_at IS NULL AND lost_at IS NOT NULL
  UNION ALL SELECT organisation_id, (first_contacted_at AT TIME ZONE 'Asia/Kolkata')::date, 'first_contact_n', owner_user_id, source_id, 1
    FROM leads WHERE deleted_at IS NULL AND first_contacted_at IS NOT NULL AND time_to_first_contact_seconds IS NOT NULL
  UNION ALL SELECT organisation_id, (first_contacted_at AT TIME ZONE 'Asia/Kolkata')::date, 'first_contact_sec', owner_user_id, source_id, time_to_first_contact_seconds
    FROM leads WHERE deleted_at IS NULL AND first_contacted_at IS NOT NULL AND time_to_first_contact_seconds IS NOT NULL
  -- Calls
  UNION ALL SELECT organisation_id, (started_at AT TIME ZONE 'Asia/Kolkata')::date, 'calls_out', user_id, NULL, 1
    FROM calls WHERE deleted_at IS NULL AND direction = 'outbound' AND started_at IS NOT NULL
  UNION ALL SELECT organisation_id, (started_at AT TIME ZONE 'Asia/Kolkata')::date, 'calls_connected', user_id, NULL, 1
    FROM calls WHERE deleted_at IS NULL AND direction = 'outbound' AND answered_at IS NOT NULL AND started_at IS NOT NULL
  UNION ALL SELECT organisation_id, (started_at AT TIME ZONE 'Asia/Kolkata')::date, 'talk_sec', user_id, NULL, coalesce(talk_seconds, 0)
    FROM calls WHERE deleted_at IS NULL AND started_at IS NOT NULL AND coalesce(talk_seconds, 0) > 0
  UNION ALL SELECT organisation_id, (started_at AT TIME ZONE 'Asia/Kolkata')::date, 'calls_in', user_id, NULL, 1
    FROM calls WHERE deleted_at IS NULL AND direction = 'inbound' AND started_at IS NOT NULL
  UNION ALL SELECT organisation_id, (started_at AT TIME ZONE 'Asia/Kolkata')::date, 'calls_missed', user_id, NULL, 1
    FROM calls WHERE deleted_at IS NULL AND direction = 'inbound' AND answered_at IS NULL AND started_at IS NOT NULL
  -- Site visits and walk-ins
  UNION ALL SELECT organisation_id, (created_at AT TIME ZONE 'Asia/Kolkata')::date, 'visits_booked', agent_user_id, NULL, 1
    FROM visits WHERE deleted_at IS NULL
  UNION ALL SELECT organisation_id, (coalesce(check_out_at, check_in_at, scheduled_start) AT TIME ZONE 'Asia/Kolkata')::date, 'visits_done', agent_user_id, NULL, 1
    FROM visits WHERE deleted_at IS NULL AND status = 'completed'
  UNION ALL SELECT organisation_id, (scheduled_start AT TIME ZONE 'Asia/Kolkata')::date, 'visits_no_show', agent_user_id, NULL, 1
    FROM visits WHERE deleted_at IS NULL AND status = 'no_show' AND scheduled_start IS NOT NULL
  UNION ALL SELECT organisation_id, (checked_in_at AT TIME ZONE 'Asia/Kolkata')::date, 'walk_ins', assigned_user_id, NULL, 1
    FROM walk_ins WHERE deleted_at IS NULL AND checked_in_at IS NOT NULL
  -- Deals, bookings, leases, listings
  UNION ALL SELECT organisation_id, (closed_at AT TIME ZONE 'Asia/Kolkata')::date, 'deals_won', agent_user_id, NULL, 1
    FROM deals WHERE deleted_at IS NULL AND status = 'won' AND closed_at IS NOT NULL
  UNION ALL SELECT organisation_id, (closed_at AT TIME ZONE 'Asia/Kolkata')::date, 'deal_value_paise', agent_user_id, NULL, coalesce(value_paise, 0)
    FROM deals WHERE deleted_at IS NULL AND status = 'won' AND closed_at IS NOT NULL
  UNION ALL SELECT b.organisation_id, (b.confirmed_at AT TIME ZONE 'Asia/Kolkata')::date, 'bookings', l.owner_user_id, l.source_id, 1
    FROM bookings b LEFT JOIN leads l ON l.id = b.lead_id WHERE b.deleted_at IS NULL AND b.status = 'confirmed' AND b.confirmed_at IS NOT NULL
  UNION ALL SELECT b.organisation_id, (b.confirmed_at AT TIME ZONE 'Asia/Kolkata')::date, 'booking_value_paise', l.owner_user_id, l.source_id, coalesce(b.agreement_value_paise, 0)
    FROM bookings b LEFT JOIN leads l ON l.id = b.lead_id WHERE b.deleted_at IS NULL AND b.status = 'confirmed' AND b.confirmed_at IS NOT NULL
  UNION ALL SELECT organisation_id, start_date, 'leases_started', agent_user_id, NULL, 1
    FROM leases WHERE deleted_at IS NULL AND status NOT IN ('draft') AND start_date IS NOT NULL
  UNION ALL SELECT organisation_id, (created_at AT TIME ZONE 'Asia/Kolkata')::date, 'listings_new', agent_user_id, NULL, 1
    FROM listings WHERE deleted_at IS NULL
  -- Money
  UNION ALL SELECT organisation_id, (received_at AT TIME ZONE 'Asia/Kolkata')::date, 'collections_paise', NULL, NULL, amount_paise
    FROM payments WHERE deleted_at IS NULL AND status = 'cleared' AND received_at IS NOT NULL
  UNION ALL SELECT c.organisation_id, (c.created_at AT TIME ZONE 'Asia/Kolkata')::date, 'brokerage_paise', coalesce(c.user_id, d.agent_user_id), NULL, c.amount_paise
    FROM commissions c LEFT JOIN deals d ON d.id = c.deal_id
    WHERE c.deleted_at IS NULL AND c.beneficiary = 'firm' AND c.status NOT IN ('projected', 'cancelled')
  UNION ALL SELECT organisation_id, date, 'ad_spend_paise', NULL, NULL, spend_paise
    FROM ad_spend WHERE deleted_at IS NULL
  -- Tasks
  UNION ALL SELECT organisation_id, (completed_at AT TIME ZONE 'Asia/Kolkata')::date, 'tasks_done', assignee_id, NULL, 1
    FROM tasks WHERE deleted_at IS NULL AND status = 'done' AND completed_at IS NOT NULL
)
SELECT organisation_id, day, metric,
  coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid) AS user_id,
  coalesce(source_id, '00000000-0000-0000-0000-000000000000'::uuid) AS source_id,
  sum(v)::numeric AS value
FROM f WHERE day IS NOT NULL
GROUP BY 1, 2, 3, 4, 5
WITH DATA;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS rollup_daily_mv_key ON rollup_daily_mv (organisation_id, metric, day, user_id, source_id);--> statement-breakpoint
REVOKE ALL ON rollup_daily_mv FROM app_user;--> statement-breakpoint
CREATE OR REPLACE VIEW rollup_daily WITH (security_barrier = true) AS
  SELECT organisation_id, day, metric,
    nullif(user_id, '00000000-0000-0000-0000-000000000000'::uuid) AS user_id,
    nullif(source_id, '00000000-0000-0000-0000-000000000000'::uuid) AS source_id,
    value
  FROM rollup_daily_mv WHERE organisation_id = app_org_id();--> statement-breakpoint
GRANT SELECT ON rollup_daily TO app_user;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS rollup_state (
  name text PRIMARY KEY,
  refreshed_at timestamptz NOT NULL,
  duration_ms integer NOT NULL DEFAULT 0
);--> statement-breakpoint
GRANT SELECT ON rollup_state TO app_user;--> statement-breakpoint
CREATE OR REPLACE FUNCTION refresh_rollups(max_age_seconds integer DEFAULT 0) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  last timestamptz;
  t0 timestamptz := clock_timestamp();
BEGIN
  SELECT refreshed_at INTO last FROM rollup_state WHERE name = 'rollup_daily';
  IF last IS NOT NULL AND last > now() - make_interval(secs => max_age_seconds) THEN
    RETURN last;
  END IF;
  -- One refresh at a time; a caller that loses the race keeps the current data.
  IF NOT pg_try_advisory_xact_lock(hashtext('refresh_rollups')) THEN
    RETURN last;
  END IF;
  REFRESH MATERIALIZED VIEW CONCURRENTLY rollup_daily_mv;
  INSERT INTO rollup_state (name, refreshed_at, duration_ms)
    VALUES ('rollup_daily', clock_timestamp(), (extract(epoch FROM clock_timestamp() - t0) * 1000)::int)
    ON CONFLICT (name) DO UPDATE SET refreshed_at = excluded.refreshed_at, duration_ms = excluded.duration_ms;
  RETURN clock_timestamp();
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION refresh_rollups(integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION refresh_rollups(integer) TO app_user;
