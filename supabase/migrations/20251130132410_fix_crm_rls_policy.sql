/*
  # Fix CRM Activity RLS Policies
  
  1. Changes
    - Drop existing insert policy that's too restrictive
    - Create new insert policy that properly validates auth.uid() against user_master_tbl
    - This allows authenticated users who exist in user_master_tbl to create activities
*/

-- Drop the existing restrictive policy
DROP POLICY IF EXISTS "Users can create CRM activities" ON crm_activity_tbl;

-- Create new policy that checks if auth.uid() exists in user_master_tbl
CREATE POLICY "Users can create CRM activities"
  ON crm_activity_tbl
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_master_tbl
      WHERE user_master_tbl.id = auth.uid()
      AND user_master_tbl.is_active = true
    )
    AND created_by = auth.uid()
  );
