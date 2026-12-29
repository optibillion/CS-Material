-- ============================================================
-- True atomicity: if the stock adjustment fails, the triggering
-- sale/issuance/allotment/internal-issuance change now fails and
-- rolls back WITH it — not two separate client-side calls where
-- the first can succeed while the second silently doesn't.
--
-- Mechanism: AFTER INSERT/UPDATE/DELETE triggers on the four
-- tables that move stock (sales, issuances, allotments,
-- internal_issuances) call adjust_stock() — the same
-- SECURITY DEFINER function from
-- harden_stock_functions_against_silent_failure.sql, which
-- already raises a real exception instead of failing silently.
-- An exception raised inside an AFTER trigger rolls back the
-- entire triggering statement, in the SAME transaction — so the
-- sale/issuance/allotment row itself never commits if the stock
-- write didn't.
--
-- IMPORTANT: run harden_stock_functions_against_silent_failure.sql
-- BEFORE this file — these triggers call adjust_stock() and
-- depend on it already being SECURITY DEFINER.
--
-- IMPORTANT: once this is run, the app's own adjustStock() calls
-- at every one of these call sites MUST be removed (done in this
-- same change, see the accompanying code diff) — otherwise stock
-- gets adjusted twice: once by the trigger, once by the leftover
-- client call.
--
-- Every delta below was verified against the exact current app
-- logic in src/pages/admin/*.jsx and src/pages/issuer/*.jsx
-- before being moved here — same signs, same conditions.
-- ============================================================

-- ------------------------------------------------------------
-- SALES: insert deducts qty; is_returned flipping false→true
-- credits qty back. Guards against firing on an update that
-- isn't actually a return (e.g. editing buyer name).
-- ------------------------------------------------------------
create or replace function trg_sales_stock_apply()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    perform adjust_stock(new.book_id, -coalesce(new.qty, 1));
  elsif tg_op = 'UPDATE' then
    if old.is_returned is distinct from true and new.is_returned = true then
      perform adjust_stock(new.book_id, coalesce(new.qty, 1));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists sales_stock_apply on sales;
create trigger sales_stock_apply
  after insert or update on sales
  for each row execute function trg_sales_stock_apply();


-- ------------------------------------------------------------
-- ISSUANCES: insert deducts 1, but only for a real issuance
-- (is_previous_issuance=false — a previous-issuance record is a
-- historical note that never touched stock). is_reversed flipping
-- false→true credits 1 back, same previous-issuance exclusion.
-- ------------------------------------------------------------
create or replace function trg_issuances_stock_apply()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if new.is_previous_issuance is distinct from true then
      perform adjust_stock(new.book_id, -1);
    end if;
  elsif tg_op = 'UPDATE' then
    if new.is_previous_issuance is distinct from true
       and old.is_reversed is distinct from true
       and new.is_reversed = true then
      perform adjust_stock(new.book_id, 1);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists issuances_stock_apply on issuances;
create trigger issuances_stock_apply
  after insert or update on issuances
  for each row execute function trg_issuances_stock_apply();


-- ------------------------------------------------------------
-- ALLOTMENTS: qty is already signed (positive = given to
-- distributor, deducts; negative = returned by distributor,
-- credits) — so a plain insert always applies -qty, covering
-- both gives and returns with the same rule.
--
-- On UPDATE (Edit Qty or Change Book in InstitutionDetail.jsx):
-- undo the OLD row's effect in full (+old.qty on old.book_id),
-- then apply the NEW row's effect in full (-new.qty on
-- new.book_id). When book_id didn't change this nets to exactly
-- "old.qty - new.qty" on that one book, matching Edit Qty's
-- existing math; when book_id did change (Change Book) it
-- correctly moves the whole effect from one book to the other.
-- Verified against both call sites' current logic line by line.
-- ------------------------------------------------------------
create or replace function trg_allotments_stock_apply()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    perform adjust_stock(new.book_id, -new.qty);
  elsif tg_op = 'UPDATE' then
    perform adjust_stock(old.book_id, old.qty);
    perform adjust_stock(new.book_id, -new.qty);
  end if;
  return new;
end;
$$;

drop trigger if exists allotments_stock_apply on allotments;
create trigger allotments_stock_apply
  after insert or update on allotments
  for each row execute function trg_allotments_stock_apply();


-- ------------------------------------------------------------
-- INTERNAL_ISSUANCES: insert deducts qty, but only when
-- stock_deducted=true (staff can log a record-only internal
-- issuance that never touches stock, same idea as previous
-- issuance). Undo is a DELETE (Internal.jsx's undoTxn removes
-- the row outright) — credits qty back if the deleted row had
-- actually deducted.
-- ------------------------------------------------------------
create or replace function trg_internal_issuances_stock_apply()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if new.stock_deducted = true then
      perform adjust_stock(new.book_id, -coalesce(new.qty, 1));
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.stock_deducted = true then
      perform adjust_stock(old.book_id, coalesce(old.qty, 1));
    end if;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists internal_issuances_stock_apply on internal_issuances;
create trigger internal_issuances_stock_apply
  after insert or delete on internal_issuances
  for each row execute function trg_internal_issuances_stock_apply();
