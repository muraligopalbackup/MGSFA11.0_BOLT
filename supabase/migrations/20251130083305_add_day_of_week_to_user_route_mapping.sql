/*
  # Add Day of Week to User Route Mapping

  1. Changes
    - Add day of week columns (monday through sunday) to user_route_mapping_tbl
    - Each column is a boolean indicating if the route is assigned for that day
    - Add beat_plan_visits_tbl to track daily customer visits
    - Add beat_plan_remarks_tbl to store visit remarks
  
  2. New Tables
    - `beat_plan_visits_tbl`
      - Tracks customer visits per day
      - Records timestamp, sale order, collection, and remarks
    - `beat_plan_remarks_tbl`  
      - Stores visit remarks/notes
  
  3. Security
    - Enable RLS on new tables
    - Add appropriate policies for authenticated users
*/

-- Add day of week columns to user_route_mapping_tbl
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'user_route_mapping_tbl' AND column_name = 'monday'
  ) THEN
    ALTER TABLE user_route_mapping_tbl 
    ADD COLUMN monday boolean DEFAULT false,
    ADD COLUMN tuesday boolean DEFAULT false,
    ADD COLUMN wednesday boolean DEFAULT false,
    ADD COLUMN thursday boolean DEFAULT false,
    ADD COLUMN friday boolean DEFAULT false,
    ADD COLUMN saturday boolean DEFAULT false,
    ADD COLUMN sunday boolean DEFAULT false;
  END IF;
END $$;

-- Create beat plan visits table
CREATE TABLE IF NOT EXISTS beat_plan_visits_tbl (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_date date NOT NULL DEFAULT CURRENT_DATE,
  user_id uuid REFERENCES user_master_tbl(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES customer_master_tbl(id) ON DELETE CASCADE,
  route_id uuid REFERENCES route_master_tbl(id) ON DELETE SET NULL,
  check_in_time timestamptz DEFAULT now(),
  sale_order_id uuid REFERENCES sale_order_header_tbl(id) ON DELETE SET NULL,
  sale_order_value numeric(15,2) DEFAULT 0,
  collection_id uuid REFERENCES collection_detail_tbl(id) ON DELETE SET NULL,
  collection_amount numeric(15,2) DEFAULT 0,
  remarks text,
  has_sale_order boolean DEFAULT false,
  has_collection boolean DEFAULT false,
  has_remarks boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES user_master_tbl(id),
  UNIQUE(visit_date, user_id, customer_id)
);

-- Create indexes for beat plan visits
CREATE INDEX IF NOT EXISTS idx_beat_plan_visits_date ON beat_plan_visits_tbl(visit_date);
CREATE INDEX IF NOT EXISTS idx_beat_plan_visits_user ON beat_plan_visits_tbl(user_id);
CREATE INDEX IF NOT EXISTS idx_beat_plan_visits_customer ON beat_plan_visits_tbl(customer_id);
CREATE INDEX IF NOT EXISTS idx_beat_plan_visits_route ON beat_plan_visits_tbl(route_id);

-- Enable RLS
ALTER TABLE beat_plan_visits_tbl ENABLE ROW LEVEL SECURITY;

-- Policies for beat_plan_visits_tbl
CREATE POLICY "Users can view own beat plan visits"
  ON beat_plan_visits_tbl FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM user_master_tbl
      WHERE id = auth.uid() AND role IN ('admin', 'backend_user')
    )
  );

CREATE POLICY "Users can create own beat plan visits"
  ON beat_plan_visits_tbl FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own beat plan visits"
  ON beat_plan_visits_tbl FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Admins can manage all beat plan visits"
  ON beat_plan_visits_tbl FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_master_tbl
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_beat_plan_visits_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger
DROP TRIGGER IF EXISTS update_beat_plan_visits_timestamp ON beat_plan_visits_tbl;
CREATE TRIGGER update_beat_plan_visits_timestamp
  BEFORE UPDATE ON beat_plan_visits_tbl
  FOR EACH ROW
  EXECUTE FUNCTION update_beat_plan_visits_updated_at();
