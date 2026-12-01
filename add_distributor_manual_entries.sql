-- Distributor Ledger manual (pre-system) entries — lets a ledger-edit user
-- backfill money history that existed before this Ledger (and even this
-- app) existed: a flat date + amount line, either "given" (behaves like a
-- Purchase Invoice — adds to what the distributor owes) or "received"
-- (behaves like a Payment — reduces it). No book/qty detail, by design —
-- this is Ledger-only bookkeeping and never touches allotments, stock, or
-- anything on the Distributors tab.
-- Run this once in Supabase → SQL Editor.

CREATE TABLE IF NOT EXISTS distributor_manual_entries (
  id              uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  institution_id  uuid        NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  entry_type      text        NOT NULL CHECK (entry_type IN ('given', 'received')),
  entry_date      date        NOT NULL,
  amount          numeric     NOT NULL CHECK (amount > 0),
  notes           text,
  created_by      uuid        REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_distributor_manual_entries_institution ON distributor_manual_entries (institution_id);

ALTER TABLE distributor_manual_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_authenticated_read_distributor_manual_entries" ON distributor_manual_entries;
CREATE POLICY "allow_authenticated_read_distributor_manual_entries"
  ON distributor_manual_entries FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_authenticated_insert_distributor_manual_entries" ON distributor_manual_entries;
CREATE POLICY "allow_authenticated_insert_distributor_manual_entries"
  ON distributor_manual_entries FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "allow_authenticated_delete_distributor_manual_entries" ON distributor_manual_entries;
CREATE POLICY "allow_authenticated_delete_distributor_manual_entries"
  ON distributor_manual_entries FOR DELETE TO authenticated USING (true);

-- Also closes a gap from the original Ledger migration: distributor_payments
-- was never given an UPDATE policy, so the "Edit Payment" feature added
-- after it would silently fail under RLS. Adding it here.
DROP POLICY IF EXISTS "allow_authenticated_update_distributor_payments" ON distributor_payments;
CREATE POLICY "allow_authenticated_update_distributor_payments"
  ON distributor_payments FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
