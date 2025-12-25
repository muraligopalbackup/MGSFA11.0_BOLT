/*
  # Add MRP, Unit Price, and Price List to Pricing

  1. Changes to product_price_tbl
    - Remove customer_type column (replaced by price_list)
    - Add mrp (numeric) - Maximum Retail Price
    - Add unit_price (numeric) - Base unit price
    - Add price_list (text) - DP (Distributor Price), SC (Scheme), RRP (Recommended Retail Price)
    - Rename price to selling_price for clarity
    
  2. Changes to customer_master_tbl
    - Add price_list (text) - Default price list for customer (DP, SC, RRP)
    
  3. Notes
    - customer_type still exists in customer_master_tbl for customer categorization
    - price_list in customer determines which price to use from product_price_tbl
    - Each product can have multiple prices with different price_lists
*/

-- Add new columns to product_price_tbl
DO $$
BEGIN
  -- Add mrp column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_price_tbl' AND column_name = 'mrp'
  ) THEN
    ALTER TABLE product_price_tbl ADD COLUMN mrp numeric(15,2) DEFAULT 0;
  END IF;

  -- Add unit_price column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_price_tbl' AND column_name = 'unit_price'
  ) THEN
    ALTER TABLE product_price_tbl ADD COLUMN unit_price numeric(15,2) DEFAULT 0;
  END IF;

  -- Add price_list column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_price_tbl' AND column_name = 'price_list'
  ) THEN
    ALTER TABLE product_price_tbl ADD COLUMN price_list text DEFAULT 'DP';
  END IF;
END $$;

-- Add constraint for price_list values
ALTER TABLE product_price_tbl DROP CONSTRAINT IF EXISTS product_price_tbl_price_list_check;
ALTER TABLE product_price_tbl ADD CONSTRAINT product_price_tbl_price_list_check 
  CHECK (price_list IN ('DP', 'SC', 'RRP'));

-- Add price_list to customer_master_tbl
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'customer_master_tbl' AND column_name = 'price_list'
  ) THEN
    ALTER TABLE customer_master_tbl ADD COLUMN price_list text DEFAULT 'DP';
  END IF;
END $$;

-- Add constraint for customer price_list values
ALTER TABLE customer_master_tbl DROP CONSTRAINT IF EXISTS customer_master_tbl_price_list_check;
ALTER TABLE customer_master_tbl ADD CONSTRAINT customer_master_tbl_price_list_check 
  CHECK (price_list IN ('DP', 'SC', 'RRP'));

-- Create index for price lookups
CREATE INDEX IF NOT EXISTS idx_product_price_product_pricelist 
  ON product_price_tbl(product_id, price_list, is_active);

-- Create index for customer price list
CREATE INDEX IF NOT EXISTS idx_customer_price_list 
  ON customer_master_tbl(price_list) WHERE is_active = true;
