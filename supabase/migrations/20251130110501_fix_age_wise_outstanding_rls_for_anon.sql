/*
  # Fix Age Wise Outstanding RLS for Anonymous Access
  
  1. Changes
    - Drop existing restrictive RLS policies on age_wise_outstanding_tbl
    - Create new permissive policies that allow anon access
    - This is needed because the app uses custom auth (localStorage) instead of Supabase Auth
    
  2. Security Notes
    - Allow anon role to read, insert, update, and delete age wise outstanding records
    - Frontend implements its own access control
*/

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view age wise outstanding" ON age_wise_outstanding_tbl;
DROP POLICY IF EXISTS "Users can insert age wise outstanding" ON age_wise_outstanding_tbl;
DROP POLICY IF EXISTS "Users can update age wise outstanding" ON age_wise_outstanding_tbl;
DROP POLICY IF EXISTS "Users can delete age wise outstanding" ON age_wise_outstanding_tbl;

-- Create permissive policies for anon access
CREATE POLICY "Allow anon read access"
  ON age_wise_outstanding_tbl
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon insert access"
  ON age_wise_outstanding_tbl
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon update access"
  ON age_wise_outstanding_tbl
  FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow anon delete access"
  ON age_wise_outstanding_tbl
  FOR DELETE
  TO anon
  USING (true);
