-- distributor_manual_entries got SELECT/INSERT/DELETE policies in
-- add_distributor_manual_entries.sql but no UPDATE policy, so editing a
-- manual entry (added so admins can fix a backfilled entry without
-- deleting + re-adding it) would silently fail once RLS enforces it.
-- Run this once in Supabase → SQL Editor.

DROP POLICY IF EXISTS "allow_authenticated_update_distributor_manual_entries" ON distributor_manual_entries;
CREATE POLICY "allow_authenticated_update_distributor_manual_entries"
  ON distributor_manual_entries FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
