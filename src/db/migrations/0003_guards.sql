-- Integrity guards that Drizzle cannot express.

-- 1. Deposit ledger: debits equal credits per entry group (checked at commit).
CREATE OR REPLACE FUNCTION deposit_group_balanced() RETURNS trigger AS $$
DECLARE diff bigint;
BEGIN
  SELECT coalesce(sum(CASE WHEN side = 'debit' THEN amount_paise ELSE -amount_paise END), 0)
    INTO diff FROM deposit_ledger_entries WHERE entry_group_id = NEW.entry_group_id;
  IF diff <> 0 THEN
    RAISE EXCEPTION 'deposit entry group % is unbalanced by % paise', NEW.entry_group_id, diff;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER deposit_group_balanced_trg
  AFTER INSERT ON deposit_ledger_entries DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION deposit_group_balanced();--> statement-breakpoint

-- 2. Append-only tables: block UPDATE and DELETE.
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER deposit_ledger_immutable BEFORE UPDATE OR DELETE ON deposit_ledger_entries FOR EACH ROW EXECUTE FUNCTION forbid_mutation();--> statement-breakpoint
CREATE TRIGGER audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_mutation();--> statement-breakpoint
CREATE TRIGGER contact_consents_immutable BEFORE UPDATE OR DELETE ON contact_consents FOR EACH ROW EXECUTE FUNCTION forbid_mutation();--> statement-breakpoint

-- 3. Foreign keys skipped in TypeScript to avoid module cycles.
ALTER TABLE area_guides ADD CONSTRAINT area_guides_micro_market_fk FOREIGN KEY (micro_market_id) REFERENCES micro_markets(id);--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT users_manager_fk FOREIGN KEY (manager_id) REFERENCES users(id);--> statement-breakpoint
ALTER TABLE leads ADD CONSTRAINT leads_channel_partner_fk FOREIGN KEY (channel_partner_id) REFERENCES partners(id);--> statement-breakpoint
ALTER TABLE leads ADD CONSTRAINT leads_co_broker_fk FOREIGN KEY (co_broker_partner_id) REFERENCES partners(id);--> statement-breakpoint
ALTER TABLE leases ADD CONSTRAINT leases_deal_fk FOREIGN KEY (deal_id) REFERENCES deals(id);--> statement-breakpoint
ALTER TABLE broadcasts ADD CONSTRAINT broadcasts_segment_fk FOREIGN KEY (segment_id) REFERENCES segments(id);--> statement-breakpoint
ALTER TABLE portal_users ADD CONSTRAINT portal_users_partner_fk FOREIGN KEY (partner_id) REFERENCES partners(id);--> statement-breakpoint

-- 4. Website: unaccented search helper (immutable wrapper so it can be indexed later).
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text AS $$ SELECT public.unaccent('public.unaccent', $1) $$ LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT;
