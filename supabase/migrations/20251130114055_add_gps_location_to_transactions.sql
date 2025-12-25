/*
  # Add GPS Location Fields to Transaction Tables
  
  1. Changes
    - Add latitude and longitude to customer_master_tbl for customer location
    - Add transaction_latitude and transaction_longitude to beat_plan_visits_tbl
    - Add transaction_latitude and transaction_longitude to sale_order_header_tbl
    - Add transaction_latitude and transaction_longitude to collection_detail_tbl
    - Add is_system_generated flag to beat_plan_visits_tbl for system-generated remarks
    
  2. Notes
    - Customer lat/long represents the registered shop location
    - Transaction lat/long captures where the transaction was recorded (GPS location)
    - Distance calculation will compare these two points
    - is_system_generated flag marks auto-generated remarks like "Visited the shop"
*/

-- Add GPS location to customer_master_tbl (shop location)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'customer_master_tbl' AND column_name = 'latitude'
  ) THEN
    ALTER TABLE customer_master_tbl ADD COLUMN latitude NUMERIC(10, 8) DEFAULT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'customer_master_tbl' AND column_name = 'longitude'
  ) THEN
    ALTER TABLE customer_master_tbl ADD COLUMN longitude NUMERIC(11, 8) DEFAULT NULL;
  END IF;
END $$;

-- Add transaction GPS location to beat_plan_visits_tbl
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'beat_plan_visits_tbl' AND column_name = 'transaction_latitude'
  ) THEN
    ALTER TABLE beat_plan_visits_tbl ADD COLUMN transaction_latitude NUMERIC(10, 8) DEFAULT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'beat_plan_visits_tbl' AND column_name = 'transaction_longitude'
  ) THEN
    ALTER TABLE beat_plan_visits_tbl ADD COLUMN transaction_longitude NUMERIC(11, 8) DEFAULT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'beat_plan_visits_tbl' AND column_name = 'is_system_generated'
  ) THEN
    ALTER TABLE beat_plan_visits_tbl ADD COLUMN is_system_generated BOOLEAN DEFAULT false;
  END IF;
END $$;

-- Add transaction GPS location to sale_order_header_tbl
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'sale_order_header_tbl' AND column_name = 'transaction_latitude'
  ) THEN
    ALTER TABLE sale_order_header_tbl ADD COLUMN transaction_latitude NUMERIC(10, 8) DEFAULT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'sale_order_header_tbl' AND column_name = 'transaction_longitude'
  ) THEN
    ALTER TABLE sale_order_header_tbl ADD COLUMN transaction_longitude NUMERIC(11, 8) DEFAULT NULL;
  END IF;
END $$;

-- Add transaction GPS location to collection_detail_tbl
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'collection_detail_tbl' AND column_name = 'transaction_latitude'
  ) THEN
    ALTER TABLE collection_detail_tbl ADD COLUMN transaction_latitude NUMERIC(10, 8) DEFAULT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'collection_detail_tbl' AND column_name = 'transaction_longitude'
  ) THEN
    ALTER TABLE collection_detail_tbl ADD COLUMN transaction_longitude NUMERIC(11, 8) DEFAULT NULL;
  END IF;
END $$;

-- Create helper function to calculate distance between two GPS coordinates (in meters)
CREATE OR REPLACE FUNCTION calculate_gps_distance(
  lat1 NUMERIC, lon1 NUMERIC,
  lat2 NUMERIC, lon2 NUMERIC
)
RETURNS NUMERIC AS $$
DECLARE
  earth_radius NUMERIC := 6371000; -- Earth radius in meters
  dlat NUMERIC;
  dlon NUMERIC;
  a NUMERIC;
  c NUMERIC;
BEGIN
  -- Return NULL if any coordinate is missing
  IF lat1 IS NULL OR lon1 IS NULL OR lat2 IS NULL OR lon2 IS NULL THEN
    RETURN NULL;
  END IF;

  -- Haversine formula
  dlat := RADIANS(lat2 - lat1);
  dlon := RADIANS(lon2 - lon1);
  
  a := SIN(dlat/2) * SIN(dlat/2) + 
       COS(RADIANS(lat1)) * COS(RADIANS(lat2)) * 
       SIN(dlon/2) * SIN(dlon/2);
  
  c := 2 * ATAN2(SQRT(a), SQRT(1-a));
  
  RETURN earth_radius * c;
END;
$$ LANGUAGE plpgsql IMMUTABLE;
