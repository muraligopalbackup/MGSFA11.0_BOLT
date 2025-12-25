/*
  # Add ST Price List and Update Price List Labels

  1. Changes to product_price_tbl
    - Update price_list constraint to include 'ST' (PriceList4)
    - Existing values: DP (PriceList1), SC (PriceList2), RRP (PriceList3)
    - New value: ST (PriceList4)
    
  2. Changes to customer_master_tbl
    - Update price_list constraint to include 'ST'
    
  3. Notes
    - Price lists now represent: DP, SC, RRP, ST
    - Selling Price = Unit Price - (Unit Price × Discount %)
*/

-- Update constraint for product_price_tbl to include ST
ALTER TABLE product_price_tbl DROP CONSTRAINT IF EXISTS product_price_tbl_price_list_check;
ALTER TABLE product_price_tbl ADD CONSTRAINT product_price_tbl_price_list_check 
  CHECK (price_list IN ('DP', 'SC', 'RRP', 'ST'));

-- Update constraint for customer_master_tbl to include ST
ALTER TABLE customer_master_tbl DROP CONSTRAINT IF EXISTS customer_master_tbl_price_list_check;
ALTER TABLE customer_master_tbl ADD CONSTRAINT customer_master_tbl_price_list_check 
  CHECK (price_list IN ('DP', 'SC', 'RRP', 'ST'));
