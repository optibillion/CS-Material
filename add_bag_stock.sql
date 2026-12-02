-- Bag stock tracking — lets admins record how many bags were
-- received (in batches, over time) so the Bags page can show
-- Total vs Issued vs Remaining instead of just a running issued
-- count. Remaining is always computed live as
-- (sum of bag_stock_additions.qty) - (staff_bag_issuances count +
-- students.bag_issued=true count), so any bags already issued
-- before this table existed are automatically reconciled the
-- moment the first stock total is entered — no manual backfill
-- of issuance rows needed.
-- Run this in Supabase → SQL Editor.

CREATE TABLE IF NOT EXISTS bag_stock_additions (
  id         uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  qty        integer     NOT NULL CHECK (qty > 0),
  note       text,
  added_by   uuid        REFERENCES users(id),
  added_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE bag_stock_additions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_authenticated_read_bag_stock_additions" ON bag_stock_additions;
CREATE POLICY "allow_authenticated_read_bag_stock_additions"
  ON bag_stock_additions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_authenticated_insert_bag_stock_additions" ON bag_stock_additions;
CREATE POLICY "allow_authenticated_insert_bag_stock_additions"
  ON bag_stock_additions FOR INSERT TO authenticated WITH CHECK (true);
