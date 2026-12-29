-- ============================================================
-- Per-book breakdown, computed straight from the raw tables using
-- the EXACT same formulas the Inventory → book history modal uses
-- in the frontend (src/pages/admin/Inventory.jsx, BookHistoryModal):
--
--   issuances     = issuances, is_previous_issuance=false, is_reversed=false → count(*)
--   prev_issue    = issuances, is_previous_issuance=true                    → count(*)
--   sales         = sales, is_returned=false                                → sum(qty)
--   allotted      = allotments                                              → sum(qty)   [net; returns are negative rows]
--   allot_returns = allotments, qty < 0                                     → sum(-qty)  [gross returned]
--   allot_given   = allotments, qty > 0                                     → sum(qty)   [gross given, for reference]
--   internal      = internal_issuances, stock_deducted=true                 → sum(qty)
--   internal_info = internal_issuances, stock_deducted=false                → sum(qty)   [recorded, never deducted]
--   corrections   = stock_corrections                                       → sum(delta)
--
-- available_now is read straight from stock.available_qty (the
-- same value the modal's "Available now" row shows).
--
-- mismatch = available_now - (total_qty - sales - issuances -
--            allotted - internal + corrections). Should be 0 for
--            every row after the bulk fix + commit.
--
-- Pick any book here, open its history modal in the app, and
-- every tile (Issuances / Prev. Issue / Sales / Allotted /
-- Allot. Returns / Internal / Available now / Mismatch) should
-- read identically to this row. A mismatch between this query
-- and what the UI shows for the same book would mean the
-- frontend's own computation has a bug independent of the data
-- itself — not something this query can have, since it reads the
-- same tables with the same filters the modal does.
-- ============================================================

with sold as (
  select book_id, coalesce(sum(qty) filter (where is_returned = false), 0) as sales
  from sales group by book_id
),
issued as (
  select book_id,
    count(*) filter (where is_previous_issuance = false and is_reversed = false) as issuances,
    count(*) filter (where is_previous_issuance = true)                          as prev_issue
  from issuances group by book_id
),
allotted as (
  select book_id,
    coalesce(sum(qty), 0)                                   as allotted,
    coalesce(sum(-qty) filter (where qty < 0), 0)            as allot_returns,
    coalesce(sum(qty) filter (where qty > 0), 0)             as allot_given
  from allotments group by book_id
),
internal as (
  select book_id,
    coalesce(sum(qty) filter (where stock_deducted = true), 0)  as internal,
    coalesce(sum(qty) filter (where stock_deducted = false), 0) as internal_info
  from internal_issuances group by book_id
),
corrected as (
  select book_id, coalesce(sum(delta), 0) as corrections
  from stock_corrections group by book_id
),
stock_row as (
  select distinct on (s.book_id)
    s.book_id, s.total_qty, s.available_qty as available_now
  from stock s
  order by s.book_id, s.id desc
)
select
  b.title, b.exam_level, b.unit, b.part, b.medium,
  coalesce(i.issuances, 0)      as issuances,
  coalesce(i.prev_issue, 0)     as prev_issue,
  coalesce(so.sales, 0)         as sales,
  coalesce(al.allotted, 0)      as allotted,
  coalesce(al.allot_returns, 0) as allot_returns,
  coalesce(al.allot_given, 0)   as allot_given,
  coalesce(ii.internal, 0)      as internal,
  coalesce(ii.internal_info, 0) as internal_info,
  coalesce(co.corrections, 0)   as corrections,
  sr.total_qty                  as total_in,
  sr.available_now,
  (sr.available_now - (sr.total_qty
      - coalesce(so.sales, 0) - coalesce(i.issuances, 0)
      - coalesce(al.allotted, 0) - coalesce(ii.internal, 0)
      + coalesce(co.corrections, 0)))              as mismatch
from books b
join stock_row sr on sr.book_id = b.id
left join sold so on so.book_id = b.id
left join issued i on i.book_id = b.id
left join allotted al on al.book_id = b.id
left join internal ii on ii.book_id = b.id
left join corrected co on co.book_id = b.id
order by abs(sr.available_now - (sr.total_qty
      - coalesce(so.sales, 0) - coalesce(i.issuances, 0)
      - coalesce(al.allotted, 0) - coalesce(ii.internal, 0)
      + coalesce(co.corrections, 0))) desc,
  b.title;
