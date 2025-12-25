/*
  # Fix CRM Module and Add History Tracking
  
  1. Changes
    - Fix RLS policy for crm_activity_tbl to work with anon access
    - Add crm_activity_history_tbl for tracking notes/updates
    - Update status values to match requirements: open, working_on, closed
    - Add next_appointment_time field
    
  2. New Tables
    - `crm_activity_history_tbl`
      - Tracks all updates to CRM activities
      - Stores historical notes with timestamps
      - Records who made each update
      
  3. Security
    - Enable RLS on history table
    - Fix RLS policies for activity table
*/

-- Update CRM activity status check constraint
ALTER TABLE crm_activity_tbl DROP CONSTRAINT IF EXISTS crm_activity_tbl_status_check;
ALTER TABLE crm_activity_tbl ADD CONSTRAINT crm_activity_tbl_status_check 
  CHECK (status IN ('open', 'working_on', 'closed'));

-- Add next_appointment_time if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'crm_activity_tbl' AND column_name = 'next_appointment_time'
  ) THEN
    ALTER TABLE crm_activity_tbl ADD COLUMN next_appointment_time time DEFAULT NULL;
  END IF;
END $$;

-- Create CRM activity history table
CREATE TABLE IF NOT EXISTS crm_activity_history_tbl (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id uuid NOT NULL REFERENCES crm_activity_tbl(id) ON DELETE CASCADE,
  notes text NOT NULL,
  status text NOT NULL CHECK (status IN ('open', 'working_on', 'closed')),
  next_followup_date date DEFAULT NULL,
  next_appointment_time time DEFAULT NULL,
  created_by uuid NOT NULL REFERENCES user_master_tbl(id),
  created_at timestamptz DEFAULT now()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_crm_history_activity ON crm_activity_history_tbl(activity_id);
CREATE INDEX IF NOT EXISTS idx_crm_history_created_at ON crm_activity_history_tbl(created_at DESC);

-- Enable RLS
ALTER TABLE crm_activity_history_tbl ENABLE ROW LEVEL SECURITY;

-- Drop all existing policies on crm_activity_tbl
DROP POLICY IF EXISTS "Users can view own CRM activities" ON crm_activity_tbl;
DROP POLICY IF EXISTS "Users can create CRM activities" ON crm_activity_tbl;
DROP POLICY IF EXISTS "Users can update assigned CRM activities" ON crm_activity_tbl;
DROP POLICY IF EXISTS "Admins can delete CRM activities" ON crm_activity_tbl;

-- Create new, simpler policies for crm_activity_tbl
CREATE POLICY "Allow anon and authenticated to view CRM activities"
  ON crm_activity_tbl
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow anon and authenticated to insert CRM activities"
  ON crm_activity_tbl
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Allow anon and authenticated to update CRM activities"
  ON crm_activity_tbl
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow authenticated to delete CRM activities"
  ON crm_activity_tbl
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_master_tbl
      WHERE user_master_tbl.id = auth.uid()
      AND user_master_tbl.role = 'admin'
    )
  );

-- Policies for crm_activity_history_tbl
CREATE POLICY "Allow anon and authenticated to view CRM history"
  ON crm_activity_history_tbl
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow anon and authenticated to insert CRM history"
  ON crm_activity_history_tbl
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Create function to auto-insert history when activity is created
CREATE OR REPLACE FUNCTION create_crm_activity_history()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO crm_activity_history_tbl (
    activity_id,
    notes,
    status,
    next_followup_date,
    next_appointment_time,
    created_by
  ) VALUES (
    NEW.id,
    NEW.notes,
    NEW.status,
    NEW.next_followup_date,
    NEW.next_appointment_time,
    NEW.created_by
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger
DROP TRIGGER IF EXISTS create_crm_history_on_insert ON crm_activity_tbl;
CREATE TRIGGER create_crm_history_on_insert
  AFTER INSERT ON crm_activity_tbl
  FOR EACH ROW
  EXECUTE FUNCTION create_crm_activity_history();
