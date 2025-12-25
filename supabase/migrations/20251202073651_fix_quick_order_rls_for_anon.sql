/*
  # Fix Quick Order RLS for Anonymous Access

  1. Changes
    - Drop existing RLS policies that use auth.uid()
    - Create new policies that allow access to anon users
    - Our app uses custom authentication, not Supabase Auth
    
  2. Security
    - Allow anon users to perform all operations
    - Application-level security handles user permissions
    - RLS is open to allow custom auth to work
*/

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view quick orders" ON quick_order_tbl;
DROP POLICY IF EXISTS "Users can create quick orders" ON quick_order_tbl;
DROP POLICY IF EXISTS "Users can update own quick orders" ON quick_order_tbl;
DROP POLICY IF EXISTS "Users can delete own quick orders" ON quick_order_tbl;

-- Create new policies for anon access
CREATE POLICY "Allow anon to view quick orders"
  ON quick_order_tbl FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon to create quick orders"
  ON quick_order_tbl FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon to update quick orders"
  ON quick_order_tbl FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow anon to delete quick orders"
  ON quick_order_tbl FOR DELETE
  TO anon
  USING (true);
