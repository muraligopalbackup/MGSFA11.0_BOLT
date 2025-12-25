import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Calendar, Download, Filter, ChevronDown, ChevronRight, Users, TrendingUp, Package, Award, Search, BarChart3 } from 'lucide-react';

type ViewType = 'summary' | 'quarterly' | 'monthly';

interface MonthData {
  month: string;
  quantity: number;
  amount: number;
}

interface ProductData {
  product_id: string;
  product_name: string;
  total_quantity: number;
  total_amount: number;
  months: MonthData[];
  expanded: boolean;
}

interface BrandData {
  brand_id: string;
  brand_name: string;
  total_quantity: number;
  total_amount: number;
  products: ProductData[];
  expanded: boolean;
}

interface PartyData {
  customer_id: string;
  customer_name: string;
  total_quantity: number;
  total_amount: number;
  brands: BrandData[];
  expanded: boolean;
  period?: string;
}

interface Branch {
  id: string;
  branch_name: string;
}

export default function PartyWiseDrillDown() {
  const [partyData, setPartyData] = useState<PartyData[]>([]);
  const [loading, setLoading] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [viewType, setViewType] = useState<ViewType>('summary');

  useEffect(() => {
    fetchBranches();
  }, []);

  const handleLoadData = () => {
    console.log('Loading data with view type:', viewType);
    fetchPartyData();
  };

  const getFinancialQuarter = (date: Date): string => {
    const month = date.getMonth() + 1;
    if (month >= 4 && month <= 6) return 'Q1';
    if (month >= 7 && month <= 9) return 'Q2';
    if (month >= 10 && month <= 12) return 'Q3';
    return 'Q4';
  };

  const fetchBranches = async () => {
    try {
      const { data, error } = await supabase
        .from('branch_master_tbl')
        .select('id, branch_name')
        .eq('is_active', true)
        .order('branch_name');

      if (error) {
        console.error('Error fetching branches:', error);
        return;
      }

      if (data) setBranches(data);
    } catch (error) {
      console.error('Error in fetchBranches:', error);
    }
  };

  const fetchPartyData = async () => {
    console.log('🔄 [FETCH START] fetchPartyData called');
    console.log('📊 Current state:', {
      viewType,
      branchFilter,
      dateFrom,
      dateTo,
      currentDataLength: partyData.length
    });

    setLoading(true);
    try {
      console.log('🔍 Routing to view type:', viewType);

      if (viewType === 'quarterly') {
        console.log('➡️ Calling fetchQuarterlyData');
        await fetchQuarterlyData();
      } else if (viewType === 'monthly') {
        console.log('➡️ Calling fetchMonthlyData');
        await fetchMonthlyData();
      } else {
        console.log('➡️ Calling fetchSummaryData');
        await fetchSummaryData();
      }

      console.log('✅ [FETCH COMPLETE] Data fetch completed successfully');
    } catch (error) {
      console.error('❌ [FETCH ERROR] Error in fetchPartyData:', error);
      console.error('Stack trace:', error instanceof Error ? error.stack : 'No stack');
      console.error('Error name:', error instanceof Error ? error.name : 'Unknown');
      console.error('Error message:', error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
      console.log('�� [FETCH END] Loading set to false');
    }
  };

  const fetchSummaryData = async () => {
    try {
      console.log('=== SUMMARY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter, dateFrom, dateTo });

      // Step 1: Fetch invoices
      let invoiceQuery = supabase
        .from('sales_inv_hdr_tbl')
        .select('id, invoice_date, branch_id, customer_id');

      if (branchFilter !== 'all') {
        console.log('Applying branch filter:', branchFilter);
        invoiceQuery = invoiceQuery.eq('branch_id', branchFilter);
      }

      if (dateFrom) {
        console.log('Applying date from filter:', dateFrom);
        invoiceQuery = invoiceQuery.gte('invoice_date', dateFrom);
      }

      if (dateTo) {
        console.log('Applying date to filter:', dateTo);
        invoiceQuery = invoiceQuery.lte('invoice_date', dateTo);
      }

      const { data: invoices, error: invoicesError } = await invoiceQuery;

      if (invoicesError) {
        console.error('❌ Error fetching invoices:', invoicesError);
        console.error('Error details:', JSON.stringify(invoicesError, null, 2));
        return;
      }

      console.log('✓ Fetched invoices:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ [NO DATA] No invoices found with current filters');
        console.warn('Filter state:', { branchFilter, dateFrom, dateTo });
        console.log('💾 [STATE UPDATE] Setting partyData to empty array');
        setPartyData([]);
        return;
      }

      // Step 2: Fetch invoice details for these invoices
      const invoiceIds = invoices.map(inv => inv.id);
      console.log('Fetching invoice details for', invoiceIds.length, 'invoices');

      const { data: invoiceDetails, error: detailsError } = await supabase
        .from('sales_inv_dtl_tbl')
        .select('invoice_id, quantity, line_total, brand_id, product_id')
        .in('invoice_id', invoiceIds);

      if (detailsError) {
        console.error('❌ Error fetching invoice details:', detailsError);
        console.error('Error details:', JSON.stringify(detailsError, null, 2));
        return;
      }

      console.log('✓ Fetched invoice details:', invoiceDetails?.length);

      if (!invoiceDetails || invoiceDetails.length === 0) {
        console.warn('⚠️ [NO DATA] No invoice details found');
        console.warn('Had', invoiceIds.length, 'invoice IDs but got 0 details');
        console.log('💾 [STATE UPDATE] Setting partyData to empty array');
        setPartyData([]);
        return;
      }

      // Step 3: Create invoice map for fast lookup
      const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));

      // Step 4: Get unique customer, brand, and product IDs
      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      const brandIds = [...new Set(invoiceDetails.map(dtl => dtl.brand_id).filter(Boolean))];
      const productIds = [...new Set(invoiceDetails.map(dtl => dtl.product_id).filter(Boolean))];

      console.log('Unique customers:', customerIds.length);
      console.log('Unique brands:', brandIds.length);
      console.log('Unique products:', productIds.length);

      // Step 5: Fetch customer names
      const { data: customers, error: customersError } = await supabase
        .from('customer_master_tbl')
        .select('id, customer_name')
        .in('id', customerIds);

      if (customersError) {
        console.error('❌ Error fetching customers:', customersError);
        return;
      }

      console.log('✓ Fetched customers:', customers?.length);

      // Step 6: Fetch brand names
      const { data: brands, error: brandsError } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds);

      if (brandsError) {
        console.error('❌ Error fetching brands:', brandsError);
        return;
      }

      console.log('✓ Fetched brands:', brands?.length);

      // Step 7: Fetch product names
      const { data: products, error: productsError } = await supabase
        .from('product_master_tbl')
        .select('id, product_name')
        .in('id', productIds);

      if (productsError) {
        console.error('❌ Error fetching products:', productsError);
        return;
      }

      console.log('✓ Fetched products:', products?.length);

      // Step 8: Create lookup maps
      const customerMap = new Map(customers?.map(c => [c.id, c.customer_name]) || []);
      const brandMap = new Map(brands?.map(b => [b.id, b.brand_name]) || []);
      const productMap = new Map(products?.map(p => [p.id, p.product_name]) || []);

      // Step 9: Process data
      console.log('Processing data for aggregation...');
      const partyMap = new Map<string, any>();

      invoiceDetails.forEach((detail: any) => {
        const invoice = invoiceMap.get(detail.invoice_id);
        if (!invoice) return;

        const customerId = invoice.customer_id;
        const customerName = customerMap.get(customerId) || '-';
        const brandId = detail.brand_id;
        const brandName = brandMap.get(brandId) || '-';
        const productId = detail.product_id;
        const productName = productMap.get(productId) || '-';
        const invoiceDate = invoice.invoice_date;
        const month = invoiceDate ? invoiceDate.substring(0, 7) : '';

        if (!customerId || !brandId || !productId) return;

        if (!partyMap.has(customerId)) {
          partyMap.set(customerId, {
            customer_id: customerId,
            customer_name: customerName,
            total_quantity: 0,
            total_amount: 0,
            brands: new Map(),
            expanded: false,
          });
        }

        const party = partyMap.get(customerId);
        party.total_quantity += detail.quantity || 0;
        party.total_amount += detail.line_total || 0;

        if (!party.brands.has(brandId)) {
          party.brands.set(brandId, {
            brand_id: brandId,
            brand_name: brandName,
            total_quantity: 0,
            total_amount: 0,
            products: new Map(),
            expanded: false,
          });
        }

        const brand = party.brands.get(brandId);
        brand.total_quantity += detail.quantity || 0;
        brand.total_amount += detail.line_total || 0;

        if (!brand.products.has(productId)) {
          brand.products.set(productId, {
            product_id: productId,
            product_name: productName,
            total_quantity: 0,
            total_amount: 0,
            months: new Map(),
            expanded: false,
          });
        }

        const product = brand.products.get(productId);
        product.total_quantity += detail.quantity || 0;
        product.total_amount += detail.line_total || 0;

        if (!product.months.has(month)) {
          product.months.set(month, {
            month: month,
            quantity: 0,
            amount: 0,
          });
        }

        const monthData = product.months.get(month);
        monthData.quantity += detail.quantity || 0;
        monthData.amount += detail.line_total || 0;
      });

      const parties = Array.from(partyMap.values()).map(p => ({
        ...p,
        brands: Array.from(p.brands.values()).map((b: any) => ({
          ...b,
          products: Array.from(b.products.values()).map((pr: any) => ({
            ...pr,
            months: Array.from(pr.months.values()).sort((a: any, b: any) => a.month.localeCompare(b.month)),
          })).sort((a: any, b: any) => b.total_amount - a.total_amount),
        })).sort((a: any, b: any) => b.total_amount - a.total_amount),
      })).sort((a: any, b: any) => b.total_amount - a.total_amount);

      console.log('✅ Summary data ready:', parties.length, 'parties');
      console.log('📦 Sample data (first party):', parties[0]);
      console.log('📦 Total amount check:', parties.reduce((sum, p) => sum + p.total_amount, 0));

      console.log('💾 [STATE UPDATE] Setting partyData with', parties.length, 'parties');
      setPartyData(parties);
      console.log('✓ [STATE UPDATE] partyData state updated');
    } catch (error) {
      console.error('❌ [FATAL ERROR] in fetchSummaryData:', error);
      console.error('Error type:', typeof error);
      console.error('Error constructor:', error?.constructor?.name);
      console.error('Error message:', error instanceof Error ? error.message : String(error));
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      console.error('Current filters when error occurred:', { branchFilter, dateFrom, dateTo });

      console.log('💾 [STATE UPDATE] Setting partyData to empty array due to error');
      setPartyData([]);
    }
  };

  const fetchQuarterlyData = async () => {
    try {
      console.log('=== QUARTERLY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter });
      console.log('Note: Quarterly view ignores date range filters');

      // Step 1: Fetch all invoices
      let invoiceQuery = supabase
        .from('sales_inv_hdr_tbl')
        .select('id, invoice_date, branch_id, customer_id');

      if (branchFilter !== 'all') {
        console.log('Applying branch filter:', branchFilter);
        invoiceQuery = invoiceQuery.eq('branch_id', branchFilter);
      }

      const { data: invoices, error: invoicesError } = await invoiceQuery;

      if (invoicesError) {
        console.error('❌ Error fetching invoices:', invoicesError);
        console.error('Error details:', JSON.stringify(invoicesError, null, 2));
        return;
      }

      console.log('✓ Fetched invoices for quarterly:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ [NO DATA] No invoices found for quarterly view');
        console.warn('Filter state:', { branchFilter });
        console.log('💾 [STATE UPDATE] Setting partyData to empty array');
        setPartyData([]);
        return;
      }

      // Step 2: Fetch invoice details
      const invoiceIds = invoices.map(inv => inv.id);
      console.log('Fetching invoice details for', invoiceIds.length, 'invoices');

      const { data: invoiceDetails, error: detailsError } = await supabase
        .from('sales_inv_dtl_tbl')
        .select('invoice_id, quantity, line_total, brand_id, product_id')
        .in('invoice_id', invoiceIds);

      if (detailsError) {
        console.error('❌ Error fetching invoice details:', detailsError);
        return;
      }

      console.log('✓ Fetched invoice details:', invoiceDetails?.length);

      if (!invoiceDetails || invoiceDetails.length === 0) {
        console.warn('⚠️ No invoice details found');
        setPartyData([]);
        return;
      }

      // Step 3: Create invoice map
      const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));

      // Step 4: Get unique IDs
      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      const brandIds = [...new Set(invoiceDetails.map(dtl => dtl.brand_id).filter(Boolean))];
      const productIds = [...new Set(invoiceDetails.map(dtl => dtl.product_id).filter(Boolean))];

      console.log('Unique customers:', customerIds.length);
      console.log('Unique brands:', brandIds.length);
      console.log('Unique products:', productIds.length);

      // Step 5: Fetch master data
      const { data: customers } = await supabase
        .from('customer_master_tbl')
        .select('id, customer_name')
        .in('id', customerIds);

      const { data: brands } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds);

      const { data: products } = await supabase
        .from('product_master_tbl')
        .select('id, product_name')
        .in('id', productIds);

      console.log('✓ Fetched master data: customers:', customers?.length, 'brands:', brands?.length, 'products:', products?.length);

      // Step 6: Create lookup maps
      const customerMap = new Map(customers?.map(c => [c.id, c.customer_name]) || []);
      const brandMap = new Map(brands?.map(b => [b.id, b.brand_name]) || []);
      const productMap = new Map(products?.map(p => [p.id, p.product_name]) || []);

      // Step 7: Process by quarter
      console.log('Processing invoices by quarter...');
      const quarterMap = new Map<string, any>();
      let processedCount = 0;
      let skippedNoDate = 0;

      invoiceDetails.forEach((detail: any) => {
        const invoice = invoiceMap.get(detail.invoice_id);
        if (!invoice) return;

        if (!invoice.invoice_date) {
          skippedNoDate++;
          return;
        }

        const customerId = invoice.customer_id;
        const customerName = customerMap.get(customerId) || '-';
        const brandId = detail.brand_id;
        const brandName = brandMap.get(brandId) || '-';
        const productId = detail.product_id;
        const productName = productMap.get(productId) || '-';

        if (!customerId || !brandId || !productId) return;

        const invoiceDate = new Date(invoice.invoice_date);
        const quarter = getFinancialQuarter(invoiceDate);
        const year = invoiceDate.getMonth() >= 3 ? invoiceDate.getFullYear() : invoiceDate.getFullYear() - 1;
        const period = `FY ${year}-${(year + 1).toString().slice(-2)} ${quarter}`;
        const key = `${customerId}_${year}_${quarter}`;

        if (!quarterMap.has(key)) {
          quarterMap.set(key, {
            customer_id: customerId,
            customer_name: customerName,
            period: period,
            quarter: quarter,
            year: year,
            total_quantity: 0,
            total_amount: 0,
            brands: new Map(),
            expanded: false,
          });
        }

        const party = quarterMap.get(key);
        party.total_quantity += detail.quantity || 0;
        party.total_amount += detail.line_total || 0;

        const brandKey = `${brandId}_${year}_${quarter}`;
        if (!party.brands.has(brandKey)) {
          party.brands.set(brandKey, {
            brand_id: brandId,
            brand_name: brandName,
            total_quantity: 0,
            total_amount: 0,
            products: new Map(),
            expanded: false,
          });
        }

        const brand = party.brands.get(brandKey);
        brand.total_quantity += detail.quantity || 0;
        brand.total_amount += detail.line_total || 0;

        const productKey = `${productId}_${year}_${quarter}`;
        if (!brand.products.has(productKey)) {
          brand.products.set(productKey, {
            product_id: productId,
            product_name: productName,
            total_quantity: 0,
            total_amount: 0,
            months: new Map(),
            expanded: false,
          });
        }

        const product = brand.products.get(productKey);
        product.total_quantity += detail.quantity || 0;
        product.total_amount += detail.line_total || 0;

        const month = invoice.invoice_date.substring(0, 7);
        if (!product.months.has(month)) {
          product.months.set(month, {
            month: month,
            quantity: 0,
            amount: 0,
          });
        }

        const monthData = product.months.get(month);
        monthData.quantity += detail.quantity || 0;
        monthData.amount += detail.line_total || 0;
        processedCount++;
      });

      console.log('Processed invoice details:', processedCount);
      if (skippedNoDate > 0) console.warn('Skipped details without invoice_date:', skippedNoDate);
      console.log('Unique customer-quarter combinations:', quarterMap.size);

      const parties = Array.from(quarterMap.values())
        .map(p => ({
          ...p,
          brands: Array.from(p.brands.values()).map((b: any) => ({
            ...b,
            products: Array.from(b.products.values()).map((pr: any) => ({
              ...pr,
              months: Array.from(pr.months.values()).sort((a: any, b: any) => a.month.localeCompare(b.month)),
            })).sort((a: any, b: any) => b.total_amount - a.total_amount),
          })).sort((a: any, b: any) => b.total_amount - a.total_amount),
        }))
        .sort((a, b) => {
          if (a.customer_name !== b.customer_name) return a.customer_name.localeCompare(b.customer_name);
          if (a.year !== b.year) return a.year - b.year;
          const quarterOrder = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
          return quarterOrder[a.quarter as keyof typeof quarterOrder] - quarterOrder[b.quarter as keyof typeof quarterOrder];
        });

      console.log('✅ Quarterly data ready:', parties.length, 'records');
      console.log('📦 Sample quarterly data (first entry):', parties[0]);
      console.log('📦 Total amount check:', parties.reduce((sum, p) => sum + p.total_amount, 0));

      console.log('💾 [STATE UPDATE] Setting partyData with', parties.length, 'entries');
      setPartyData(parties);
      console.log('✓ [STATE UPDATE] partyData state updated');
    } catch (error) {
      console.error('❌ [FATAL ERROR] in fetchQuarterlyData:', error);
      console.error('Error type:', typeof error);
      console.error('Error constructor:', error?.constructor?.name);
      console.error('Error message:', error instanceof Error ? error.message : String(error));
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      console.error('Current filters when error occurred:', { branchFilter });

      console.log('💾 [STATE UPDATE] Setting partyData to empty array due to error');
      setPartyData([]);
    }
  };

  const fetchMonthlyData = async () => {
    try {
      console.log('=== MONTHLY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter, dateFrom, dateTo });

      // Step 1: Fetch invoices
      let invoiceQuery = supabase
        .from('sales_inv_hdr_tbl')
        .select('id, invoice_date, branch_id, customer_id');

      if (branchFilter !== 'all') {
        console.log('Applying branch filter:', branchFilter);
        invoiceQuery = invoiceQuery.eq('branch_id', branchFilter);
      }

      if (dateFrom) {
        console.log('Applying date from filter:', dateFrom);
        invoiceQuery = invoiceQuery.gte('invoice_date', dateFrom);
      }

      if (dateTo) {
        console.log('Applying date to filter:', dateTo);
        invoiceQuery = invoiceQuery.lte('invoice_date', dateTo);
      }

      const { data: invoices, error: invoicesError } = await invoiceQuery;

      if (invoicesError) {
        console.error('❌ Error fetching invoices:', invoicesError);
        console.error('Error details:', JSON.stringify(invoicesError, null, 2));
        return;
      }

      console.log('✓ Fetched invoices for monthly:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ [NO DATA] No invoices found for monthly view');
        console.warn('Filter state:', { branchFilter, dateFrom, dateTo });
        console.log('💾 [STATE UPDATE] Setting partyData to empty array');
        setPartyData([]);
        return;
      }

      // Step 2: Fetch invoice details
      const invoiceIds = invoices.map(inv => inv.id);
      console.log('Fetching invoice details for', invoiceIds.length, 'invoices');

      const { data: invoiceDetails, error: detailsError } = await supabase
        .from('sales_inv_dtl_tbl')
        .select('invoice_id, quantity, line_total, brand_id, product_id')
        .in('invoice_id', invoiceIds);

      if (detailsError) {
        console.error('❌ Error fetching invoice details:', detailsError);
        return;
      }

      console.log('✓ Fetched invoice details:', invoiceDetails?.length);

      if (!invoiceDetails || invoiceDetails.length === 0) {
        console.warn('⚠️ [NO DATA] No invoice details found for monthly view');
        console.warn('Had', invoiceIds.length, 'invoice IDs but got 0 details');
        console.log('💾 [STATE UPDATE] Setting partyData to empty array');
        setPartyData([]);
        return;
      }

      // Step 3: Create invoice map
      const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));

      // Step 4: Get unique IDs
      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      const brandIds = [...new Set(invoiceDetails.map(dtl => dtl.brand_id).filter(Boolean))];
      const productIds = [...new Set(invoiceDetails.map(dtl => dtl.product_id).filter(Boolean))];

      console.log('Unique customers:', customerIds.length);
      console.log('Unique brands:', brandIds.length);
      console.log('Unique products:', productIds.length);

      // Step 5: Fetch master data
      const { data: customers } = await supabase
        .from('customer_master_tbl')
        .select('id, customer_name')
        .in('id', customerIds);

      const { data: brands } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds);

      const { data: products } = await supabase
        .from('product_master_tbl')
        .select('id, product_name')
        .in('id', productIds);

      console.log('✓ Fetched master data: customers:', customers?.length, 'brands:', brands?.length, 'products:', products?.length);

      // Step 6: Create lookup maps
      const customerMap = new Map(customers?.map(c => [c.id, c.customer_name]) || []);
      const brandMap = new Map(brands?.map(b => [b.id, b.brand_name]) || []);
      const productMap = new Map(products?.map(p => [p.id, p.product_name]) || []);

      // Step 7: Process by month
      console.log('Processing invoices by month...');
      const monthMap = new Map<string, any>();
      let processedCount = 0;
      let skippedNoDate = 0;

      invoiceDetails.forEach((detail: any) => {
        const invoice = invoiceMap.get(detail.invoice_id);
        if (!invoice) return;

        if (!invoice.invoice_date) {
          skippedNoDate++;
          return;
        }

        const customerId = invoice.customer_id;
        const customerName = customerMap.get(customerId) || '-';
        const brandId = detail.brand_id;
        const brandName = brandMap.get(brandId) || '-';
        const productId = detail.product_id;
        const productName = productMap.get(productId) || '-';

        if (!customerId || !brandId || !productId) return;

        const invoiceDate = new Date(invoice.invoice_date);
        const yearMonth = `${invoiceDate.getFullYear()}-${String(invoiceDate.getMonth() + 1).padStart(2, '0')}`;
        const key = `${customerId}_${yearMonth}`;

        if (!monthMap.has(key)) {
          monthMap.set(key, {
            customer_id: customerId,
            customer_name: customerName,
            period: yearMonth,
            total_quantity: 0,
            total_amount: 0,
            brands: new Map(),
            expanded: false,
          });
        }

        const party = monthMap.get(key);
        party.total_quantity += detail.quantity || 0;
        party.total_amount += detail.line_total || 0;

        const brandKey = `${brandId}_${yearMonth}`;
        if (!party.brands.has(brandKey)) {
          party.brands.set(brandKey, {
            brand_id: brandId,
            brand_name: brandName,
            total_quantity: 0,
            total_amount: 0,
            products: new Map(),
            expanded: false,
          });
        }

        const brand = party.brands.get(brandKey);
        brand.total_quantity += detail.quantity || 0;
        brand.total_amount += detail.line_total || 0;

        const productKey = `${productId}_${yearMonth}`;
        if (!brand.products.has(productKey)) {
          brand.products.set(productKey, {
            product_id: productId,
            product_name: productName,
            total_quantity: 0,
            total_amount: 0,
            months: new Map(),
            expanded: false,
          });
        }

        const product = brand.products.get(productKey);
        product.total_quantity += detail.quantity || 0;
        product.total_amount += detail.line_total || 0;

        const month = invoice.invoice_date.substring(0, 7);
        if (!product.months.has(month)) {
          product.months.set(month, {
            month: month,
            quantity: 0,
            amount: 0,
          });
        }

        const monthData = product.months.get(month);
        monthData.quantity += detail.quantity || 0;
        monthData.amount += detail.line_total || 0;
        processedCount++;
      });

      console.log('Processed invoice details:', processedCount);
      if (skippedNoDate > 0) console.warn('Skipped details without invoice_date:', skippedNoDate);
      console.log('Unique customer-month combinations:', monthMap.size);

      const parties = Array.from(monthMap.values())
        .map(p => ({
          ...p,
          brands: Array.from(p.brands.values()).map((b: any) => ({
            ...b,
            products: Array.from(b.products.values()).map((pr: any) => ({
              ...pr,
              months: Array.from(pr.months.values()).sort((a: any, b: any) => a.month.localeCompare(b.month)),
            })).sort((a: any, b: any) => b.total_amount - a.total_amount),
          })).sort((a: any, b: any) => b.total_amount - a.total_amount),
        }))
        .sort((a, b) => {
          if (a.customer_name !== b.customer_name) return a.customer_name.localeCompare(b.customer_name);
          return a.period.localeCompare(b.period);
        });

      console.log('✅ Monthly data ready:', parties.length, 'records');
      console.log('📦 Sample monthly data (first entry):', parties[0]);
      console.log('📦 Total amount check:', parties.reduce((sum, p) => sum + p.total_amount, 0));

      console.log('💾 [STATE UPDATE] Setting partyData with', parties.length, 'entries');
      setPartyData(parties);
      console.log('✓ [STATE UPDATE] partyData state updated');
    } catch (error) {
      console.error('❌ [FATAL ERROR] in fetchMonthlyData:', error);
      console.error('Error type:', typeof error);
      console.error('Error constructor:', error?.constructor?.name);
      console.error('Error message:', error instanceof Error ? error.message : String(error));
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      console.error('Current filters when error occurred:', { branchFilter });

      console.log('💾 [STATE UPDATE] Setting partyData to empty array due to error');
      setPartyData([]);
    }
  };

  const getFilteredParties = () => {
    if (!customerSearch.trim()) return partyData;

    const searchLower = customerSearch.toLowerCase();
    return partyData.filter(party =>
      party.customer_name.toLowerCase().includes(searchLower)
    );
  };

  const displayedParties = getFilteredParties();

  const toggleParty = (customerId: string) => {
    console.log('🔄 Toggle party:', customerId);
    setPartyData(prev => {
      const updated = prev.map(party =>
        party.customer_id === customerId
          ? { ...party, expanded: !party.expanded }
          : party
      );
      console.log('✓ Party toggled, new state:', updated.find(p => p.customer_id === customerId)?.expanded);
      return updated;
    });
  };

  const toggleBrand = (customerId: string, brandId: string) => {
    setPartyData(prev =>
      prev.map(party =>
        party.customer_id === customerId
          ? {
              ...party,
              brands: party.brands.map(brand =>
                brand.brand_id === brandId
                  ? { ...brand, expanded: !brand.expanded }
                  : brand
              ),
            }
          : party
      )
    );
  };

  const toggleProduct = (customerId: string, brandId: string, productId: string) => {
    setPartyData(prev =>
      prev.map(party =>
        party.customer_id === customerId
          ? {
              ...party,
              brands: party.brands.map(brand =>
                brand.brand_id === brandId
                  ? {
                      ...brand,
                      products: brand.products.map(product =>
                        product.product_id === productId
                          ? { ...product, expanded: !product.expanded }
                          : product
                      ),
                    }
                  : brand
              ),
            }
          : party
      )
    );
  };

  const exportToCSV = () => {
    console.log('=== CSV EXPORT: Starting export ===');
    console.log('View type:', viewType);
    console.log('Exporting drill-down report data - Total parties:', displayedParties.length);

    const rows: string[][] = [];

    if (viewType === 'summary') {
      rows.push(['Party', 'Brand', 'Product', 'Month', 'Quantity', 'Amount']);
    } else {
      rows.push(['Party', 'Period', 'Brand', 'Product', 'Month', 'Quantity', 'Amount']);
    }

    displayedParties.forEach(party => {
      party.brands.forEach(brand => {
        brand.products.forEach(product => {
          product.months.forEach(month => {
            if (viewType === 'summary') {
              rows.push([
                party.customer_name,
                brand.brand_name,
                product.product_name,
                month.month,
                month.quantity.toString(),
                month.amount.toFixed(2),
              ]);
            } else {
              rows.push([
                party.customer_name,
                party.period || '',
                brand.brand_name,
                product.product_name,
                month.month,
                month.quantity.toString(),
                month.amount.toFixed(2),
              ]);
            }
          });
        });
      });
    });

    const csvContent = rows.map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const filename = `party_wise_drilldown_${viewType}_${new Date().toISOString().split('T')[0]}.csv`;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);

    console.log('✅ CSV exported successfully:', filename);
    console.log('Total lines exported:', rows.length - 1, '(excluding header)');
  };

  const totals = {
    totalParties: displayedParties.length,
    totalQuantity: displayedParties.reduce((sum, p) => sum + p.total_quantity, 0),
    totalAmount: displayedParties.reduce((sum, p) => sum + p.total_amount, 0),
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Party-Wise Drill Down</h1>
          <p className="text-slate-600">Detailed analysis by party, brand, product and month</p>
        </div>
        <button
          onClick={exportToCSV}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-blue-100 text-sm">Total Parties</p>
            <Users className="w-5 h-5 text-blue-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalParties}</p>
        </div>

        <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-green-100 text-sm">Total Quantity</p>
            <Package className="w-5 h-5 text-green-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalQuantity.toLocaleString()}</p>
        </div>

        <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-orange-100 text-sm">Total Revenue</p>
            <TrendingUp className="w-5 h-5 text-orange-200" />
          </div>
          <p className="text-3xl font-bold">₹{(totals.totalAmount / 1000).toFixed(1)}K</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 mb-6">
        <div className="p-4 border-b border-slate-200">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="all">All Branches</option>
                {branches.map(branch => (
                  <option key={branch.id} value={branch.id}>{branch.branch_name}</option>
                ))}
              </select>
            </div>

            <div className="relative">
              <BarChart3 className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <select
                value={viewType}
                onChange={(e) => {
                  setViewType(e.target.value as ViewType);
                  setPartyData([]);
                }}
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="summary">Summary</option>
                <option value="quarterly">Quarterly</option>
                <option value="monthly">Month on Month</option>
              </select>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customers..."
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <button
              onClick={handleLoadData}
              disabled={loading}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:bg-slate-400 disabled:cursor-not-allowed font-medium"
            >
              {loading ? 'Loading...' : 'Load Data'}
            </button>
          </div>

          {viewType === 'summary' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  placeholder="From Date"
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  placeholder="To Date"
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>
          )}

          {viewType === 'monthly' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  placeholder="From Date"
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  placeholder="To Date"
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>
          )}

          {viewType === 'quarterly' && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <p className="text-sm text-blue-800">
                <strong>Financial Quarters:</strong> Q1 (Apr-Jun), Q2 (Jul-Sep), Q3 (Oct-Dec), Q4 (Jan-Mar)
              </p>
            </div>
          )}
        </div>

        <div className="p-4">
          <div className="space-y-2">
            {displayedParties.map((party, idx) => {
              const key = party.period ? `${party.customer_id}_${party.period}` : party.customer_id;
              return (
              <div key={`${key}_${idx}`} className="border border-slate-200 rounded-lg overflow-hidden">
                <div
                  onClick={() => toggleParty(party.customer_id)}
                  className="flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 cursor-pointer transition"
                >
                  <div className="flex items-center gap-3">
                    {party.expanded ? (
                      <ChevronDown className="w-5 h-5 text-slate-600" />
                    ) : (
                      <ChevronRight className="w-5 h-5 text-slate-600" />
                    )}
                    <Users className="w-5 h-5 text-blue-600" />
                    <div>
                      <h3 className="font-semibold text-slate-800">{party.customer_name}</h3>
                      <div className="flex items-center gap-2">
                        <p className="text-xs text-slate-500">{party.brands.length} brands</p>
                        {party.period && viewType !== 'summary' && (
                          <>
                            <span className="text-xs text-slate-400">•</span>
                            <p className="text-xs text-blue-600 font-medium">{party.period}</p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-6">
                    <div className="text-right">
                      <p className="text-sm text-slate-600">Quantity</p>
                      <p className="font-semibold text-slate-800">{party.total_quantity.toLocaleString()}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-slate-600">Amount</p>
                      <p className="font-semibold text-slate-800">
                        ₹{party.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>
                </div>

                {party.expanded && (
                  <div className="bg-white p-4 space-y-2">
                    {party.brands.map((brand) => (
                      <div key={brand.brand_id} className="border border-slate-200 rounded-lg overflow-hidden ml-8">
                        <div
                          onClick={() => toggleBrand(party.customer_id, brand.brand_id)}
                          className="flex items-center justify-between p-3 bg-blue-50 hover:bg-blue-100 cursor-pointer transition"
                        >
                          <div className="flex items-center gap-3">
                            {brand.expanded ? (
                              <ChevronDown className="w-4 h-4 text-slate-600" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-600" />
                            )}
                            <Award className="w-4 h-4 text-blue-600" />
                            <div>
                              <h4 className="font-medium text-slate-700">{brand.brand_name}</h4>
                              <p className="text-xs text-slate-500">{brand.products.length} products</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-6">
                            <div className="text-right">
                              <p className="text-xs text-slate-600">Quantity</p>
                              <p className="font-medium text-slate-700">{brand.total_quantity.toLocaleString()}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs text-slate-600">Amount</p>
                              <p className="font-medium text-slate-700">
                                ₹{brand.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </p>
                            </div>
                          </div>
                        </div>

                        {brand.expanded && (
                          <div className="bg-white p-3 space-y-2">
                            {brand.products.map((product) => (
                              <div key={product.product_id} className="border border-slate-200 rounded-lg overflow-hidden ml-8">
                                <div
                                  onClick={() => toggleProduct(party.customer_id, brand.brand_id, product.product_id)}
                                  className="flex items-center justify-between p-3 bg-green-50 hover:bg-green-100 cursor-pointer transition"
                                >
                                  <div className="flex items-center gap-3">
                                    {product.expanded ? (
                                      <ChevronDown className="w-4 h-4 text-slate-600" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4 text-slate-600" />
                                    )}
                                    <Package className="w-4 h-4 text-green-600" />
                                    <div>
                                      <h5 className="font-medium text-slate-700 text-sm">{product.product_name}</h5>
                                      <p className="text-xs text-slate-500">{product.months.length} months</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-6">
                                    <div className="text-right">
                                      <p className="text-xs text-slate-600">Quantity</p>
                                      <p className="font-medium text-slate-700 text-sm">{product.total_quantity.toLocaleString()}</p>
                                    </div>
                                    <div className="text-right">
                                      <p className="text-xs text-slate-600">Amount</p>
                                      <p className="font-medium text-slate-700 text-sm">
                                        ₹{product.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                      </p>
                                    </div>
                                  </div>
                                </div>

                                {product.expanded && (
                                  <div className="bg-white p-3">
                                    <table className="w-full">
                                      <thead>
                                        <tr className="border-b border-slate-200">
                                          <th className="text-left py-2 px-3 text-xs font-semibold text-slate-700">Month</th>
                                          <th className="text-right py-2 px-3 text-xs font-semibold text-slate-700">Quantity</th>
                                          <th className="text-right py-2 px-3 text-xs font-semibold text-slate-700">Amount</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {product.months.map((month) => (
                                          <tr key={month.month} className="border-b border-slate-100">
                                            <td className="py-2 px-3 text-xs text-slate-700">
                                              {new Date(month.month + '-01').toLocaleDateString('en-IN', { year: 'numeric', month: 'short' })}
                                            </td>
                                            <td className="py-2 px-3 text-xs text-right text-slate-600">
                                              {month.quantity.toLocaleString()}
                                            </td>
                                            <td className="py-2 px-3 text-xs text-right text-slate-700 font-medium">
                                              ₹{month.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              );
            })}

            {displayedParties.length === 0 && (
              <div className="text-center py-12 text-slate-500">
                <p className="text-lg font-medium">
                  {customerSearch ? 'No customers match your search' : 'No party data found'}
                </p>
                <p className="text-sm mt-1">
                  {customerSearch ? 'Try a different search term' : 'Click Load Data to fetch party sales'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
