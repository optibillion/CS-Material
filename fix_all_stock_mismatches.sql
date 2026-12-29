-- ============================================================
-- One-time bulk fix: true up every book's available_qty to match
-- the full ledger (total received minus every real outflow),
-- exactly as computed by full_stock_reconciliation.sql.
--
-- SCOPE — this changes ONE thing and nothing else:
--   stock.available_qty  — for the latest stock row per book
--     (same row-selection rule adjust_stock() itself uses:
--      order by id desc limit 1)
--
-- It does NOT touch:
--   - stock.total_qty (what was ever received stays untouched —
--     that's a historical fact, not something to fabricate)
--   - stock_corrections (no new rows inserted there — logging a
--     correction there would cancel itself out of this exact
--     formula and make the mismatch look unfixed on re-check)
--   - sales / issuances / allotments / internal_issuances — none
--     of the underlying transaction history is touched
--   - any other table
--
-- Formula per book (identical to full_stock_reconciliation.sql):
--   expected_available =
--       total_qty
--       - sold_net                 (sales, net of returns)
--       - issued_net                (student issuance, net of
--                                     reversals; previous-issuance
--                                     records are excluded — they
--                                     never deducted, by design)
--       - allotted_net               (distributor allotments —
--                                     returns are stored as negative
--                                     qty rows, so they already net
--                                     out correctly here)
--       - internal_issued_net        (staff/campus issuance, only
--                                     rows that actually deducted)
--       + manual_correction_net      (any already-logged Correct-
--                                     button corrections, honored
--                                     as-is)
--
-- Negative results are kept as-is — a real shortfall shows as a
-- negative number instead of being floored at 0.
--
-- Run the PREVIEW (step 1) first and read it. Only run the UPDATE
-- (step 2) once you're satisfied it matches what you expect. A
-- backup of the `stock` table (or the whole DB) should already be
-- in hand before step 2.
-- ============================================================

-- ------------------------------------------------------------
-- STEP 1 — PREVIEW ONLY. Read-only, changes nothing. Run this
-- first and sanity-check the "delta" column before proceeding.
-- ------------------------------------------------------------
with sold as (
  select book_id,
    coalesce(sum(qty) filter (where is_returned = false), 0) as sold_net
  from sales
  group by book_id
),
issued as (
  select book_id,
    count(*) filter (where is_previous_issuance = false and is_reversed = false) as issued_net
  from issuances
  group by book_id
),
allotted as (
  select book_id, coalesce(sum(qty), 0) as allotted_net
  from allotments
  group by book_id
),
internal_issued as (
  select book_id,
    coalesce(sum(qty) filter (where stock_deducted = true), 0) as internal_issued_net
  from internal_issuances
  group by book_id
),
corrected as (
  select book_id, coalesce(sum(delta), 0) as net_corrected
  from stock_corrections
  group by book_id
),
target_row as (
  select distinct on (s.book_id)
    s.id as stock_id, s.book_id, s.total_qty, s.available_qty as current_available_qty
  from stock s
  order by s.book_id, s.id desc
)
select
  b.title, b.exam_level, b.unit, b.part, b.medium,
  tr.current_available_qty,
  (tr.total_qty
    - coalesce(so.sold_net, 0)
    - coalesce(i.issued_net, 0)
    - coalesce(al.allotted_net, 0)
    - coalesce(ii.internal_issued_net, 0)
    + coalesce(co.net_corrected, 0))            as expected_available,
  ((tr.total_qty
    - coalesce(so.sold_net, 0)
    - coalesce(i.issued_net, 0)
    - coalesce(al.allotted_net, 0)
    - coalesce(ii.internal_issued_net, 0)
    + coalesce(co.net_corrected, 0))
    - tr.current_available_qty)                 as delta_to_be_applied
from target_row tr
join books b on b.id = tr.book_id
left join sold so on so.book_id = tr.book_id
left join issued i on i.book_id = tr.book_id
left join allotted al on al.book_id = tr.book_id
left join internal_issued ii on ii.book_id = tr.book_id
left join corrected co on co.book_id = tr.book_id
where (tr.total_qty
    - coalesce(so.sold_net, 0)
    - coalesce(i.issued_net, 0)
    - coalesce(al.allotted_net, 0)
    - coalesce(ii.internal_issued_net, 0)
    + coalesce(co.net_corrected, 0)) <> tr.current_available_qty
order by abs(((tr.total_qty
    - coalesce(so.sold_net, 0)
    - coalesce(i.issued_net, 0)
    - coalesce(al.allotted_net, 0)
    - coalesce(ii.internal_issued_net, 0)
    + coalesce(co.net_corrected, 0))
    - tr.current_available_qty)) desc;


-- ------------------------------------------------------------
-- STEP 2 — THE ACTUAL FIX. Only run after reviewing step 1.
--
-- begin/update/commit are now in ONE block on purpose — pasting
-- them as separate "Run" clicks risks them landing on different
-- pooled connections in the SQL Editor, so the commit (or an
-- implicit rollback) never actually applies to the same
-- transaction as the update. Paste this entire STEP 2 block,
-- including the trailing commit, and click Run exactly once.
--
-- Only touches stock.available_qty, only on rows that actually
-- differ from the ledger-computed value.
-- ------------------------------------------------------------
begin;

with sold as (
  select book_id,
    coalesce(sum(qty) filter (where is_returned = false), 0) as sold_net
  from sales
  group by book_id
),
issued as (
  select book_id,
    count(*) filter (where is_previous_issuance = false and is_reversed = false) as issued_net
  from issuances
  group by book_id
),
allotted as (
  select book_id, coalesce(sum(qty), 0) as allotted_net
  from allotments
  group by book_id
),
internal_issued as (
  select book_id,
    coalesce(sum(qty) filter (where stock_deducted = true), 0) as internal_issued_net
  from internal_issuances
  group by book_id
),
corrected as (
  select book_id, coalesce(sum(delta), 0) as net_corrected
  from stock_corrections
  group by book_id
),
target_row as (
  select distinct on (s.book_id)
    s.id as stock_id, s.book_id, s.total_qty, s.available_qty as current_available_qty
  from stock s
  order by s.book_id, s.id desc
),
computed as (
  select
    tr.stock_id,
    (tr.total_qty
      - coalesce(so.sold_net, 0)
      - coalesce(i.issued_net, 0)
      - coalesce(al.allotted_net, 0)
      - coalesce(ii.internal_issued_net, 0)
      + coalesce(co.net_corrected, 0))           as new_available_qty
  from target_row tr
  left join sold so on so.book_id = tr.book_id
  left join issued i on i.book_id = tr.book_id
  left join allotted al on al.book_id = tr.book_id
  left join internal_issued ii on ii.book_id = tr.book_id
  left join corrected co on co.book_id = tr.book_id
  where (tr.total_qty
      - coalesce(so.sold_net, 0)
      - coalesce(i.issued_net, 0)
      - coalesce(al.allotted_net, 0)
      - coalesce(ii.internal_issued_net, 0)
      + coalesce(co.net_corrected, 0)) <> tr.current_available_qty
)
update stock
set available_qty = computed.new_available_qty
from computed
where stock.id = computed.stock_id;

commit;

-- Postgres will report the UPDATE's row count followed by COMMIT.
-- Both messages appearing means it's actually applied this time.
-- If you only see the UPDATE count and no COMMIT confirmation,
-- something interrupted it — tell me before re-running.


-- ------------------------------------------------------------
-- STEP 3 — VERIFY, PER BOOK. Run after Step 2's commit.
-- Independently re-derives each book's own expected value from
-- its own transactions (same formula, recomputed fresh — not
-- reading back what Step 2 wrote) and compares it to what's
-- actually sitting in stock.available_qty now. still_wrong = 0
-- rows means every book's number came only from its own ledger,
-- nothing bled across rows, and total_qty was never touched.
-- ------------------------------------------------------------
with sold as (
  select book_id, coalesce(sum(qty) filter (where is_returned = false), 0) as sold_net
  from sales group by book_id
),
issued as (
  select book_id,
    count(*) filter (where is_previous_issuance = false and is_reversed = false) as issued_net
  from issuances group by book_id
),
allotted as (
  select book_id, coalesce(sum(qty), 0) as allotted_net
  from allotments group by book_id
),
internal_issued as (
  select book_id, coalesce(sum(qty) filter (where stock_deducted = true), 0) as internal_issued_net
  from internal_issuances group by book_id
),
corrected as (
  select book_id, coalesce(sum(delta), 0) as net_corrected
  from stock_corrections group by book_id
),
target_row as (
  select distinct on (s.book_id)
    s.id as stock_id, s.book_id, s.total_qty, s.available_qty
  from stock s
  order by s.book_id, s.id desc
)
select
  b.title, b.exam_level, b.unit, b.part, b.medium,
  tr.total_qty, tr.available_qty as actual_now,
  (tr.total_qty
    - coalesce(so.sold_net, 0) - coalesce(i.issued_net, 0)
    - coalesce(al.allotted_net, 0) - coalesce(ii.internal_issued_net, 0)
    + coalesce(co.net_corrected, 0))              as freshly_recomputed_expected
from target_row tr
join books b on b.id = tr.book_id
left join sold so on so.book_id = tr.book_id
left join issued i on i.book_id = tr.book_id
left join allotted al on al.book_id = tr.book_id
left join internal_issued ii on ii.book_id = tr.book_id
left join corrected co on co.book_id = tr.book_id
where tr.available_qty <> (tr.total_qty
    - coalesce(so.sold_net, 0) - coalesce(i.issued_net, 0)
    - coalesce(al.allotted_net, 0) - coalesce(ii.internal_issued_net, 0)
    + coalesce(co.net_corrected, 0));
-- Expect: 0 rows returned. Any row here is still wrong and needs
-- a look — it should not happen after Step 2 committed cleanly.
