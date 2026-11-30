-- Distributors Ledger: tracks money received from each distributor
-- against what they owe. "Owed" is derived from existing allotments
-- (SUM(unit_mrp * (1 - discount_pct/100) * qty), same formula already used
-- for Distributor Totals / Grand Bill — a return's negative qty nets it
-- down automatically). A payment is its own row here — amount, date paid,
-- and how it was paid — and never mutates an allotment row.
--
-- Also adds a dedicated permission (can_ledger: 'view' | 'edit') so access
-- can be granted per-user from Admin -> Users, independent of Distributors
-- (can_allot) access — same pattern as can_allot/can_stock/can_price.
-- Run this once in Supabase -> SQL Editor.

CREATE TABLE IF NOT EXISTS distributor_payments (
  id              uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  institution_id  uuid        NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  amount          numeric     NOT NULL CHECK (amount > 0),
  paid_at         date        NOT NULL,
  mode            text        NOT NULL CHECK (mode IN ('cash', 'upi', 'bank_transfer', 'cheque', 'other')),
  notes           text,
  received_by     uuid        REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_distributor_payments_institution ON distributor_payments (institution_id);

ALTER TABLE distributor_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_authenticated_read_distributor_payments" ON distributor_payments;
CREATE POLICY "allow_authenticated_read_distributor_payments"
  ON distributor_payments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "allow_authenticated_insert_distributor_payments" ON distributor_payments;
CREATE POLICY "allow_authenticated_insert_distributor_payments"
  ON distributor_payments FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "allow_authenticated_delete_distributor_payments" ON distributor_payments;
CREATE POLICY "allow_authenticated_delete_distributor_payments"
  ON distributor_payments FOR DELETE TO authenticated USING (true);

ALTER TABLE users ADD COLUMN IF NOT EXISTS can_ledger text;
