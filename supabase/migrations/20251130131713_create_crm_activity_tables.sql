/*
  # Create CRM Activity Management Tables
  
  1. New Tables
    - `crm_activity_tbl`
      - `id` (uuid, primary key)
      - `activity_no` (text, unique identifier)
      - `customer_id` (uuid, foreign key to customer_master_tbl)
      - `route_id` (uuid, foreign key to route_master_tbl)
      - `assigned_to` (uuid, foreign key to user_master_tbl)
      - `day_of_week` (text, which day this activity is for)
      - `activity_type` (text, type of activity)
      - `notes` (text, activity notes)
      - `next_followup_date` (date, next appointment date)
      - `status` (text, open/in_progress/closed)
      - `priority` (text, low/medium/high)
      - `created_by` (uuid, who created this)
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)
      - `closed_at` (timestamptz, when closed)
      - `closed_by` (uuid, who closed it)
      
  2. Security
    - Enable RLS on all tables
    - Add policies for authenticated users
*/

-- Create CRM Activity table
CREATE TABLE IF NOT EXISTS crm_activity_tbl (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_no text UNIQUE NOT NULL,
  customer_id uuid NOT NULL REFERENCES customer_master_tbl(id),
  route_id uuid REFERENCES route_master_tbl(id),
  assigned_to uuid NOT NULL REFERENCES user_master_tbl(id),
  day_of_week text DEFAULT NULL,
  activity_type text NOT NULL CHECK (activity_type IN ('collect_orders', 'followup_collection', 'sales_return', 'price_difference', 'general_inquiry', 'complaint', 'other')),
  notes text DEFAULT NULL,
  next_followup_date date DEFAULT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  created_by uuid NOT NULL REFERENCES user_master_tbl(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  closed_at timestamptz DEFAULT NULL,
  closed_by uuid REFERENCES user_master_tbl(id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_crm_activity_customer ON crm_activity_tbl(customer_id);
CREATE INDEX IF NOT EXISTS idx_crm_activity_assigned ON crm_activity_tbl(assigned_to);
CREATE INDEX IF NOT EXISTS idx_crm_activity_status ON crm_activity_tbl(status);
CREATE INDEX IF NOT EXISTS idx_crm_activity_created_at ON crm_activity_tbl(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_activity_route ON crm_activity_tbl(route_id);

-- Enable RLS
ALTER TABLE crm_activity_tbl ENABLE ROW LEVEL SECURITY;

-- Policy: Users can view activities they created or are assigned to
CREATE POLICY "Users can view own CRM activities"
  ON crm_activity_tbl
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = created_by OR 
    auth.uid() = assigned_to OR
    EXISTS (
      SELECT 1 FROM user_master_tbl
      WHERE user_master_tbl.id = auth.uid()
      AND user_master_tbl.role IN ('admin', 'manager')
    )
  );

-- Policy: Users can create CRM activities
CREATE POLICY "Users can create CRM activities"
  ON crm_activity_tbl
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = created_by);

-- Policy: Users can update activities they created or are assigned to
CREATE POLICY "Users can update assigned CRM activities"
  ON crm_activity_tbl
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = created_by OR 
    auth.uid() = assigned_to OR
    EXISTS (
      SELECT 1 FROM user_master_tbl
      WHERE user_master_tbl.id = auth.uid()
      AND user_master_tbl.role IN ('admin', 'manager')
    )
  )
  WITH CHECK (
    auth.uid() = created_by OR 
    auth.uid() = assigned_to OR
    EXISTS (
      SELECT 1 FROM user_master_tbl
      WHERE user_master_tbl.id = auth.uid()
      AND user_master_tbl.role IN ('admin', 'manager')
    )
  );

-- Policy: Only admins can delete activities
CREATE POLICY "Admins can delete CRM activities"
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

-- Create trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_crm_activity_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_crm_activity_timestamp
  BEFORE UPDATE ON crm_activity_tbl
  FOR EACH ROW
  EXECUTE FUNCTION update_crm_activity_updated_at();
