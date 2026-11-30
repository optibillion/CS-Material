-- Website Failed Orders: track WHO marked a lead Contacted/Purchased and
-- WHO wrote its remark — two separate people can do these at different
-- times, so each gets its own attribution column rather than one shared
-- "last touched by" field that would silently overwrite the other's credit.
-- Run this once in Supabase → SQL Editor.

alter table website_failed_orders
  add column if not exists status_updated_by uuid,
  add column if not exists remark_updated_by uuid;

alter table website_failed_orders drop constraint if exists website_failed_orders_status_updated_by_fkey;
alter table website_failed_orders add constraint website_failed_orders_status_updated_by_fkey
  foreign key (status_updated_by) references users(id);

alter table website_failed_orders drop constraint if exists website_failed_orders_remark_updated_by_fkey;
alter table website_failed_orders add constraint website_failed_orders_remark_updated_by_fkey
  foreign key (remark_updated_by) references users(id);
