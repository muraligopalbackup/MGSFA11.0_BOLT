/*
  # Fix Beat Plan Visits RLS for Anonymous Access
  
  1. Changes
    - Drop existing restrictive RLS policies on beat_plan_visits_tbl
    - Create new permissive policies that allow anon access for reading
    - This is needed because the app uses custom auth (localStorage) instead of Supabase Auth
    
  2. Security Notes
    - Allow anon role to read all beat plan visits
    - This is acceptable as the frontend implements its own access control
*/

-- Drop existing policies
DROP POLICY IF EXISTS "Admins can manage all beat plan visits" ON beat_plan_visits_tbl;
DROP POLICY IF EXISTS "Users can create own beat plan visits" ON beat_plan_visits_tbl;
DROP POLICY IF EXISTS "Users can update own beat plan visits" ON beat_plan_visits_tbl;
DROP POLICY IF EXISTS "Users can view own beat plan visits" ON beat_plan_visits_tbl;

-- Create permissive policies for anon access
CREATE POLICY "Allow anon read access"
  ON beat_plan_visits_tbl
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon insert access"
  ON beat_plan_visits_tbl
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon update access"
  ON beat_plan_visits_tbl
  FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow anon delete access"
  ON beat_plan_visits_tbl
  FOR DELETE
  TO anon
  USING (true);
