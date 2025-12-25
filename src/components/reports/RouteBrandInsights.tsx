import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Calendar, Download, Filter, Award, MapPin, TrendingUp, Package, ChevronDown, ChevronRight, Search, BarChart3 } from 'lucide-react';

type ViewType = 'summary' | 'quarterly' | 'monthly';

interface BrandData {
  brand_id: string;
  brand_name: string;
  total_quantity: number;
  total_amount: number;
  invoice_count: number;
  period?: string;
}

interface RouteData {
  route_id: string;
  route_name: string;
  route_code: string;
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

export default function RouteBrandInsights() {
  const [routeData, setRouteData] = useState<RouteData[]>([]);
  const [loading, setLoading] = useState(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [brandSearch, setBrandSearch] = useState('');
  const [routeSearch, setRouteSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [viewType, setViewType] = useState<ViewType>('summary');

  useEffect(() => {
    fetchBranches();
  }, []);

  const handleLoadData = () => {
    console.log('Loading data with view type:', viewType);
    fetchRouteBrandData();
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

  const getFinancialQuarter = (date: Date): string => {
    const month = date.getMonth() + 1;
    if (month >= 4 && month <= 6) return 'Q1';
    if (month >= 7 && month <= 9) return 'Q2';
    if (month >= 10 && month <= 12) return 'Q3';
    return 'Q4';
  };

  const fetchRouteBrandData = async () => {
    setLoading(true);
    try {
      console.log('Fetching route-brand data with viewType:', viewType);

      if (viewType === 'quarterly') {
        await fetchQuarterlyData();
      } else if (viewType === 'monthly') {
        await fetchMonthlyData();
      } else {
        await fetchSummaryData();
      }
    } catch (error) {
      console.error('Error fetching route-brand data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchSummaryData = async () => {
    try {
      console.log('=== SUMMARY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter, dateFrom, dateTo });

      // Step 1: Fetch invoices with filters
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
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched invoices:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ No invoices found with current filters');
        console.log('Check: 1) Data exists in sales_inv_hdr_tbl, 2) Branch filter is correct, 3) Date range contains data');
        setRouteData([]);
        return;
      }

      const invoiceIds = invoices.map(inv => inv.id);
      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      console.log('Unique invoice IDs:', invoiceIds.length);
      console.log('Unique customers in invoices:', customerIds.length);

      // Step 2: Fetch ALL active customer-route mappings, then filter in memory
      const { data: allMappings, error: mappingError } = await supabase
        .from('route_customer_mapping_tbl')
        .select('customer_id, route_id')
        .eq('is_active', true);

      if (mappingError) {
        console.error('❌ Error fetching customer-route mappings:', mappingError);
        console.error('Error details:', JSON.stringify(mappingError, null, 2));
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched all active route mappings:', allMappings?.length);

      if (!allMappings || allMappings.length === 0) {
        console.warn('⚠️ No route mappings found. Check route_customer_mapping_tbl');
        setRouteData([]);
        return;
      }

      const customerIdSet = new Set(customerIds);
      const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
      console.log('Filtered mappings for invoice customers:', customerMappings.length);

      if (customerMappings.length === 0) {
        console.warn('⚠️ None of the invoice customers are mapped to routes');
        setRouteData([]);
        return;
      }

      const customerToRouteMap = new Map<string, string>();
      customerMappings.forEach((mapping: any) => {
        customerToRouteMap.set(mapping.customer_id, mapping.route_id);
      });
      console.log('Customer-to-Route map created:', customerToRouteMap.size, 'mappings');

      // Step 3: Fetch invoice details in batches
      const batchSize = 100;
      const allDetails: any[] = [];

      for (let i = 0; i < invoiceIds.length; i += batchSize) {
        const batch = invoiceIds.slice(i, i + batchSize);
        const { data, error } = await supabase
          .from('sales_inv_dtl_tbl')
          .select('quantity, line_total, brand_id, inv_id')
          .in('inv_id', batch);

        if (error) {
          console.error('❌ Error fetching invoice details batch:', error);
          continue;
        }

        if (data) {
          allDetails.push(...data);
        }
      }

      console.log('✓ Fetched invoice details:', allDetails.length);

      if (allDetails.length === 0) {
        console.warn('⚠️ No invoice details found');
        setRouteData([]);
        return;
      }

      // Step 4: Create invoice to customer mapping
      const invoiceToCustomerMap = new Map<string, string>();
      invoices.forEach(inv => {
        if (inv.customer_id) {
          invoiceToCustomerMap.set(inv.id, inv.customer_id);
        }
      });
      console.log('Invoice-to-Customer map created:', invoiceToCustomerMap.size, 'mappings');

      // Step 5: Fetch route IDs and then fetch routes
      const routeIds = [...new Set(customerMappings.map(m => m.route_id).filter(Boolean))];
      console.log('Unique routes from mappings:', routeIds.length);

      const { data: routes, error: routesError } = await supabase
        .from('route_master_tbl')
        .select('id, route_name, route_code')
        .in('id', routeIds)
        .eq('is_active', true);

      if (routesError) {
        console.error('❌ Error fetching routes:', routesError);
        console.error('Error details:', JSON.stringify(routesError, null, 2));
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched routes:', routes?.length);

      if (!routes || routes.length === 0) {
        console.warn('⚠️ No active routes found');
        setRouteData([]);
        return;
      }

      // Step 6: Fetch brand IDs and then fetch brands
      const brandIds = [...new Set(allDetails.map(d => d.brand_id).filter(Boolean))];
      console.log('Unique brands from details:', brandIds.length);

      const { data: brands, error: brandsError } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds);

      if (brandsError) {
        console.error('❌ Error fetching brands:', brandsError);
        console.error('Error details:', JSON.stringify(brandsError, null, 2));
      }

      console.log('✓ Fetched brands:', brands?.length);

      const brandMap = new Map(brands?.map((b: any) => [b.id, b.brand_name]) || []);

      // Step 7: Build route data structure
      const routeMap = new Map<string, any>();

      routes.forEach((route: any) => {
        routeMap.set(route.id, {
          route_id: route.id,
          route_name: route.route_name,
          route_code: route.route_code,
          total_quantity: 0,
          total_amount: 0,
          brands: new Map(),
          expanded: false,
        });
      });

      console.log('Processing invoice details for aggregation...');
      let processedCount = 0;
      let skippedNoCustomer = 0;
      let skippedNoRoute = 0;
      let skippedNoBrand = 0;

      allDetails.forEach((detail: any) => {
        const customerId = invoiceToCustomerMap.get(detail.inv_id);
        if (!customerId) {
          skippedNoCustomer++;
          return;
        }

        const routeId = customerToRouteMap.get(customerId);
        if (!routeId) {
          skippedNoRoute++;
          return;
        }

        const route = routeMap.get(routeId);
        if (!route) {
          skippedNoRoute++;
          return;
        }

        const brandId = detail.brand_id;
        if (!brandId) {
          skippedNoBrand++;
          return;
        }

        const brandName = brandMap.get(brandId) || '-';

        route.total_quantity += Number(detail.quantity) || 0;
        route.total_amount += Number(detail.line_total) || 0;

        if (!route.brands.has(brandId)) {
          route.brands.set(brandId, {
            brand_id: brandId,
            brand_name: brandName,
            total_quantity: 0,
            total_amount: 0,
            invoice_count: 0,
          });
        }

        const brand = route.brands.get(brandId);
        brand.total_quantity += Number(detail.quantity) || 0;
        brand.total_amount += Number(detail.line_total) || 0;
        brand.invoice_count++;
        processedCount++;
      });

      console.log('Processed invoice details:', processedCount);
      if (skippedNoCustomer > 0) console.warn('Skipped details - no customer found:', skippedNoCustomer);
      if (skippedNoRoute > 0) console.warn('Skipped details - customer not mapped to route:', skippedNoRoute);
      if (skippedNoBrand > 0) console.warn('Skipped details - no brand:', skippedNoBrand);

      const routes_data = Array.from(routeMap.values()).map(r => ({
        ...r,
        brands: Array.from(r.brands.values()).sort((a: any, b: any) => b.total_amount - a.total_amount),
      })).sort((a: any, b: any) => b.total_amount - a.total_amount);

      console.log('✅ Summary route-brand data ready:', routes_data.length, 'routes');
      console.log('Sample data:', routes_data[0]);
      setRouteData(routes_data);
    } catch (error) {
      console.error('❌ FATAL ERROR in fetchSummaryData:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      setRouteData([]);
    }
  };

  const fetchQuarterlyData = async () => {
    try {
      console.log('=== QUARTERLY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter });
      console.log('Note: Quarterly view ignores date range filters');

      // Step 1: Fetch invoices with filters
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
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched invoices for quarterly:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ No invoices found with current filters');
        console.log('Check: 1) Data exists in sales_inv_hdr_tbl, 2) Branch filter is correct');
        setRouteData([]);
        return;
      }

      const invoiceIds = invoices.map(inv => inv.id);
      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      console.log('Unique invoice IDs:', invoiceIds.length);
      console.log('Unique customers in invoices:', customerIds.length);

      // Step 2: Fetch ALL active customer-route mappings, then filter in memory
      const { data: allMappings, error: mappingError } = await supabase
        .from('route_customer_mapping_tbl')
        .select('customer_id, route_id')
        .eq('is_active', true);

      if (mappingError) {
        console.error('❌ Error fetching customer-route mappings:', mappingError);
        console.error('Error details:', JSON.stringify(mappingError, null, 2));
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched all active route mappings:', allMappings?.length);

      if (!allMappings || allMappings.length === 0) {
        console.warn('⚠️ No route mappings found');
        setRouteData([]);
        return;
      }

      const customerIdSet = new Set(customerIds);
      const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
      console.log('Filtered mappings for invoice customers:', customerMappings.length);

      if (customerMappings.length === 0) {
        console.warn('⚠️ None of the invoice customers are mapped to routes');
        setRouteData([]);
        return;
      }

      const customerToRouteMap = new Map<string, string>();
      customerMappings.forEach((mapping: any) => {
        customerToRouteMap.set(mapping.customer_id, mapping.route_id);
      });
      console.log('Customer-to-Route map created:', customerToRouteMap.size, 'mappings');

      // Step 3: Fetch invoice details in batches
      const batchSize = 100;
      const allDetails: any[] = [];

      for (let i = 0; i < invoiceIds.length; i += batchSize) {
        const batch = invoiceIds.slice(i, i + batchSize);
        const { data, error } = await supabase
          .from('sales_inv_dtl_tbl')
          .select('quantity, line_total, brand_id, inv_id')
          .in('inv_id', batch);

        if (error) {
          console.error('❌ Error fetching invoice details batch:', error);
          continue;
        }

        if (data) {
          allDetails.push(...data);
        }
      }

      console.log('✓ Fetched invoice details:', allDetails.length);

      if (allDetails.length === 0) {
        console.warn('⚠️ No invoice details found');
        setRouteData([]);
        return;
      }

      // Step 4: Create invoice to customer and date mapping
      const invoiceMap = new Map<string, any>();
      invoices.forEach(inv => {
        invoiceMap.set(inv.id, {
          customer_id: inv.customer_id,
          invoice_date: inv.invoice_date,
        });
      });
      console.log('Invoice map created:', invoiceMap.size, 'invoices');

      // Step 5: Fetch route IDs and then fetch routes
      const routeIds = [...new Set(customerMappings.map(m => m.route_id).filter(Boolean))];
      console.log('Unique routes from mappings:', routeIds.length);

      const { data: routes, error: routesError } = await supabase
        .from('route_master_tbl')
        .select('id, route_name, route_code')
        .in('id', routeIds)
        .eq('is_active', true);

      if (routesError) {
        console.error('❌ Error fetching routes:', routesError);
        console.error('Error details:', JSON.stringify(routesError, null, 2));
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched routes:', routes?.length);

      if (!routes || routes.length === 0) {
        console.warn('⚠️ No active routes found');
        setRouteData([]);
        return;
      }

      const routesMap = new Map(routes.map((r: any) => [r.id, r]));

      // Step 6: Fetch brand IDs and then fetch brands
      const brandIds = [...new Set(allDetails.map(d => d.brand_id).filter(Boolean))];
      console.log('Unique brands from details:', brandIds.length);

      const { data: brands, error: brandsError } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds);

      if (brandsError) {
        console.error('❌ Error fetching brands:', brandsError);
        console.error('Error details:', JSON.stringify(brandsError, null, 2));
      }

      console.log('✓ Fetched brands:', brands?.length);

      const brandMap = new Map(brands?.map((b: any) => [b.id, b.brand_name]) || []);

      // Step 7: Build quarterly route-brand data structure
      const quarterMap = new Map<string, any>();
      console.log('Processing invoice details by quarter...');
      let processedCount = 0;
      let skippedNoInvoice = 0;
      let skippedNoRoute = 0;
      let skippedNoDate = 0;
      let skippedNoBrand = 0;

      allDetails.forEach((detail: any) => {
        const invoiceInfo = invoiceMap.get(detail.inv_id);
        if (!invoiceInfo) {
          skippedNoInvoice++;
          return;
        }

        if (!invoiceInfo.invoice_date) {
          skippedNoDate++;
          return;
        }

        const customerId = invoiceInfo.customer_id;
        if (!customerId) {
          skippedNoInvoice++;
          return;
        }

        const routeId = customerToRouteMap.get(customerId);
        if (!routeId) {
          skippedNoRoute++;
          return;
        }

        const route = routesMap.get(routeId);
        if (!route) {
          skippedNoRoute++;
          return;
        }

        const brandId = detail.brand_id;
        if (!brandId) {
          skippedNoBrand++;
          return;
        }

        const brandName = brandMap.get(brandId) || '-';

        const invoiceDate = new Date(invoiceInfo.invoice_date);
        const quarter = getFinancialQuarter(invoiceDate);
        const year = invoiceDate.getMonth() >= 3 ? invoiceDate.getFullYear() : invoiceDate.getFullYear() - 1;
        const period = `FY ${year}-${(year + 1).toString().slice(-2)} ${quarter}`;
        const key = `${route.id}_${year}_${quarter}`;

        if (!quarterMap.has(key)) {
          quarterMap.set(key, {
            route_id: route.id,
            route_name: route.route_name,
            route_code: route.route_code,
            period: period,
            quarter: quarter,
            year: year,
            total_quantity: 0,
            total_amount: 0,
            brands: new Map(),
            expanded: false,
          });
        }

        const routeQuarter = quarterMap.get(key);
        routeQuarter.total_quantity += Number(detail.quantity) || 0;
        routeQuarter.total_amount += Number(detail.line_total) || 0;

        const brandKey = brandId;
        if (!routeQuarter.brands.has(brandKey)) {
          routeQuarter.brands.set(brandKey, {
            brand_id: brandId,
            brand_name: brandName,
            period: period,
            total_quantity: 0,
            total_amount: 0,
            invoice_count: 0,
          });
        }

        const brand = routeQuarter.brands.get(brandKey);
        brand.total_quantity += Number(detail.quantity) || 0;
        brand.total_amount += Number(detail.line_total) || 0;
        brand.invoice_count++;
        processedCount++;
      });

      console.log('Processed invoice details:', processedCount);
      if (skippedNoInvoice > 0) console.warn('Skipped details - invoice not found:', skippedNoInvoice);
      if (skippedNoRoute > 0) console.warn('Skipped details - customer not mapped:', skippedNoRoute);
      if (skippedNoDate > 0) console.warn('Skipped details - no invoice date:', skippedNoDate);
      if (skippedNoBrand > 0) console.warn('Skipped details - no brand:', skippedNoBrand);
      console.log('Unique route-quarter combinations:', quarterMap.size);

      const routes_data = Array.from(quarterMap.values())
        .map(r => ({
          ...r,
          brands: Array.from(r.brands.values()).sort((a: any, b: any) => b.total_amount - a.total_amount),
        }))
        .sort((a, b) => {
          if (a.route_code !== b.route_code) return a.route_code.localeCompare(b.route_code);
          if (a.year !== b.year) return a.year - b.year;
          const quarterOrder = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
          return quarterOrder[a.quarter as keyof typeof quarterOrder] - quarterOrder[b.quarter as keyof typeof quarterOrder];
        });

      console.log('✅ Quarterly route-brand data ready:', routes_data.length, 'records');
      console.log('Sample data:', routes_data[0]);
      setRouteData(routes_data);
    } catch (error) {
      console.error('❌ FATAL ERROR in fetchQuarterlyData:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      setRouteData([]);
    }
  };

  const fetchMonthlyData = async () => {
    try {
      console.log('=== MONTHLY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter, dateFrom, dateTo });

      // Step 1: Fetch invoices with filters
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
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched invoices for monthly:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ No invoices found with current filters');
        console.log('Check: 1) Data exists in sales_inv_hdr_tbl, 2) Branch filter is correct, 3) Date range contains data');
        setRouteData([]);
        return;
      }

      const invoiceIds = invoices.map(inv => inv.id);
      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      console.log('Unique invoice IDs:', invoiceIds.length);
      console.log('Unique customers in invoices:', customerIds.length);

      // Step 2: Fetch ALL active customer-route mappings, then filter in memory
      const { data: allMappings, error: mappingError } = await supabase
        .from('route_customer_mapping_tbl')
        .select('customer_id, route_id')
        .eq('is_active', true);

      if (mappingError) {
        console.error('❌ Error fetching customer-route mappings:', mappingError);
        console.error('Error details:', JSON.stringify(mappingError, null, 2));
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched all active route mappings:', allMappings?.length);

      if (!allMappings || allMappings.length === 0) {
        console.warn('⚠️ No route mappings found');
        setRouteData([]);
        return;
      }

      const customerIdSet = new Set(customerIds);
      const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
      console.log('Filtered mappings for invoice customers:', customerMappings.length);

      if (customerMappings.length === 0) {
        console.warn('⚠️ None of the invoice customers are mapped to routes');
        setRouteData([]);
        return;
      }

      const customerToRouteMap = new Map<string, string>();
      customerMappings.forEach((mapping: any) => {
        customerToRouteMap.set(mapping.customer_id, mapping.route_id);
      });
      console.log('Customer-to-Route map created:', customerToRouteMap.size, 'mappings');

      // Step 3: Fetch invoice details in batches
      const batchSize = 100;
      const allDetails: any[] = [];

      for (let i = 0; i < invoiceIds.length; i += batchSize) {
        const batch = invoiceIds.slice(i, i + batchSize);
        const { data, error } = await supabase
          .from('sales_inv_dtl_tbl')
          .select('quantity, line_total, brand_id, inv_id')
          .in('inv_id', batch);

        if (error) {
          console.error('❌ Error fetching invoice details batch:', error);
          continue;
        }

        if (data) {
          allDetails.push(...data);
        }
      }

      console.log('✓ Fetched invoice details:', allDetails.length);

      if (allDetails.length === 0) {
        console.warn('⚠️ No invoice details found');
        setRouteData([]);
        return;
      }

      // Step 4: Create invoice to customer and date mapping
      const invoiceMap = new Map<string, any>();
      invoices.forEach(inv => {
        invoiceMap.set(inv.id, {
          customer_id: inv.customer_id,
          invoice_date: inv.invoice_date,
        });
      });
      console.log('Invoice map created:', invoiceMap.size, 'invoices');

      // Step 5: Fetch route IDs and then fetch routes
      const routeIds = [...new Set(customerMappings.map(m => m.route_id).filter(Boolean))];
      console.log('Unique routes from mappings:', routeIds.length);

      const { data: routes, error: routesError } = await supabase
        .from('route_master_tbl')
        .select('id, route_name, route_code')
        .in('id', routeIds)
        .eq('is_active', true);

      if (routesError) {
        console.error('❌ Error fetching routes:', routesError);
        console.error('Error details:', JSON.stringify(routesError, null, 2));
        setRouteData([]);
        return;
      }

      console.log('✓ Fetched routes:', routes?.length);

      if (!routes || routes.length === 0) {
        console.warn('⚠️ No active routes found');
        setRouteData([]);
        return;
      }

      const routesMap = new Map(routes.map((r: any) => [r.id, r]));

      // Step 6: Fetch brand IDs and then fetch brands
      const brandIds = [...new Set(allDetails.map(d => d.brand_id).filter(Boolean))];
      console.log('Unique brands from details:', brandIds.length);

      const { data: brands, error: brandsError } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds);

      if (brandsError) {
        console.error('❌ Error fetching brands:', brandsError);
        console.error('Error details:', JSON.stringify(brandsError, null, 2));
      }

      console.log('✓ Fetched brands:', brands?.length);

      const brandMap = new Map(brands?.map((b: any) => [b.id, b.brand_name]) || []);

      // Step 7: Build monthly route-brand data structure
      const monthMap = new Map<string, any>();
      console.log('Processing invoice details by month...');
      let processedCount = 0;
      let skippedNoInvoice = 0;
      let skippedNoRoute = 0;
      let skippedNoDate = 0;
      let skippedNoBrand = 0;

      allDetails.forEach((detail: any) => {
        const invoiceInfo = invoiceMap.get(detail.inv_id);
        if (!invoiceInfo) {
          skippedNoInvoice++;
          return;
        }

        if (!invoiceInfo.invoice_date) {
          skippedNoDate++;
          return;
        }

        const customerId = invoiceInfo.customer_id;
        if (!customerId) {
          skippedNoInvoice++;
          return;
        }

        const routeId = customerToRouteMap.get(customerId);
        if (!routeId) {
          skippedNoRoute++;
          return;
        }

        const route = routesMap.get(routeId);
        if (!route) {
          skippedNoRoute++;
          return;
        }

        const brandId = detail.brand_id;
        if (!brandId) {
          skippedNoBrand++;
          return;
        }

        const brandName = brandMap.get(brandId) || '-';

        const invoiceDate = new Date(invoiceInfo.invoice_date);
        const yearMonth = `${invoiceDate.getFullYear()}-${String(invoiceDate.getMonth() + 1).padStart(2, '0')}`;
        const key = `${route.id}_${yearMonth}`;

        if (!monthMap.has(key)) {
          monthMap.set(key, {
            route_id: route.id,
            route_name: route.route_name,
            route_code: route.route_code,
            period: yearMonth,
            total_quantity: 0,
            total_amount: 0,
            brands: new Map(),
            expanded: false,
          });
        }

        const routeMonth = monthMap.get(key);
        routeMonth.total_quantity += Number(detail.quantity) || 0;
        routeMonth.total_amount += Number(detail.line_total) || 0;

        const brandKey = brandId;
        if (!routeMonth.brands.has(brandKey)) {
          routeMonth.brands.set(brandKey, {
            brand_id: brandId,
            brand_name: brandName,
            period: yearMonth,
            total_quantity: 0,
            total_amount: 0,
            invoice_count: 0,
          });
        }

        const brand = routeMonth.brands.get(brandKey);
        brand.total_quantity += Number(detail.quantity) || 0;
        brand.total_amount += Number(detail.line_total) || 0;
        brand.invoice_count++;
        processedCount++;
      });

      console.log('Processed invoice details:', processedCount);
      if (skippedNoInvoice > 0) console.warn('Skipped details - invoice not found:', skippedNoInvoice);
      if (skippedNoRoute > 0) console.warn('Skipped details - customer not mapped:', skippedNoRoute);
      if (skippedNoDate > 0) console.warn('Skipped details - no invoice date:', skippedNoDate);
      if (skippedNoBrand > 0) console.warn('Skipped details - no brand:', skippedNoBrand);
      console.log('Unique route-month combinations:', monthMap.size);

      const routes_data = Array.from(monthMap.values())
        .map(r => ({
          ...r,
          brands: Array.from(r.brands.values()).sort((a: any, b: any) => b.total_amount - a.total_amount),
        }))
        .sort((a, b) => {
          if (a.route_code !== b.route_code) return a.route_code.localeCompare(b.route_code);
          return a.period.localeCompare(b.period);
        });

      console.log('✅ Monthly route-brand data ready:', routes_data.length, 'records');
      console.log('Sample data:', routes_data[0]);
      setRouteData(routes_data);
    } catch (error) {
      console.error('❌ FATAL ERROR in fetchMonthlyData:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      setRouteData([]);
    }
  };

  const getFilteredRoutes = () => {
    let filtered = [...routeData];

    if (routeSearch.trim()) {
      const searchLower = routeSearch.toLowerCase();
      filtered = filtered.filter(route =>
        route.route_name.toLowerCase().includes(searchLower) ||
        route.route_code.toLowerCase().includes(searchLower)
      );
    }

    if (brandSearch.trim()) {
      const searchLower = brandSearch.toLowerCase();
      filtered = filtered.map(route => ({
        ...route,
        brands: route.brands.filter(brand =>
          brand.brand_name.toLowerCase().includes(searchLower)
        ),
      })).filter(route => route.brands.length > 0);
    }

    return filtered;
  };

  const displayedRoutes = getFilteredRoutes();

  const toggleRoute = (routeId: string, period?: string) => {
    const key = period ? `${routeId}_${period}` : routeId;
    setRouteData(prev =>
      prev.map(route => {
        const routeKey = route.period ? `${route.route_id}_${route.period}` : route.route_id;
        return routeKey === key
          ? { ...route, expanded: !route.expanded }
          : route;
      })
    );
  };

  const exportToCSV = () => {
    console.log('=== CSV EXPORT: Starting export ===');
    console.log('View type:', viewType);
    console.log('Exporting route-brand data - Total routes:', displayedRoutes.length);

    const lines: string[] = [];

    if (viewType === 'summary') {
      lines.push('Route Code,Route Name,Brand,Quantity,Amount,Invoices');
    } else {
      lines.push('Route Code,Route Name,Period,Brand,Quantity,Amount,Invoices');
    }

    displayedRoutes.forEach(route => {
      route.brands.forEach(brand => {
        const row = [
          route.route_code,
          route.route_name,
          ...(viewType !== 'summary' ? [route.period || ''] : []),
          brand.brand_name,
          brand.total_quantity,
          brand.total_amount.toFixed(2),
          brand.invoice_count,
        ];
        lines.push(row.join(','));
      });
    });

    const csvContent = lines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const filename = `route_brand_insights_${viewType}_${new Date().toISOString().split('T')[0]}.csv`;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);

    console.log('✅ CSV exported successfully:', filename);
    console.log('Total lines exported:', lines.length - 1, '(excluding header)');
  };

  const totals = {
    totalRoutes: displayedRoutes.length,
    totalQuantity: displayedRoutes.reduce((sum, r) => sum + r.total_quantity, 0),
    totalAmount: displayedRoutes.reduce((sum, r) => sum + r.total_amount, 0),
    totalBrands: new Set(displayedRoutes.flatMap(r => r.brands.map(b => b.brand_id))).size,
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
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Route-Brand Insights</h1>
          <p className="text-slate-600">Route performance analysis across brands</p>
        </div>
        <button
          onClick={exportToCSV}
          disabled={displayedRoutes.length === 0}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition disabled:bg-slate-400 disabled:cursor-not-allowed"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-blue-100 text-sm">Total Routes</p>
            <MapPin className="w-5 h-5 text-blue-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalRoutes}</p>
        </div>

        <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-green-100 text-sm">Active Brands</p>
            <Award className="w-5 h-5 text-green-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalBrands}</p>
        </div>

        <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-orange-100 text-sm">Total Quantity</p>
            <Package className="w-5 h-5 text-orange-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalQuantity.toLocaleString()}</p>
        </div>

        <div className="bg-gradient-to-br from-cyan-500 to-cyan-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-cyan-100 text-sm">Total Revenue</p>
            <TrendingUp className="w-5 h-5 text-cyan-200" />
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
                  setRouteData([]);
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
                value={routeSearch}
                onChange={(e) => setRouteSearch(e.target.value)}
                placeholder="Search routes..."
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="text"
                value={brandSearch}
                onChange={(e) => setBrandSearch(e.target.value)}
                placeholder="Search brands..."
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>

          {viewType === 'summary' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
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

              <button
                onClick={handleLoadData}
                disabled={loading}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:bg-slate-400 disabled:cursor-not-allowed font-medium"
              >
                {loading ? 'Loading...' : 'Load Data'}
              </button>
            </div>
          )}

          {viewType === 'monthly' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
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

              <button
                onClick={handleLoadData}
                disabled={loading}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:bg-slate-400 disabled:cursor-not-allowed font-medium"
              >
                {loading ? 'Loading...' : 'Load Data'}
              </button>
            </div>
          )}

          {viewType === 'quarterly' && (
            <div className="grid grid-cols-1 gap-4">
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                <p className="text-sm text-blue-800">
                  <strong>Financial Quarters:</strong> Q1 (Apr-Jun), Q2 (Jul-Sep), Q3 (Oct-Dec), Q4 (Jan-Mar)
                </p>
              </div>
              <button
                onClick={handleLoadData}
                disabled={loading}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:bg-slate-400 disabled:cursor-not-allowed font-medium"
              >
                {loading ? 'Loading...' : 'Load Data'}
              </button>
            </div>
          )}
        </div>

        <div className="p-4">
          <div className="space-y-2">
            {displayedRoutes.map((route, idx) => {
              const key = route.period ? `${route.route_id}_${route.period}` : route.route_id;
              return (
                <div key={`${key}_${idx}`} className="border border-slate-200 rounded-lg overflow-hidden">
                  <div
                    onClick={() => toggleRoute(route.route_id, route.period)}
                    className="flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3">
                      {route.expanded ? (
                        <ChevronDown className="w-5 h-5 text-slate-600" />
                      ) : (
                        <ChevronRight className="w-5 h-5 text-slate-600" />
                      )}
                      <MapPin className="w-5 h-5 text-blue-600" />
                      <div>
                        <h3 className="font-semibold text-slate-800">{route.route_name}</h3>
                        <p className="text-xs text-slate-500">
                          {route.route_code} • {route.brands.length} brands
                          {route.period && ` • ${route.period}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-6">
                      <div className="text-right">
                        <p className="text-sm text-slate-600">Quantity</p>
                        <p className="font-semibold text-slate-800">{route.total_quantity.toLocaleString()}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-slate-600">Revenue</p>
                        <p className="font-semibold text-slate-800">
                          ₹{route.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </p>
                      </div>
                    </div>
                  </div>

                  {route.expanded && (
                    <div className="bg-white p-4">
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-slate-200">
                            <th className="text-left py-2 px-3 text-sm font-semibold text-slate-700">Brand</th>
                            {viewType !== 'summary' && (
                              <th className="text-left py-2 px-3 text-sm font-semibold text-slate-700">Period</th>
                            )}
                            <th className="text-right py-2 px-3 text-sm font-semibold text-slate-700">Quantity</th>
                            <th className="text-right py-2 px-3 text-sm font-semibold text-slate-700">Revenue</th>
                            <th className="text-right py-2 px-3 text-sm font-semibold text-slate-700">Invoices</th>
                          </tr>
                        </thead>
                        <tbody>
                          {route.brands.map((brand, bidx) => (
                            <tr key={`${brand.brand_id}_${bidx}`} className="border-b border-slate-100">
                              <td className="py-2 px-3 text-sm text-slate-700">{brand.brand_name}</td>
                              {viewType !== 'summary' && (
                                <td className="py-2 px-3 text-sm text-slate-600 font-medium">{brand.period}</td>
                              )}
                              <td className="py-2 px-3 text-sm text-right text-slate-600">
                                {brand.total_quantity.toLocaleString()}
                              </td>
                              <td className="py-2 px-3 text-sm text-right font-medium text-slate-700">
                                ₹{brand.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2 px-3 text-sm text-right text-slate-600">{brand.invoice_count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}

            {displayedRoutes.length === 0 && (
              <div className="text-center py-12 text-slate-500">
                <p className="text-lg font-medium">
                  {brandSearch || routeSearch ? 'No data matches your search' : 'No route data found'}
                </p>
                <p className="text-sm mt-1">
                  {brandSearch || routeSearch ? 'Try different search terms' : 'Click Load Data to fetch route-brand data'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
