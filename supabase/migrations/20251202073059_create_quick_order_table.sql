/*
  # Create Quick Order Table with Image Support

  1. New Tables
    - `quick_order_tbl`
      - `id` (uuid, primary key)
      - `order_no` (text, unique) - Quick order reference number
      - `order_date` (date) - Order date
      - `customer_id` (uuid) - Reference to customer_master_tbl
      - `branch_id` (uuid) - Reference to branch_master_tbl
      - `route_id` (uuid) - Reference to route_master_tbl
      - `field_staff_id` (uuid) - User who created the order
      - `order_type` (text) - Type of order
      - `payment_terms` (text) - Payment terms
      - `mode_of_transport` (text) - Transport method
      - `order_image_url` (text) - URL/path to uploaded order image
      - `notes` (text) - Additional notes
      - `order_status` (text) - Status of order (pending, processed, confirmed)
      - `gps_latitude` (numeric) - GPS latitude at order creation
      - `gps_longitude` (numeric) - GPS longitude at order creation
      - `is_active` (boolean) - Soft delete flag
      - `created_by` (uuid) - User who created
      - `created_at` (timestamptz) - Creation timestamp
      - `updated_at` (timestamptz) - Last update timestamp
      
  2. Security
    - Enable RLS on `quick_order_tbl` table
    - Add policies for authenticated users to manage orders
    
  3. Notes
    - Quick orders store header info and image only
    - Can be processed later to create full orders
    - Image contains items list that needs to be transcribed
*/

-- Create quick_order_tbl
CREATE TABLE IF NOT EXISTS quick_order_tbl (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no text UNIQUE NOT NULL,
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  customer_id uuid REFERENCES customer_master_tbl(id),
  branch_id uuid REFERENCES branch_master_tbl(id),
  route_id uuid REFERENCES route_master_tbl(id),
  field_staff_id uuid REFERENCES user_master_tbl(id),
  order_type text DEFAULT 'regular',
  payment_terms text DEFAULT 'credit',
  mode_of_transport text DEFAULT 'company_vehicle',
  order_image_url text,
  notes text,
  order_status text DEFAULT 'pending',
  gps_latitude numeric(10,7),
  gps_longitude numeric(10,7),
  is_active boolean DEFAULT true,
  created_by uuid REFERENCES user_master_tbl(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Add check constraint for order_status
ALTER TABLE quick_order_tbl DROP CONSTRAINT IF EXISTS quick_order_tbl_order_status_check;
ALTER TABLE quick_order_tbl ADD CONSTRAINT quick_order_tbl_order_status_check 
  CHECK (order_status IN ('pending', 'processing', 'processed', 'confirmed', 'cancelled'));

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_quick_order_customer 
  ON quick_order_tbl(customer_id, is_active);

CREATE INDEX IF NOT EXISTS idx_quick_order_staff 
  ON quick_order_tbl(field_staff_id, order_date DESC);

CREATE INDEX IF NOT EXISTS idx_quick_order_status 
  ON quick_order_tbl(order_status, is_active);

CREATE INDEX IF NOT EXISTS idx_quick_order_date 
  ON quick_order_tbl(order_date DESC);

-- Enable RLS
ALTER TABLE quick_order_tbl ENABLE ROW LEVEL SECURITY;

-- Policy: Allow authenticated users to view orders
CREATE POLICY "Users can view quick orders"
  ON quick_order_tbl FOR SELECT
  TO authenticated
  USING (true);

-- Policy: Allow authenticated users to create orders
CREATE POLICY "Users can create quick orders"
  ON quick_order_tbl FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Policy: Allow users to update their own orders
CREATE POLICY "Users can update own quick orders"
  ON quick_order_tbl FOR UPDATE
  TO authenticated
  USING (field_staff_id = auth.uid() OR created_by = auth.uid())
  WITH CHECK (field_staff_id = auth.uid() OR created_by = auth.uid());

-- Policy: Allow users to delete their own orders
CREATE POLICY "Users can delete own quick orders"
  ON quick_order_tbl FOR DELETE
  TO authenticated
  USING (field_staff_id = auth.uid() OR created_by = auth.uid());
