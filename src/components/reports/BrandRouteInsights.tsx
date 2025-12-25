import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Calendar, Download, Filter, Award, MapPin, TrendingUp, Package, ChevronDown, ChevronRight, Search, BarChart3 } from 'lucide-react';

type ViewType = 'summary' | 'quarterly' | 'monthly';

interface RouteData {
  route_id: string;
  route_name: string;
  route_code: string;
  total_quantity: number;
  total_amount: number;
  invoice_count: number;
  period?: string;
}

interface BrandData {
  brand_id: string;
  brand_name: string;
  total_quantity: number;
  total_amount: number;
  routes: RouteData[];
  expanded: boolean;
  period?: string;
}

interface Branch {
  id: string;
  branch_name: string;
}

export default function BrandRouteInsights() {
  const [brandData, setBrandData] = useState<BrandData[]>([]);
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
    fetchBrandRouteData();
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

  const fetchBrandRouteData = async () => {
    setLoading(true);
    try {
      console.log('Fetching brand-route data with viewType:', viewType);

      if (viewType === 'quarterly') {
        await fetchQuarterlyData();
      } else if (viewType === 'monthly') {
        await fetchMonthlyData();
      } else {
        await fetchSummaryData();
      }
    } catch (error) {
      console.error('Error fetching brand-route data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchSummaryData = async () => {
    try {
      console.log('=== SUMMARY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter, dateFrom, dateTo });

      let query = supabase
        .from('sales_inv_hdr_tbl')
        .select(`
          id,
          invoice_date,
          branch_id,
          customer_id
        `);

      if (branchFilter !== 'all') {
        console.log('Applying branch filter:', branchFilter);
        query = query.eq('branch_id', branchFilter);
      }

      if (dateFrom) {
        console.log('Applying date from filter:', dateFrom);
        query = query.gte('invoice_date', dateFrom);
      }

      if (dateTo) {
        console.log('Applying date to filter:', dateTo);
        query = query.lte('invoice_date', dateTo);
      }

      const { data: invoices, error: invoicesError } = await query;

      if (invoicesError) {
        console.error('❌ Error fetching invoices:', invoicesError);
        console.error('Error details:', JSON.stringify(invoicesError, null, 2));
        return;
      }

      console.log('✓ Fetched invoices:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ No invoices found with current filters');
        console.log('Check: 1) Data exists in sales_inv_hdr_tbl, 2) Branch filter is correct, 3) Date range contains data');
        setBrandData([]);
        return;
      }

      const invoiceIds = invoices.map(inv => inv.id);
      console.log('Invoice IDs to fetch details for:', invoiceIds.length);

      const { data: invoiceDetails, error: detailsError } = await supabase
        .from('sales_inv_dtl_tbl')
        .select(`
          invoice_id,
          quantity,
          line_total,
          brand_id
        `)
        .in('invoice_id', invoiceIds);

      if (detailsError) {
        console.error('❌ Error fetching invoice details:', detailsError);
        console.error('Error details:', JSON.stringify(detailsError, null, 2));
        return;
      }

      console.log('✓ Fetched invoice details:', invoiceDetails?.length);

      if (!invoiceDetails || invoiceDetails.length === 0) {
        console.warn('⚠️ No invoice details found');
        setBrandData([]);
        return;
      }

      const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));
      const brandIds = [...new Set(invoiceDetails.map(d => d.brand_id).filter(Boolean))];
      console.log('Unique brands in details:', brandIds.length);

      const { data: brands, error: brandsError } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds)
        .eq('is_active', true);

      if (brandsError) {
        console.error('❌ Error fetching brands:', brandsError);
        return;
      }

      console.log('✓ Fetched brands:', brands?.length);

      const brandMap = new Map(brands?.map(b => [b.id, b.brand_name]) || []);

      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      console.log('Unique customers in invoices:', customerIds.length);

      const { data: allMappings, error: mappingError } = await supabase
        .from('route_customer_mapping_tbl')
        .select('customer_id, route_id')
        .eq('is_active', true);

      if (mappingError) {
        console.error('❌ Error fetching customer-route mappings:', mappingError);
        return;
      }

      console.log('✓ Fetched all active route mappings:', allMappings?.length);

      if (!allMappings || allMappings.length === 0) {
        console.warn('⚠️ No route mappings found');
        setBrandData([]);
        return;
      }

      const customerIdSet = new Set(customerIds);
      const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
      console.log('Filtered mappings for invoice customers:', customerMappings.length);

      if (customerMappings.length === 0) {
        console.warn('⚠️ None of the invoice customers are mapped to routes');
        setBrandData([]);
        return;
      }

      const customerToRouteMap = new Map<string, string>();
      customerMappings.forEach((mapping: any) => {
        customerToRouteMap.set(mapping.customer_id, mapping.route_id);
      });
      console.log('Customer-to-Route map created:', customerToRouteMap.size, 'mappings');

      const routeIds = [...new Set(customerMappings.map(m => m.route_id).filter(Boolean))];
      console.log('Unique routes from mappings:', routeIds.length);

      const { data: routes, error: routesError } = await supabase
        .from('route_master_tbl')
        .select('id, route_name, route_code')
        .in('id', routeIds)
        .eq('is_active', true);

      if (routesError) {
        console.error('❌ Error fetching routes:', routesError);
        return;
      }

      console.log('✓ Fetched routes:', routes?.length);

      const routesMap = new Map(routes?.map(r => [r.id, r]) || []);

      const brandDataMap = new Map<string, any>();
      console.log('Processing invoice details for aggregation...');
      let processedCount = 0;
      let skippedNoInvoice = 0;
      let skippedNoCustomer = 0;
      let skippedNoRoute = 0;
      let skippedNoBrand = 0;

      invoiceDetails.forEach((detail: any) => {
        const invoice = invoiceMap.get(detail.invoice_id);
        if (!invoice) {
          skippedNoInvoice++;
          return;
        }

        if (!invoice.customer_id) {
          skippedNoCustomer++;
          return;
        }

        const routeId = customerToRouteMap.get(invoice.customer_id);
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

        if (!brandDataMap.has(brandId)) {
          brandDataMap.set(brandId, {
            brand_id: brandId,
            brand_name: brandName,
            total_quantity: 0,
            total_amount: 0,
            routes: new Map(),
            expanded: false,
          });
        }

        const brand = brandDataMap.get(brandId);
        brand.total_quantity += Number(detail.quantity) || 0;
        brand.total_amount += Number(detail.line_total) || 0;

        if (!brand.routes.has(routeId)) {
          brand.routes.set(routeId, {
            route_id: routeId,
            route_name: route.route_name,
            route_code: route.route_code,
            total_quantity: 0,
            total_amount: 0,
            invoice_count: 0,
          });
        }

        const routeData = brand.routes.get(routeId);
        routeData.total_quantity += Number(detail.quantity) || 0;
        routeData.total_amount += Number(detail.line_total) || 0;
        routeData.invoice_count++;
        processedCount++;
      });

      console.log('Processed invoice details:', processedCount);
      if (skippedNoInvoice > 0) console.warn('Skipped details - invoice not found:', skippedNoInvoice);
      if (skippedNoCustomer > 0) console.warn('Skipped details - no customer:', skippedNoCustomer);
      if (skippedNoRoute > 0) console.warn('Skipped details - customer not mapped to route:', skippedNoRoute);
      if (skippedNoBrand > 0) console.warn('Skipped details - no brand:', skippedNoBrand);

      const brandsData = Array.from(brandDataMap.values()).map(b => ({
        ...b,
        routes: Array.from(b.routes.values()).sort((a: any, b: any) => b.total_amount - a.total_amount),
      })).sort((a: any, b: any) => b.total_amount - a.total_amount);

      console.log('✅ Summary brand-route data ready:', brandsData.length, 'brands');
      console.log('Sample data:', brandsData[0]);
      setBrandData(brandsData);
    } catch (error) {
      console.error('❌ FATAL ERROR in fetchSummaryData:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    }
  };

  const fetchQuarterlyData = async () => {
    try {
      console.log('=== QUARTERLY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter });
      console.log('Note: Quarterly view ignores date range filters');

      let query = supabase
        .from('sales_inv_hdr_tbl')
        .select(`
          id,
          invoice_date,
          branch_id,
          customer_id
        `);

      if (branchFilter !== 'all') {
        console.log('Applying branch filter:', branchFilter);
        query = query.eq('branch_id', branchFilter);
      }

      const { data: invoices, error: invoicesError } = await query;

      if (invoicesError) {
        console.error('❌ Error fetching invoices:', invoicesError);
        console.error('Error details:', JSON.stringify(invoicesError, null, 2));
        return;
      }

      console.log('✓ Fetched invoices for quarterly:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ No invoices found with current filters');
        console.log('Check: 1) Data exists in sales_inv_hdr_tbl, 2) Branch filter is correct');
        setBrandData([]);
        return;
      }

      const invoiceIds = invoices.map(inv => inv.id);
      console.log('Invoice IDs to fetch details for:', invoiceIds.length);

      const { data: invoiceDetails, error: detailsError } = await supabase
        .from('sales_inv_dtl_tbl')
        .select(`
          invoice_id,
          quantity,
          line_total,
          brand_id
        `)
        .in('invoice_id', invoiceIds);

      if (detailsError) {
        console.error('❌ Error fetching invoice details:', detailsError);
        return;
      }

      console.log('✓ Fetched invoice details:', invoiceDetails?.length);

      if (!invoiceDetails || invoiceDetails.length === 0) {
        console.warn('⚠️ No invoice details found');
        setBrandData([]);
        return;
      }

      const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));
      const brandIds = [...new Set(invoiceDetails.map(d => d.brand_id).filter(Boolean))];
      console.log('Unique brands in details:', brandIds.length);

      const { data: brands, error: brandsError } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds)
        .eq('is_active', true);

      if (brandsError) {
        console.error('❌ Error fetching brands:', brandsError);
        return;
      }

      console.log('✓ Fetched brands:', brands?.length);

      const brandMap = new Map(brands?.map(b => [b.id, b.brand_name]) || []);

      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      console.log('Unique customers in invoices:', customerIds.length);

      const { data: allMappings, error: mappingError } = await supabase
        .from('route_customer_mapping_tbl')
        .select('customer_id, route_id')
        .eq('is_active', true);

      if (mappingError) {
        console.error('❌ Error fetching customer-route mappings:', mappingError);
        return;
      }

      console.log('✓ Fetched all active route mappings:', allMappings?.length);

      if (!allMappings || allMappings.length === 0) {
        console.warn('⚠️ No route mappings found');
        setBrandData([]);
        return;
      }

      const customerIdSet = new Set(customerIds);
      const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
      console.log('Filtered mappings for invoice customers:', customerMappings.length);

      if (customerMappings.length === 0) {
        console.warn('⚠️ None of the invoice customers are mapped to routes');
        setBrandData([]);
        return;
      }

      const customerToRouteMap = new Map<string, string>();
      customerMappings.forEach((mapping: any) => {
        customerToRouteMap.set(mapping.customer_id, mapping.route_id);
      });
      console.log('Customer-to-Route map created:', customerToRouteMap.size, 'mappings');

      const routeIds = [...new Set(customerMappings.map(m => m.route_id).filter(Boolean))];
      console.log('Unique routes from mappings:', routeIds.length);

      const { data: routes, error: routesError } = await supabase
        .from('route_master_tbl')
        .select('id, route_name, route_code')
        .in('id', routeIds)
        .eq('is_active', true);

      if (routesError) {
        console.error('❌ Error fetching routes:', routesError);
        return;
      }

      console.log('✓ Fetched routes:', routes?.length);

      const routesMap = new Map(routes?.map(r => [r.id, r]) || []);

      const quarterMap = new Map<string, any>();
      console.log('Processing invoice details by quarter...');
      let processedCount = 0;
      let skippedNoInvoice = 0;
      let skippedNoDate = 0;
      let skippedNoCustomer = 0;
      let skippedNoRoute = 0;
      let skippedNoBrand = 0;

      invoiceDetails.forEach((detail: any) => {
        const invoice = invoiceMap.get(detail.invoice_id);
        if (!invoice) {
          skippedNoInvoice++;
          return;
        }

        if (!invoice.invoice_date) {
          skippedNoDate++;
          return;
        }

        if (!invoice.customer_id) {
          skippedNoCustomer++;
          return;
        }

        const routeId = customerToRouteMap.get(invoice.customer_id);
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

        const invoiceDate = new Date(invoice.invoice_date);
        const quarter = getFinancialQuarter(invoiceDate);
        const year = invoiceDate.getMonth() >= 3 ? invoiceDate.getFullYear() : invoiceDate.getFullYear() - 1;
        const period = `FY ${year}-${(year + 1).toString().slice(-2)} ${quarter}`;
        const key = `${brandId}_${routeId}_${year}_${quarter}`;

        if (!quarterMap.has(key)) {
          quarterMap.set(key, {
            brand_id: brandId,
            brand_name: brandName,
            route_id: routeId,
            route_name: route.route_name,
            route_code: route.route_code,
            period: period,
            quarter: quarter,
            year: year,
            total_quantity: 0,
            total_amount: 0,
            invoice_count: 0,
          });
        }

        const record = quarterMap.get(key);
        record.total_quantity += Number(detail.quantity) || 0;
        record.total_amount += Number(detail.line_total) || 0;
        record.invoice_count++;
        processedCount++;
      });

      console.log('Processed invoice details:', processedCount);
      if (skippedNoInvoice > 0) console.warn('Skipped details - invoice not found:', skippedNoInvoice);
      if (skippedNoDate > 0) console.warn('Skipped details - no invoice date:', skippedNoDate);
      if (skippedNoCustomer > 0) console.warn('Skipped details - no customer:', skippedNoCustomer);
      if (skippedNoRoute > 0) console.warn('Skipped details - customer not mapped:', skippedNoRoute);
      if (skippedNoBrand > 0) console.warn('Skipped details - no brand:', skippedNoBrand);
      console.log('Unique brand-route-quarter combinations:', quarterMap.size);

      const brandDataMap = new Map<string, any>();
      quarterMap.forEach((record) => {
        const brandKey = `${record.brand_id}_${record.period}`;

        if (!brandDataMap.has(brandKey)) {
          brandDataMap.set(brandKey, {
            brand_id: record.brand_id,
            brand_name: record.brand_name,
            period: record.period,
            quarter: record.quarter,
            year: record.year,
            total_quantity: 0,
            total_amount: 0,
            routes: [],
            expanded: false,
          });
        }

        const brand = brandDataMap.get(brandKey);
        brand.total_quantity += record.total_quantity;
        brand.total_amount += record.total_amount;
        brand.routes.push({
          route_id: record.route_id,
          route_name: record.route_name,
          route_code: record.route_code,
          period: record.period,
          total_quantity: record.total_quantity,
          total_amount: record.total_amount,
          invoice_count: record.invoice_count,
        });
      });

      const brandsData = Array.from(brandDataMap.values())
        .map(b => ({
          ...b,
          routes: b.routes.sort((a: any, b: any) => b.total_amount - a.total_amount),
        }))
        .sort((a, b) => {
          if (a.brand_name !== b.brand_name) return a.brand_name.localeCompare(b.brand_name);
          if (a.year !== b.year) return a.year - b.year;
          const quarterOrder = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
          return quarterOrder[a.quarter as keyof typeof quarterOrder] - quarterOrder[b.quarter as keyof typeof quarterOrder];
        });

      console.log('✅ Quarterly brand-route data ready:', brandsData.length, 'brand-quarter records');
      console.log('Sample data:', brandsData[0]);
      setBrandData(brandsData);
    } catch (error) {
      console.error('❌ FATAL ERROR in fetchQuarterlyData:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    }
  };

  const fetchMonthlyData = async () => {
    try {
      console.log('=== MONTHLY VIEW: Starting data fetch ===');
      console.log('Filters:', { branchFilter, dateFrom, dateTo });

      let query = supabase
        .from('sales_inv_hdr_tbl')
        .select(`
          id,
          invoice_date,
          branch_id,
          customer_id
        `);

      if (branchFilter !== 'all') {
        console.log('Applying branch filter:', branchFilter);
        query = query.eq('branch_id', branchFilter);
      }

      if (dateFrom) {
        console.log('Applying date from filter:', dateFrom);
        query = query.gte('invoice_date', dateFrom);
      }

      if (dateTo) {
        console.log('Applying date to filter:', dateTo);
        query = query.lte('invoice_date', dateTo);
      }

      const { data: invoices, error: invoicesError } = await query;

      if (invoicesError) {
        console.error('❌ Error fetching invoices:', invoicesError);
        console.error('Error details:', JSON.stringify(invoicesError, null, 2));
        return;
      }

      console.log('✓ Fetched invoices for monthly:', invoices?.length);

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ No invoices found with current filters');
        console.log('Check: 1) Data exists in sales_inv_hdr_tbl, 2) Branch filter is correct, 3) Date range contains data');
        setBrandData([]);
        return;
      }

      const invoiceIds = invoices.map(inv => inv.id);
      console.log('Invoice IDs to fetch details for:', invoiceIds.length);

      const { data: invoiceDetails, error: detailsError } = await supabase
        .from('sales_inv_dtl_tbl')
        .select(`
          invoice_id,
          quantity,
          line_total,
          brand_id
        `)
        .in('invoice_id', invoiceIds);

      if (detailsError) {
        console.error('❌ Error fetching invoice details:', detailsError);
        return;
      }

      console.log('✓ Fetched invoice details:', invoiceDetails?.length);

      if (!invoiceDetails || invoiceDetails.length === 0) {
        console.warn('⚠️ No invoice details found');
        setBrandData([]);
        return;
      }

      const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));
      const brandIds = [...new Set(invoiceDetails.map(d => d.brand_id).filter(Boolean))];
      console.log('Unique brands in details:', brandIds.length);

      const { data: brands, error: brandsError } = await supabase
        .from('brand_master_tbl')
        .select('id, brand_name')
        .in('id', brandIds)
        .eq('is_active', true);

      if (brandsError) {
        console.error('❌ Error fetching brands:', brandsError);
        return;
      }

      console.log('✓ Fetched brands:', brands?.length);

      const brandMap = new Map(brands?.map(b => [b.id, b.brand_name]) || []);

      const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
      console.log('Unique customers in invoices:', customerIds.length);

      const { data: allMappings, error: mappingError } = await supabase
        .from('route_customer_mapping_tbl')
        .select('customer_id, route_id')
        .eq('is_active', true);

      if (mappingError) {
        console.error('❌ Error fetching customer-route mappings:', mappingError);
        return;
      }

      console.log('✓ Fetched all active route mappings:', allMappings?.length);

      if (!allMappings || allMappings.length === 0) {
        console.warn('⚠️ No route mappings found');
        setBrandData([]);
        return;
      }

      const customerIdSet = new Set(customerIds);
      const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
      console.log('Filtered mappings for invoice customers:', customerMappings.length);

      if (customerMappings.length === 0) {
        console.warn('⚠️ None of the invoice customers are mapped to routes');
        setBrandData([]);
        return;
      }

      const customerToRouteMap = new Map<string, string>();
      customerMappings.forEach((mapping: any) => {
        customerToRouteMap.set(mapping.customer_id, mapping.route_id);
      });
      console.log('Customer-to-Route map created:', customerToRouteMap.size, 'mappings');

      const routeIds = [...new Set(customerMappings.map(m => m.route_id).filter(Boolean))];
      console.log('Unique routes from mappings:', routeIds.length);

      const { data: routes, error: routesError } = await supabase
        .from('route_master_tbl')
        .select('id, route_name, route_code')
        .in('id', routeIds)
        .eq('is_active', true);

      if (routesError) {
        console.error('❌ Error fetching routes:', routesError);
        return;
      }

      console.log('✓ Fetched routes:', routes?.length);

      const routesMap = new Map(routes?.map(r => [r.id, r]) || []);

      const monthMap = new Map<string, any>();
      console.log('Processing invoice details by month...');
      let processedCount = 0;
      let skippedNoInvoice = 0;
      let skippedNoDate = 0;
      let skippedNoCustomer = 0;
      let skippedNoRoute = 0;
      let skippedNoBrand = 0;

      invoiceDetails.forEach((detail: any) => {
        const invoice = invoiceMap.get(detail.invoice_id);
        if (!invoice) {
          skippedNoInvoice++;
          return;
        }

        if (!invoice.invoice_date) {
          skippedNoDate++;
          return;
        }

        if (!invoice.customer_id) {
          skippedNoCustomer++;
          return;
        }

        const routeId = customerToRouteMap.get(invoice.customer_id);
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

        const invoiceDate = new Date(invoice.invoice_date);
        const yearMonth = `${invoiceDate.getFullYear()}-${String(invoiceDate.getMonth() + 1).padStart(2, '0')}`;
        const key = `${brandId}_${routeId}_${yearMonth}`;

        if (!monthMap.has(key)) {
          monthMap.set(key, {
            brand_id: brandId,
            brand_name: brandName,
            route_id: routeId,
            route_name: route.route_name,
            route_code: route.route_code,
            period: yearMonth,
            total_quantity: 0,
            total_amount: 0,
            invoice_count: 0,
          });
        }

        const record = monthMap.get(key);
        record.total_quantity += Number(detail.quantity) || 0;
        record.total_amount += Number(detail.line_total) || 0;
        record.invoice_count++;
        processedCount++;
      });

      console.log('Processed invoice details:', processedCount);
      if (skippedNoInvoice > 0) console.warn('Skipped details - invoice not found:', skippedNoInvoice);
      if (skippedNoDate > 0) console.warn('Skipped details - no invoice date:', skippedNoDate);
      if (skippedNoCustomer > 0) console.warn('Skipped details - no customer:', skippedNoCustomer);
      if (skippedNoRoute > 0) console.warn('Skipped details - customer not mapped:', skippedNoRoute);
      if (skippedNoBrand > 0) console.warn('Skipped details - no brand:', skippedNoBrand);
      console.log('Unique brand-route-month combinations:', monthMap.size);

      const brandDataMap = new Map<string, any>();
      monthMap.forEach((record) => {
        const brandKey = `${record.brand_id}_${record.period}`;

        if (!brandDataMap.has(brandKey)) {
          brandDataMap.set(brandKey, {
            brand_id: record.brand_id,
            brand_name: record.brand_name,
            period: record.period,
            total_quantity: 0,
            total_amount: 0,
            routes: [],
            expanded: false,
          });
        }

        const brand = brandDataMap.get(brandKey);
        brand.total_quantity += record.total_quantity;
        brand.total_amount += record.total_amount;
        brand.routes.push({
          route_id: record.route_id,
          route_name: record.route_name,
          route_code: record.route_code,
          period: record.period,
          total_quantity: record.total_quantity,
          total_amount: record.total_amount,
          invoice_count: record.invoice_count,
        });
      });

      const brandsData = Array.from(brandDataMap.values())
        .map(b => ({
          ...b,
          routes: b.routes.sort((a: any, b: any) => b.total_amount - a.total_amount),
        }))
        .sort((a, b) => {
          if (a.brand_name !== b.brand_name) return a.brand_name.localeCompare(b.brand_name);
          return a.period.localeCompare(b.period);
        });

      console.log('✅ Monthly brand-route data ready:', brandsData.length, 'brand-month records');
      console.log('Sample data:', brandsData[0]);
      setBrandData(brandsData);
    } catch (error) {
      console.error('❌ FATAL ERROR in fetchMonthlyData:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    }
  };

  const getFilteredBrands = () => {
    let filtered = [...brandData];

    if (brandSearch.trim()) {
      const searchLower = brandSearch.toLowerCase();
      filtered = filtered.filter(brand =>
        brand.brand_name.toLowerCase().includes(searchLower)
      );
    }

    if (routeSearch.trim()) {
      const searchLower = routeSearch.toLowerCase();
      filtered = filtered.map(brand => ({
        ...brand,
        routes: brand.routes.filter(route =>
          route.route_name.toLowerCase().includes(searchLower) ||
          route.route_code.toLowerCase().includes(searchLower)
        ),
      })).filter(brand => brand.routes.length > 0);
    }

    return filtered;
  };

  const displayedBrands = getFilteredBrands();

  const toggleBrand = (brandId: string, period?: string) => {
    const key = period ? `${brandId}_${period}` : brandId;
    setBrandData(prev =>
      prev.map(brand => {
        const brandKey = brand.period ? `${brand.brand_id}_${brand.period}` : brand.brand_id;
        return brandKey === key
          ? { ...brand, expanded: !brand.expanded }
          : brand;
      })
    );
  };

  const exportToCSV = () => {
    console.log('=== CSV EXPORT: Starting export ===');
    console.log('View type:', viewType);
    console.log('Exporting brand-route data - Total brands:', displayedBrands.length);

    const lines: string[] = [];

    if (viewType === 'summary') {
      lines.push('Brand,Route Code,Route Name,Quantity,Amount,Invoices');
    } else {
      lines.push('Brand,Period,Route Code,Route Name,Quantity,Amount,Invoices');
    }

    displayedBrands.forEach(brand => {
      brand.routes.forEach(route => {
        const row = [
          brand.brand_name,
          ...(viewType !== 'summary' ? [brand.period || ''] : []),
          route.route_code,
          route.route_name,
          route.total_quantity,
          route.total_amount.toFixed(2),
          route.invoice_count,
        ];
        lines.push(row.join(','));
      });
    });

    const csvContent = lines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const filename = `brand_route_insights_${viewType}_${new Date().toISOString().split('T')[0]}.csv`;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);

    console.log('✅ CSV exported successfully:', filename);
    console.log('Total lines exported:', lines.length - 1, '(excluding header)');
  };

  const totals = {
    totalBrands: displayedBrands.length,
    totalQuantity: displayedBrands.reduce((sum, b) => sum + b.total_quantity, 0),
    totalAmount: displayedBrands.reduce((sum, b) => sum + b.total_amount, 0),
    totalRoutes: new Set(displayedBrands.flatMap(b => b.routes.map(r => r.route_id))).size,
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
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Brand-Route Insights</h1>
          <p className="text-slate-600">Brand performance analysis across delivery routes</p>
        </div>
        <button
          onClick={exportToCSV}
          disabled={displayedBrands.length === 0}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition disabled:bg-slate-400 disabled:cursor-not-allowed"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-blue-100 text-sm">Total Brands</p>
            <Award className="w-5 h-5 text-blue-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalBrands}</p>
        </div>

        <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-green-100 text-sm">Active Routes</p>
            <MapPin className="w-5 h-5 text-green-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalRoutes}</p>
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
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-4">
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
                  setBrandData([]);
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
                value={brandSearch}
                onChange={(e) => setBrandSearch(e.target.value)}
                placeholder="Search brands..."
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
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
            {displayedBrands.map((brand, idx) => {
              const brandKey = brand.period ? `${brand.brand_id}_${brand.period}` : brand.brand_id;
              return (
                <div key={`${brandKey}_${idx}`} className="border border-slate-200 rounded-lg overflow-hidden">
                  <div
                    onClick={() => toggleBrand(brand.brand_id, brand.period)}
                    className="flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3">
                      {brand.expanded ? (
                        <ChevronDown className="w-5 h-5 text-slate-600" />
                      ) : (
                        <ChevronRight className="w-5 h-5 text-slate-600" />
                      )}
                      <Award className="w-5 h-5 text-blue-600" />
                      <div>
                        <h3 className="font-semibold text-slate-800">{brand.brand_name}</h3>
                        <div className="flex items-center gap-2">
                          {viewType !== 'summary' && brand.period && (
                            <span className="text-xs font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                              {brand.period}
                            </span>
                          )}
                          <p className="text-xs text-slate-500">{brand.routes.length} routes</p>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-6">
                      <div className="text-right">
                        <p className="text-sm text-slate-600">Quantity</p>
                        <p className="font-semibold text-slate-800">{brand.total_quantity.toLocaleString()}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-slate-600">Revenue</p>
                        <p className="font-semibold text-slate-800">
                          ₹{brand.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </p>
                      </div>
                    </div>
                  </div>

                  {brand.expanded && (
                    <div className="bg-white p-4">
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-slate-200">
                            <th className="text-left py-2 px-3 text-sm font-semibold text-slate-700">Route Code</th>
                            <th className="text-left py-2 px-3 text-sm font-semibold text-slate-700">Route Name</th>
                            {viewType !== 'summary' && (
                              <th className="text-left py-2 px-3 text-sm font-semibold text-slate-700">Period</th>
                            )}
                            <th className="text-right py-2 px-3 text-sm font-semibold text-slate-700">Quantity</th>
                            <th className="text-right py-2 px-3 text-sm font-semibold text-slate-700">Revenue</th>
                            <th className="text-right py-2 px-3 text-sm font-semibold text-slate-700">Invoices</th>
                          </tr>
                        </thead>
                        <tbody>
                          {brand.routes.map((route, ridx) => (
                            <tr key={`${route.route_id}_${route.period || ''}_${ridx}`} className="border-b border-slate-100">
                              <td className="py-2 px-3 text-sm font-mono text-slate-600">{route.route_code}</td>
                              <td className="py-2 px-3 text-sm text-slate-600">{route.route_name}</td>
                              {viewType !== 'summary' && (
                                <td className="py-2 px-3 text-sm text-slate-600 font-medium">{route.period}</td>
                              )}
                              <td className="py-2 px-3 text-sm text-right text-slate-600">
                                {route.total_quantity.toLocaleString()}
                              </td>
                              <td className="py-2 px-3 text-sm text-right font-medium text-slate-700">
                                ₹{route.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2 px-3 text-sm text-right text-slate-600">{route.invoice_count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}

            {displayedBrands.length === 0 && (
              <div className="text-center py-12 text-slate-500">
                <p className="text-lg font-medium">
                  {brandSearch || routeSearch ? 'No data matches your search' : 'No brand data found'}
                </p>
                <p className="text-sm mt-1">
                  {brandSearch || routeSearch ? 'Try different search terms' : 'Click Load Data to fetch brand-route insights'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
