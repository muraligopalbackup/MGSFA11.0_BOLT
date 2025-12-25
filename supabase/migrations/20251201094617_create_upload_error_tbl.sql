/*
  # Create Upload Error Tracking Table

  1. New Table
    - `upload_error_tbl`
      - Tracks all upload errors across different screens
      - Stores reference number, screen name, error details
      - Allows querying and reporting on upload issues
      
  2. Columns
    - id (uuid) - Primary key
    - reference_no (text) - Upload batch reference number
    - screen_name (text) - Name of the screen (e.g., 'Invoice Upload', 'Price Upload')
    - row_number (integer) - Row number in the upload file
    - error_message (text) - Detailed error message
    - row_data (jsonb) - Original row data that caused error
    - created_by (uuid) - User who performed the upload
    - created_at (timestamptz) - When the error occurred
    
  3. Security
    - Enable RLS
    - Allow authenticated users to view and insert errors
*/

-- Create upload error tracking table
CREATE TABLE IF NOT EXISTS upload_error_tbl (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_no text NOT NULL,
  screen_name text NOT NULL,
  row_number integer NOT NULL,
  error_message text NOT NULL,
  row_data jsonb DEFAULT NULL,
  created_by uuid REFERENCES user_master_tbl(id),
  created_at timestamptz DEFAULT now()
);

-- Create indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_upload_error_reference ON upload_error_tbl(reference_no);
CREATE INDEX IF NOT EXISTS idx_upload_error_screen ON upload_error_tbl(screen_name);
CREATE INDEX IF NOT EXISTS idx_upload_error_created_at ON upload_error_tbl(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_upload_error_created_by ON upload_error_tbl(created_by);

-- Enable RLS
ALTER TABLE upload_error_tbl ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to view errors
CREATE POLICY "Authenticated users can view upload errors"
  ON upload_error_tbl
  FOR SELECT
  TO authenticated
  USING (true);

-- Allow anon and authenticated users to insert errors
CREATE POLICY "Allow users to insert upload errors"
  ON upload_error_tbl
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Allow admins to delete old errors
CREATE POLICY "Admins can delete upload errors"
  ON upload_error_tbl
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_master_tbl
      WHERE user_master_tbl.id = auth.uid()
      AND user_master_tbl.role = 'admin'
    )
  );

-- Create function to clean up old errors (older than 90 days)
CREATE OR REPLACE FUNCTION cleanup_old_upload_errors()
RETURNS void AS $$
BEGIN
  DELETE FROM upload_error_tbl
  WHERE created_at < now() - interval '90 days';
END;
$$ LANGUAGE plpgsql;
