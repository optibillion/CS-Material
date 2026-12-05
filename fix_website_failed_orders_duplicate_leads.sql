-- ============================================================
-- One-time cleanup for website_failed_orders rows created BEFORE
-- add_website_failed_orders_dedup.sql's trigger existed.
--
-- For any lead still sitting at status 'New' that has a sibling row
-- (same phone, same product, within 24h) already marked Contacted
-- or Purchased, this copies that resolved status (and who/when
-- handled it) onto the New row — so it stops showing up as a
-- pending lead, without deleting any historical rows.
--
-- Pure status/attribution UPDATE, no deletes, safe to re-run.
-- Run this once in Supabase → SQL Editor, AFTER running
-- add_website_failed_orders_dedup.sql.
-- ============================================================

update website_failed_orders as stale
set
  status = resolved.status,
  contacted_at = resolved.contacted_at,
  status_updated_by = resolved.status_updated_by
from website_failed_orders as resolved
where stale.status = 'New'
  and resolved.status in ('Contacted', 'Purchased')
  and resolved.id <> stale.id
  and trim(resolved.phone) = trim(stale.phone)
  and resolved.product_name = stale.product_name
  and stale.phone is not null
  and stale.product_name is not null
  and resolved.attempt_date between stale.attempt_date - interval '24 hours'
                                 and stale.attempt_date + interval '24 hours';
