// Metric keys carried by rollup_daily_mv (migration 0006_m14c_rollups). Pure.
/** Every metric the rollup carries. Values in paise for *_paise, seconds for *_sec, counts otherwise. */
export const ROLLUP_METRICS = [
  'leads_new', 'leads_sla_breached', 'leads_won', 'leads_lost', 'first_contact_n', 'first_contact_sec',
  'calls_out', 'calls_connected', 'talk_sec', 'calls_in', 'calls_missed',
  'visits_booked', 'visits_done', 'visits_no_show', 'walk_ins',
  'deals_won', 'deal_value_paise', 'bookings', 'booking_value_paise', 'leases_started', 'listings_new',
  'collections_paise', 'brokerage_paise', 'ad_spend_paise', 'tasks_done',
] as const;
export type RollupMetric = (typeof ROLLUP_METRICS)[number];
