/*
  # Add User Tracking Fields

  1. Changes to user_master_tbl
    - Add last_login_at (timestamptz) - Timestamp of last login
    - Add last_activity_at (timestamptz) - Timestamp of last activity
    - Add current_latitude (numeric) - Current GPS latitude
    - Add current_longitude (numeric) - Current GPS longitude
    - Add location_updated_at (timestamptz) - When location was last updated
    
  2. Notes
    - These fields enable real-time tracking of field staff
    - Location data can be displayed on a map
    - Activity tracking helps monitor engagement
*/

-- Add last_login_at column
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'user_master_tbl' AND column_name = 'last_login_at'
  ) THEN
    ALTER TABLE user_master_tbl ADD COLUMN last_login_at timestamptz;
  END IF;
END $$;

-- Add last_activity_at column
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'user_master_tbl' AND column_name = 'last_activity_at'
  ) THEN
    ALTER TABLE user_master_tbl ADD COLUMN last_activity_at timestamptz;
  END IF;
END $$;

-- Add current_latitude column
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'user_master_tbl' AND column_name = 'current_latitude'
  ) THEN
    ALTER TABLE user_master_tbl ADD COLUMN current_latitude numeric(10,7);
  END IF;
END $$;

-- Add current_longitude column
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'user_master_tbl' AND column_name = 'current_longitude'
  ) THEN
    ALTER TABLE user_master_tbl ADD COLUMN current_longitude numeric(10,7);
  END IF;
END $$;

-- Add location_updated_at column
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'user_master_tbl' AND column_name = 'location_updated_at'
  ) THEN
    ALTER TABLE user_master_tbl ADD COLUMN location_updated_at timestamptz;
  END IF;
END $$;

-- Create index for tracking queries
CREATE INDEX IF NOT EXISTS idx_user_tracking_role_active 
  ON user_master_tbl(role, is_active) 
  WHERE role = 'field_staff';

CREATE INDEX IF NOT EXISTS idx_user_last_activity 
  ON user_master_tbl(last_activity_at DESC) 
  WHERE role = 'field_staff';
