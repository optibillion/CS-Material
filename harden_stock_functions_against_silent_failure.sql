-- ============================================================
-- Closes the actual root cause behind the stock drift we spent
-- this whole session cleaning up: adjust_stock() and
-- add_stock_reconciled() are plain functions (not SECURITY
-- DEFINER), so their internal UPDATE runs under the CALLING
-- user's own row-level-security policies on `stock` — not the
-- function owner's. If any role/user ever has SELECT but not
-- UPDATE rights on `stock` (an RLS gap, not a logic bug), the
-- function's own SELECT ... FOR UPDATE still finds the row, but
-- the UPDATE silently matches zero rows under RLS, returns NULL,
-- and raises NO ERROR. The caller sees success. The sale/
-- issuance/allotment row commits fine. Only the stock count
-- silently stops moving — exactly the shape of every mismatch we
-- found and fixed this session.
--
-- Two changes, both belt-and-braces, applied to BOTH functions:
--
--   1. SECURITY DEFINER (+ SET search_path = public, the standard
--      safe pairing) — the function now runs with the DEFINING
--      role's privileges, not the caller's, so an RLS gap on the
--      calling user's role can no longer block the write at all.
--      This is safe here specifically because both functions take
--      no caller-controlled SQL, only a book_id and an integer
--      delta/qty — there's no injection surface and no broadened
--      read access, only "this one exact UPDATE always lands."
--
--   2. A GET DIAGNOSTICS check right after the UPDATE in both
--      functions: we already proved a row exists (v_id is not
--      null from the SELECT), so the UPDATE must affect exactly
--      one row. If it somehow affects zero, RAISE EXCEPTION
--      instead of silently returning NULL. A real exception comes
--      back as a real Postgres error, which supabase-js surfaces
--      as `error` — which src/lib/supabase.js's adjustStock() now
--      throws on (see that file), instead of only toasting and
--      continuing as if nothing happened.
--
-- Run this once in Supabase → SQL Editor, after confirming
-- add_atomic_stock_functions.sql and
-- fix_add_stock_always_reconciles.sql have both already been run
-- (this replaces the function bodies in place; same signatures,
-- same grants, nothing else changes).
-- ============================================================

create or replace function adjust_stock(p_book_id uuid, p_delta integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_available integer;
  v_rows integer;
begin
  select id into v_id
  from stock
  where book_id = p_book_id
  order by id desc
  limit 1
  for update;

  if v_id is not null then
    update stock set available_qty = available_qty + p_delta
    where id = v_id
    returning available_qty into v_available;

    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'adjust_stock: found stock row % for book % but UPDATE affected 0 rows — this should never happen now that the function is SECURITY DEFINER; investigate immediately', v_id, p_book_id;
    end if;

    return v_available;
  end if;

  -- no stock row exists yet — only worth creating one to show a
  -- deficit; crediting a book with no stock history ever is a no-op
  if p_delta < 0 then
    insert into stock (book_id, location, total_qty, available_qty, low_stock_threshold)
    values (p_book_id, 'Main Campus', 0, p_delta, 50)
    returning available_qty into v_available;
    return v_available;
  end if;

  return null;
end;
$$;

grant execute on function adjust_stock(uuid, integer) to authenticated;


create or replace function add_stock_reconciled(p_book_id uuid, p_qty integer)
returns table(
  id uuid, total_qty integer, available_qty integer,
  sold_qty integer, issued_qty integer, allotted_qty integer,
  internal_qty integer, correction_net integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_existing_total integer;
  v_total_qty integer;
  v_sold integer;
  v_issued integer;
  v_allotted integer;
  v_internal integer;
  v_correction integer;
  v_available integer;
  v_rows integer;
begin
  select stock.id, stock.total_qty into v_id, v_existing_total
  from stock
  where stock.book_id = p_book_id
  order by stock.id desc
  limit 1
  for update;

  select coalesce(sum(s.qty), 0) into v_sold
  from sales s where s.book_id = p_book_id and s.is_returned = false;

  select count(*) into v_issued
  from issuances i where i.book_id = p_book_id and i.is_previous_issuance = false and i.is_reversed = false;

  select coalesce(sum(a.qty), 0) into v_allotted
  from allotments a where a.book_id = p_book_id;

  select coalesce(sum(ii.qty), 0) into v_internal
  from internal_issuances ii where ii.book_id = p_book_id and ii.stock_deducted = true;

  select coalesce(sum(c.delta), 0) into v_correction
  from stock_corrections c where c.book_id = p_book_id;

  v_total_qty := coalesce(v_existing_total, 0) + p_qty;
  v_available := v_total_qty - v_sold - v_issued - v_allotted - v_internal + v_correction;

  if v_id is not null then
    update stock set total_qty = v_total_qty, available_qty = v_available
    where stock.id = v_id;

    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'add_stock_reconciled: found stock row % for book % but UPDATE affected 0 rows — this should never happen now that the function is SECURITY DEFINER; investigate immediately', v_id, p_book_id;
    end if;
  else
    insert into stock (book_id, location, total_qty, available_qty, low_stock_threshold)
    values (p_book_id, 'Main Campus', v_total_qty, v_available, 50)
    returning stock.id into v_id;
  end if;

  return query
  select v_id, v_total_qty, v_available, v_sold, v_issued, v_allotted, v_internal, v_correction;
end;
$$;

grant execute on function add_stock_reconciled(uuid, integer) to authenticated;
