import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Calendar, Download, Filter, MapPin, TrendingUp, ChevronRight, ChevronDown, Search, BarChart3 } from 'lucide-react';

type ViewType = 'summary' | 'quarterly' | 'monthly';

interface RouteSales {
  route_id: string;
  route_name: string;
  route_code: string;
  total_invoices: number;
  total_sales: number;
  total_discount: number;
  total_tax: number;
  net_sales: number;
  customer_count: number;
  period?: string;
}

interface RouteCustomerDetail {
  customer_name: string;
  customer_code: string;
  invoice_count: number;
  total_amount: number;
  net_amount: number;
}

interface Branch {
  id: string;
  branch_name: string;
}

export default function RouteWiseSales() {
  const [filteredSales, setFilteredSales] = useState<RouteSales[]>([]);
  const [loading, setLoading] = useState(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [routeSearch, setRouteSearch] = useState('');
  const [viewType, setViewType] = useState<ViewType>('summary');

  const [expandedRoute, setExpandedRoute] = useState<string | null>(null);
  const [routeDetails, setRouteDetails] = useState<{ [key: string]: RouteCustomerDetail[] }>({});

  useEffect(() => {
    fetchBranches();
  }, []);

  const handleLoadData = () => {
    console.log('Loading data with view type:', viewType);
    fetchRouteSales();
    setRouteDetails({});
    setExpandedRoute(null);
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

  const fetchRouteSales = async () => {
    setLoading(true);
    try {
      console.log('Fetching route sales with viewType:', viewType);

      if (viewType === 'quarterly') {
        await fetchQuarterlyData();
      } else if (viewType === 'monthly') {
        await fetchMonthlyData();
      } else {
        await fetchSummaryData();
      }
    } catch (error) {
      console.error('Error fetching route sales:', error);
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
          total_amount,
          discount_amount,
          tax_amount,
          net_amount,
          customer_id,
          invoice_date,
          branch_id,
          route_id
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
        setFilteredSales([]);
        return;
      }

      if (invoices && invoices.length > 0) {
        const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
        console.log('Unique customers in invoices:', customerIds.length);

        const { data: allMappings, error: mappingError } = await supabase
          .from('route_customer_mapping_tbl')
          .select('customer_id, route_id')
          .eq('is_active', true);

        if (mappingError) {
          console.error('❌ Error fetching customer-route mappings:', mappingError);
          console.error('Error details:', JSON.stringify(mappingError, null, 2));
          return;
        }

        console.log('✓ Fetched all active route mappings:', allMappings?.length);

        if (!allMappings || allMappings.length === 0) {
          console.warn('⚠️ No route mappings found. Check route_customer_mapping_tbl');
          setFilteredSales([]);
          return;
        }

        const customerIdSet = new Set(customerIds);
        const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
        console.log('Filtered mappings for invoice customers:', customerMappings.length);

        if (customerMappings.length === 0) {
          console.warn('⚠️ None of the invoice customers are mapped to routes');
          setFilteredSales([]);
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
          console.error('Error details:', JSON.stringify(routesError, null, 2));
          return;
        }

        console.log('✓ Fetched routes:', routes?.length);

        if (!routes || routes.length === 0) {
          console.warn('⚠️ No active routes found');
          setFilteredSales([]);
          return;
        }

        const routeMap = new Map<string, any>();

        routes?.forEach((route: any) => {
          routeMap.set(route.id, {
            route_id: route.id,
            route_name: route.route_name,
            route_code: route.route_code,
            total_invoices: 0,
            total_sales: 0,
            total_discount: 0,
            total_tax: 0,
            net_sales: 0,
            customers: new Set(),
          });
        });

        console.log('Processing invoices for aggregation...');
        let processedCount = 0;
        let skippedNoMapping = 0;
        let skippedNoRoute = 0;

        invoices.forEach((inv: any) => {
          if (!inv.customer_id) {
            skippedNoMapping++;
            return;
          }

          const routeId = customerToRouteMap.get(inv.customer_id);
          if (!routeId) {
            skippedNoMapping++;
            return;
          }

          const route = routeMap.get(routeId);
          if (!route) {
            skippedNoRoute++;
            return;
          }

          route.total_invoices++;
          route.total_sales += inv.total_amount || 0;
          route.total_discount += inv.discount_amount || 0;
          route.total_tax += inv.tax_amount || 0;
          route.net_sales += inv.net_amount || 0;
          route.customers.add(inv.customer_id);
          processedCount++;
        });

        console.log('Processed invoices:', processedCount);
        if (skippedNoMapping > 0) {
          console.warn('Skipped invoices - customer not mapped to route:', skippedNoMapping);
        }
        if (skippedNoRoute > 0) {
          console.warn('Skipped invoices - route not found:', skippedNoRoute);
        }

        const salesData = Array.from(routeMap.values()).map(r => ({
          ...r,
          customer_count: r.customers.size,
        }));

        console.log('✅ Summary sales data ready:', salesData.length, 'routes');
        console.log('Sample data:', salesData[0]);
        setFilteredSales(salesData);
      } else {
        console.warn('⚠️ No data to process');
        setFilteredSales([]);
      }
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
          total_amount,
          discount_amount,
          tax_amount,
          net_amount,
          customer_id,
          invoice_date,
          branch_id,
          route_id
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
        setFilteredSales([]);
        return;
      }

      if (invoices && invoices.length > 0) {
        const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
        console.log('Unique customers in invoices:', customerIds.length);

        const { data: allMappings, error: mappingError } = await supabase
          .from('route_customer_mapping_tbl')
          .select('customer_id, route_id')
          .eq('is_active', true);

        if (mappingError) {
          console.error('❌ Error fetching customer-route mappings:', mappingError);
          console.error('Error details:', JSON.stringify(mappingError, null, 2));
          return;
        }

        console.log('✓ Fetched all active route mappings:', allMappings?.length);

        if (!allMappings || allMappings.length === 0) {
          console.warn('⚠️ No route mappings found');
          setFilteredSales([]);
          return;
        }

        const customerIdSet = new Set(customerIds);
        const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
        console.log('Filtered mappings for invoice customers:', customerMappings.length);

        if (customerMappings.length === 0) {
          console.warn('⚠️ None of the invoice customers are mapped to routes');
          setFilteredSales([]);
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
          console.error('Error details:', JSON.stringify(routesError, null, 2));
          return;
        }

        console.log('✓ Fetched routes:', routes?.length);

        if (!routes || routes.length === 0) {
          console.warn('⚠️ No active routes found');
          setFilteredSales([]);
          return;
        }

        const routesMap = new Map(routes.map((r: any) => [r.id, r]));

        const quarterMap = new Map<string, any>();
        console.log('Processing invoices by quarter...');
        let processedCount = 0;
        let skippedNoMapping = 0;
        let skippedNoDate = 0;

        invoices.forEach((inv: any) => {
          if (!inv.customer_id) {
            skippedNoMapping++;
            return;
          }

          if (!inv.invoice_date) {
            skippedNoDate++;
            return;
          }

          const routeId = customerToRouteMap.get(inv.customer_id);
          if (!routeId) {
            skippedNoMapping++;
            return;
          }

          const route = routesMap.get(routeId);
          if (!route) return;

          const invoiceDate = new Date(inv.invoice_date);
          const quarter = getFinancialQuarter(invoiceDate);
          const year = invoiceDate.getMonth() >= 3 ? invoiceDate.getFullYear() : invoiceDate.getFullYear() - 1;
          const key = `${route.id}_${year}_${quarter}`;

          if (!quarterMap.has(key)) {
            quarterMap.set(key, {
              route_id: route.id,
              route_name: route.route_name,
              route_code: route.route_code,
              period: `FY ${year}-${(year + 1).toString().slice(-2)} ${quarter}`,
              quarter: quarter,
              year: year,
              total_invoices: 0,
              total_sales: 0,
              total_discount: 0,
              total_tax: 0,
              net_sales: 0,
              customers: new Set(),
            });
          }

          const record = quarterMap.get(key);
          record.total_invoices++;
          record.total_sales += inv.total_amount || 0;
          record.total_discount += inv.discount_amount || 0;
          record.total_tax += inv.tax_amount || 0;
          record.net_sales += inv.net_amount || 0;
          record.customers.add(inv.customer_id);
          processedCount++;
        });

        console.log('Processed invoices:', processedCount);
        if (skippedNoMapping > 0) console.warn('Skipped invoices - customer not mapped:', skippedNoMapping);
        if (skippedNoDate > 0) console.warn('Skipped invoices without invoice_date:', skippedNoDate);
        console.log('Unique route-quarter combinations:', quarterMap.size);

        const salesData = Array.from(quarterMap.values())
          .map(r => ({
            ...r,
            customer_count: r.customers.size,
          }))
          .sort((a, b) => {
            if (a.route_code !== b.route_code) return a.route_code.localeCompare(b.route_code);
            if (a.year !== b.year) return a.year - b.year;
            const quarterOrder = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
            return quarterOrder[a.quarter as keyof typeof quarterOrder] - quarterOrder[b.quarter as keyof typeof quarterOrder];
          });

        console.log('✅ Quarterly sales data ready:', salesData.length, 'records');
        console.log('Sample data:', salesData[0]);
        setFilteredSales(salesData);
      } else {
        console.warn('⚠️ No data to process');
        setFilteredSales([]);
      }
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
          total_amount,
          discount_amount,
          tax_amount,
          net_amount,
          customer_id,
          invoice_date,
          branch_id,
          route_id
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
        setFilteredSales([]);
        return;
      }

      if (invoices && invoices.length > 0) {
        const customerIds = [...new Set(invoices.map(inv => inv.customer_id).filter(Boolean))];
        console.log('Unique customers in invoices:', customerIds.length);

        const { data: allMappings, error: mappingError } = await supabase
          .from('route_customer_mapping_tbl')
          .select('customer_id, route_id')
          .eq('is_active', true);

        if (mappingError) {
          console.error('❌ Error fetching customer-route mappings:', mappingError);
          console.error('Error details:', JSON.stringify(mappingError, null, 2));
          return;
        }

        console.log('✓ Fetched all active route mappings:', allMappings?.length);

        if (!allMappings || allMappings.length === 0) {
          console.warn('⚠️ No route mappings found');
          setFilteredSales([]);
          return;
        }

        const customerIdSet = new Set(customerIds);
        const customerMappings = allMappings.filter(m => customerIdSet.has(m.customer_id));
        console.log('Filtered mappings for invoice customers:', customerMappings.length);

        if (customerMappings.length === 0) {
          console.warn('⚠️ None of the invoice customers are mapped to routes');
          setFilteredSales([]);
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
          console.error('Error details:', JSON.stringify(routesError, null, 2));
          return;
        }

        console.log('✓ Fetched routes:', routes?.length);

        if (!routes || routes.length === 0) {
          console.warn('⚠️ No active routes found');
          setFilteredSales([]);
          return;
        }

        const routesMap = new Map(routes.map((r: any) => [r.id, r]));

        const monthMap = new Map<string, any>();
        console.log('Processing invoices by month...');
        let processedCount = 0;
        let skippedNoMapping = 0;
        let skippedNoDate = 0;

        invoices.forEach((inv: any) => {
          if (!inv.customer_id) {
            skippedNoMapping++;
            return;
          }

          if (!inv.invoice_date) {
            skippedNoDate++;
            return;
          }

          const routeId = customerToRouteMap.get(inv.customer_id);
          if (!routeId) {
            skippedNoMapping++;
            return;
          }

          const route = routesMap.get(routeId);
          if (!route) return;

          const invoiceDate = new Date(inv.invoice_date);
          const yearMonth = `${invoiceDate.getFullYear()}-${String(invoiceDate.getMonth() + 1).padStart(2, '0')}`;
          const key = `${route.id}_${yearMonth}`;

          if (!monthMap.has(key)) {
            monthMap.set(key, {
              route_id: route.id,
              route_name: route.route_name,
              route_code: route.route_code,
              period: yearMonth,
              total_invoices: 0,
              total_sales: 0,
              total_discount: 0,
              total_tax: 0,
              net_sales: 0,
              customers: new Set(),
            });
          }

          const record = monthMap.get(key);
          record.total_invoices++;
          record.total_sales += inv.total_amount || 0;
          record.total_discount += inv.discount_amount || 0;
          record.total_tax += inv.tax_amount || 0;
          record.net_sales += inv.net_amount || 0;
          record.customers.add(inv.customer_id);
          processedCount++;
        });

        console.log('Processed invoices:', processedCount);
        if (skippedNoMapping > 0) console.warn('Skipped invoices - customer not mapped:', skippedNoMapping);
        if (skippedNoDate > 0) console.warn('Skipped invoices without invoice_date:', skippedNoDate);
        console.log('Unique route-month combinations:', monthMap.size);

        const salesData = Array.from(monthMap.values())
          .map(r => ({
            ...r,
            customer_count: r.customers.size,
          }))
          .sort((a, b) => {
            if (a.route_code !== b.route_code) return a.route_code.localeCompare(b.route_code);
            return a.period.localeCompare(b.period);
          });

        console.log('✅ Monthly sales data ready:', salesData.length, 'records');
        console.log('Sample data:', salesData[0]);
        setFilteredSales(salesData);
      } else {
        console.warn('⚠️ No data to process');
        setFilteredSales([]);
      }
    } catch (error) {
      console.error('❌ FATAL ERROR in fetchMonthlyData:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    }
  };

  const fetchRouteDetails = async (routeId: string, period?: string) => {
    try {
      console.log('=== ROUTE DETAILS: Fetching for route:', routeId, 'period:', period);

      const { data: routeCustomers, error: mappingError } = await supabase
        .from('route_customer_mapping_tbl')
        .select('customer_id')
        .eq('route_id', routeId)
        .eq('is_active', true);

      if (mappingError) {
        console.error('❌ Error fetching route customers:', mappingError);
        return;
      }

      if (!routeCustomers || routeCustomers.length === 0) {
        console.warn('⚠️ No customers found for route:', routeId);
        const key = period ? `${routeId}_${period}` : routeId;
        setRouteDetails(prev => ({ ...prev, [key]: [] }));
        return;
      }

      const customerIds = routeCustomers.map(rc => rc.customer_id);
      console.log('✓ Found customers for route:', customerIds.length);

      let query = supabase
        .from('sales_inv_hdr_tbl')
        .select(`
          net_amount,
          total_amount,
          customer_id,
          invoice_date,
          customer_master_tbl!sales_inv_hdr_tbl_customer_id_fkey (customer_name, customer_code)
        `)
        .in('customer_id', customerIds);

      if (branchFilter !== 'all') {
        query = query.eq('branch_id', branchFilter);
      }

      if (viewType === 'summary') {
        if (dateFrom) query = query.gte('invoice_date', dateFrom);
        if (dateTo) query = query.lte('invoice_date', dateTo);
      } else if (viewType === 'monthly' && period) {
        const [year, month] = period.split('-');
        const startDate = `${year}-${month}-01`;
        const endDate = new Date(parseInt(year), parseInt(month), 0).toISOString().split('T')[0];
        query = query.gte('invoice_date', startDate).lte('invoice_date', endDate);
      } else if (viewType === 'quarterly' && period) {
        const quarterMatch = period.match(/FY (\d{4})-\d{2} (Q\d)/);
        if (quarterMatch) {
          const year = parseInt(quarterMatch[1]);
          const quarter = quarterMatch[2];

          let startMonth, endMonth;
          if (quarter === 'Q1') { startMonth = 4; endMonth = 6; }
          else if (quarter === 'Q2') { startMonth = 7; endMonth = 9; }
          else if (quarter === 'Q3') { startMonth = 10; endMonth = 12; }
          else { startMonth = 1; endMonth = 3; }

          const startYear = startMonth >= 4 ? year : year + 1;
          const endYear = endMonth >= 4 ? year : year + 1;

          const startDate = `${startYear}-${String(startMonth).padStart(2, '0')}-01`;
          const endDate = new Date(endYear, endMonth, 0).toISOString().split('T')[0];

          query = query.gte('invoice_date', startDate).lte('invoice_date', endDate);
        }
      }

      const { data, error } = await query;

      if (error) {
        console.error('❌ Error fetching route invoices:', error);
        return;
      }

      console.log('✓ Fetched invoices for route details:', data?.length);

      if (data) {
        const customerMap = new Map<string, any>();

        data.forEach((inv: any) => {
          const customerName = inv.customer_master_tbl?.customer_name || '-';
          const customerCode = inv.customer_master_tbl?.customer_code || '-';
          const customerId = inv.customer_id;

          if (!customerMap.has(customerId)) {
            customerMap.set(customerId, {
              customer_name: customerName,
              customer_code: customerCode,
              invoice_count: 0,
              total_amount: 0,
              net_amount: 0,
            });
          }

          const customer = customerMap.get(customerId);
          customer.invoice_count++;
          customer.total_amount += inv.total_amount || 0;
          customer.net_amount += inv.net_amount || 0;
        });

        const details = Array.from(customerMap.values()).sort((a, b) => b.net_amount - a.net_amount);
        console.log('✅ Route details ready:', details.length, 'customers');
        const key = period ? `${routeId}_${period}` : routeId;
        setRouteDetails(prev => ({ ...prev, [key]: details }));
      }
    } catch (error) {
      console.error('❌ FATAL ERROR in fetchRouteDetails:', error);
    }
  };

  const toggleRouteExpand = async (routeId: string, period?: string) => {
    const key = period ? `${routeId}_${period}` : routeId;

    if (expandedRoute === key) {
      setExpandedRoute(null);
    } else {
      setExpandedRoute(key);
      await fetchRouteDetails(routeId, period);
    }
  };

  const getFilteredRoutes = () => {
    if (!routeSearch.trim()) return filteredSales;

    const searchLower = routeSearch.toLowerCase();
    return filteredSales.filter(route =>
      route.route_name.toLowerCase().includes(searchLower) ||
      route.route_code.toLowerCase().includes(searchLower)
    );
  };

  const displayedRoutes = getFilteredRoutes();

  const exportToCSV = () => {
    console.log('=== CSV EXPORT: Starting export ===');
    console.log('View type:', viewType);
    console.log('Exporting grouped report data - Total rows:', displayedRoutes.length);

    const lines: string[] = [];

    if (viewType === 'summary') {
      lines.push('Route Code,Route Name,Total Invoices,Customers,Total Sales,Discount,Tax,Net Sales');
    } else {
      lines.push('Route Code,Route Name,Period,Total Invoices,Customers,Total Sales,Discount,Tax,Net Sales');
    }

    displayedRoutes.forEach(route => {
      const row = [
        route.route_code,
        route.route_name,
        ...(viewType !== 'summary' ? [route.period || ''] : []),
        route.total_invoices,
        route.customer_count,
        route.total_sales.toFixed(2),
        route.total_discount.toFixed(2),
        route.total_tax.toFixed(2),
        route.net_sales.toFixed(2),
      ];
      lines.push(row.join(','));
    });

    const csvContent = lines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const filename = `route_wise_sales_${viewType}_${new Date().toISOString().split('T')[0]}.csv`;
    a.download = filename;
    a.click();
    window.URL.revokeObjectURL(url);

    console.log('✅ CSV exported successfully:', filename);
    console.log('Total lines exported:', lines.length - 1, '(excluding header)');
  };

  const totals = {
    totalInvoices: displayedRoutes.reduce((sum, r) => sum + r.total_invoices, 0),
    totalSales: displayedRoutes.reduce((sum, r) => sum + r.total_sales, 0),
    totalDiscount: displayedRoutes.reduce((sum, r) => sum + r.total_discount, 0),
    netSales: displayedRoutes.reduce((sum, r) => sum + r.net_sales, 0),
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
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Route-Wise Sales Report</h1>
          <p className="text-slate-600">Sales performance analysis by delivery routes</p>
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
          <p className="text-3xl font-bold">{displayedRoutes.length}</p>
        </div>

        <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-green-100 text-sm">Total Invoices</p>
            <TrendingUp className="w-5 h-5 text-green-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalInvoices}</p>
        </div>

        <div className="bg-gradient-to-br from-amber-500 to-amber-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-amber-100 text-sm">Gross Sales</p>
          </div>
          <p className="text-3xl font-bold">₹{(totals.totalSales / 1000).toFixed(1)}K</p>
        </div>

        <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-orange-100 text-sm">Net Sales</p>
          </div>
          <p className="text-3xl font-bold">₹{(totals.netSales / 1000).toFixed(1)}K</p>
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
                  setFilteredSales([]);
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
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-slate-700">Route Code</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-slate-700">Route Name</th>
                  {viewType !== 'summary' && (
                    <th className="text-left py-3 px-4 text-sm font-semibold text-slate-700">Period</th>
                  )}
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Invoices</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Customers</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Gross Sales</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Discount</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Tax</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Net Sales</th>
                  <th className="text-center py-3 px-4 text-sm font-semibold text-slate-700">Details</th>
                </tr>
              </thead>
              <tbody>
                {displayedRoutes.map((route, idx) => {
                  const key = route.period ? `${route.route_id}_${route.period}` : route.route_id;
                  return (
                    <>
                      <tr key={`${key}_${idx}`} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-3 px-4 text-sm font-mono text-slate-700">{route.route_code}</td>
                        <td className="py-3 px-4 text-sm text-slate-600">{route.route_name}</td>
                        {viewType !== 'summary' && (
                          <td className="py-3 px-4 text-sm text-slate-600 font-medium">{route.period}</td>
                        )}
                        <td className="py-3 px-4 text-sm text-right text-slate-600">{route.total_invoices}</td>
                        <td className="py-3 px-4 text-sm text-right text-slate-600">{route.customer_count}</td>
                        <td className="py-3 px-4 text-sm text-right text-slate-600">
                          ₹{route.total_sales.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-sm text-right text-slate-600">
                          ₹{route.total_discount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-sm text-right text-slate-600">
                          ₹{route.total_tax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-sm text-right font-medium text-slate-700">
                          ₹{route.net_sales.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => toggleRouteExpand(route.route_id, route.period)}
                            className="p-1 hover:bg-blue-50 text-blue-600 rounded transition"
                          >
                            {expandedRoute === key ? (
                              <ChevronDown className="w-5 h-5" />
                            ) : (
                              <ChevronRight className="w-5 h-5" />
                            )}
                          </button>
                        </td>
                      </tr>
                      {expandedRoute === key && routeDetails[key] && (
                        <tr>
                          <td colSpan={viewType !== 'summary' ? 10 : 9} className="bg-slate-50 p-4">
                            <div className="bg-white rounded-lg border border-slate-200 p-4">
                              <h4 className="text-sm font-semibold text-slate-800 mb-3">Customer-wise Sales in Route</h4>
                              <table className="w-full">
                                <thead>
                                  <tr className="border-b border-slate-200">
                                    <th className="text-left py-2 px-2 text-xs font-semibold text-slate-700">Customer Code</th>
                                    <th className="text-left py-2 px-2 text-xs font-semibold text-slate-700">Customer Name</th>
                                    <th className="text-right py-2 px-2 text-xs font-semibold text-slate-700">Invoices</th>
                                    <th className="text-right py-2 px-2 text-xs font-semibold text-slate-700">Total Amount</th>
                                    <th className="text-right py-2 px-2 text-xs font-semibold text-slate-700">Net Amount</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {routeDetails[key].map((customer, cidx) => (
                                    <tr key={cidx} className="border-b border-slate-100">
                                      <td className="py-2 px-2 text-xs font-mono text-slate-600">{customer.customer_code}</td>
                                      <td className="py-2 px-2 text-xs text-slate-600">{customer.customer_name}</td>
                                      <td className="py-2 px-2 text-xs text-right text-slate-600">{customer.invoice_count}</td>
                                      <td className="py-2 px-2 text-xs text-right text-slate-600">
                                        ₹{customer.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                      </td>
                                      <td className="py-2 px-2 text-xs text-right font-medium text-slate-700">
                                        ₹{customer.net_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>

            {displayedRoutes.length === 0 && (
              <div className="text-center py-12 text-slate-500">
                <p className="text-lg font-medium">
                  {routeSearch ? 'No routes match your search' : 'No route sales data found'}
                </p>
                <p className="text-sm mt-1">
                  {routeSearch ? 'Try a different search term' : 'Click Load Data to fetch route sales'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
