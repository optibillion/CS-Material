-- ============================================================
-- Website Failed Orders: stop logging the same checkout retry as
-- a brand new lead, and stop a resolved lead from reappearing as
-- "New" when the customer retries again.
--
-- The checkout website (not this repo — this table is created
-- directly in Supabase, same as the other website_* tables) inserts
-- a new row every single time a payment attempt fails or times out.
-- A customer who fails/retries 3 times for the same product used to
-- create 3 separate rows with 3 different attempt_ids. Marking one
-- of them Contacted/Purchased in the admin panel only updates that
-- one row (WebsiteFailedOrders.jsx does `.eq('id', lead.id)`) — the
-- other attempts for the same person sat there as "New" forever and
-- kept showing up as if the lead had "come back" after being handled.
--
-- Fix: a BEFORE INSERT trigger that looks for an existing row for
-- the same phone + same product within a rolling window (24h —
-- long enough to cover same-day retries, short enough not to merge
-- unrelated purchases weeks apart). If one exists:
--   - its attempt_id / attempt_date / amount / razorpay ids / error
--     reason are refreshed to this latest attempt (so the lead the
--     admin opens always reflects the most recent failure), and
--   - the new row is NOT inserted (trigger returns null) — no
--     duplicate, no reset of status/remark/attribution.
-- If the existing row was already Contacted/Purchased, its status
-- is left exactly as-is — a new failed retry does not resurrect a
-- handled lead back to "New".
--
-- If no match is found (new customer, different product, or outside
-- the window), the insert proceeds normally and a new lead is created.
--
-- Run this once in Supabase → SQL Editor.
-- ============================================================

create or replace function dedupe_website_failed_order()
returns trigger
language plpgsql
as $$
declare
  dup record;
  v_attempt_date timestamptz;
begin
  v_attempt_date := coalesce(new.attempt_date, now());

  if new.phone is null or new.product_name is null then
    return new;
  end if;

  select id into dup
  from website_failed_orders
  where trim(phone) = trim(new.phone)
    and product_name = new.product_name
    and attempt_date between v_attempt_date - interval '24 hours'
                         and v_attempt_date + interval '24 hours'
  order by attempt_date desc
  limit 1;

  if dup.id is not null then
    update website_failed_orders set
      attempt_id = coalesce(new.attempt_id, attempt_id),
      attempt_date = v_attempt_date,
      amount = coalesce(new.amount, amount),
      razorpay_order_id = coalesce(new.razorpay_order_id, razorpay_order_id),
      razorpay_payment_id = coalesce(new.razorpay_payment_id, razorpay_payment_id),
      error_reason = coalesce(new.error_reason, error_reason),
      error_description = coalesce(new.error_description, error_description)
    where id = dup.id;

    return null;
  end if;

  return new;
end;
$$;

drop trigger if exists website_failed_orders_dedupe on website_failed_orders;
create trigger website_failed_orders_dedupe
  before insert on website_failed_orders
  for each row execute function dedupe_website_failed_order();
