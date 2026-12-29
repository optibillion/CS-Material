-- ============================================================
-- Targeted fix for the two combined-medium ("both") books that
-- the bulk fix (fix_all_stock_mismatches.sql) didn't actually
-- land for:
--   - सामान्य हिन्दी एवं व्याकरण (Mains, Paper 5)
--   - हिन्दी निबंध एवं प्रारूप लेखन (Mains, Paper 6)
--
-- Same formula, same scope as the bulk fix — only
-- stock.available_qty changes, nothing else (not total_qty, not
-- any other table). These are confirmed to be legitimately
-- single combined-medium rows (not meant to be split into
-- hindi/english), so the fix is identical to every other book:
--   available_qty := total_qty - all real outflow (+ corrections)
--
-- Run everything below in ONE paste / ONE "Run" click, in a
-- single SQL Editor tab, so begin/update/commit can't end up
-- split across different connections like last time.
-- ============================================================

begin;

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
    s.id as stock_id, s.book_id, s.total_qty, s.available_qty as current_available_qty
  from stock s
  join books b on b.id = s.book_id
  where b.title in ('सामान्य हिन्दी एवं व्याकरण', 'हिन्दी निबंध एवं प्रारूप लेखन')
  order by s.book_id, s.id desc
),
computed as (
  select tr.stock_id, tr.book_id, tr.current_available_qty,
    (tr.total_qty
      - coalesce(so.sold_net, 0)
      - coalesce(i.issued_net, 0)
      - coalesce(al.allotted_net, 0)
      - coalesce(ii.internal_issued_net, 0)
      + coalesce(co.net_corrected, 0))          as new_available_qty
  from target_row tr
  left join sold so on so.book_id = tr.book_id
  left join issued i on i.book_id = tr.book_id
  left join allotted al on al.book_id = tr.book_id
  left join internal_issued ii on ii.book_id = tr.book_id
  left join corrected co on co.book_id = tr.book_id
)
update stock
set available_qty = computed.new_available_qty
from computed
where stock.id = computed.stock_id;

-- Expect: UPDATE 2
-- If it says UPDATE 2 and the numbers look right, run: commit;
-- If anything looks off, run: rollback;
