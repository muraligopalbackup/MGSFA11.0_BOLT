import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Calendar, Download, Filter, MapPin, Award, User, ChevronRight, ChevronDown, Search, TrendingUp, AlertCircle } from 'lucide-react';

interface CustomerData {
  customer_id: string;
  customer_code: string;
  customer_name: string;
  total_qty: number;
  total_ltr: number;
  total_amount: number;
  invoice_count: number;
  has_purchase: boolean;
  period?: string;
}

interface BrandData {
  brand_id: string;
  brand_name: string;
  total_qty: number;
  total_ltr: number;
  total_amount: number;
  customers: CustomerData[];
  potential_customers: CustomerData[];
  expanded: boolean;
  period?: string;
}

interface RouteData {
  route_id: string;
  route_name: string;
  route_code: string;
  total_qty: number;
  total_ltr: number;
  total_amount: number;
  brands: BrandData[];
  total_customers: number;
  active_customers: number;
  potential_customers: number;
  expanded: boolean;
  period?: string;
}

interface Branch {
  id: string;
  branch_name: string;
}

export default function RouteBrandCustomerDrilldown() {
  const [routeData, setRouteData] = useState<RouteData[]>([]);
  const [loading, setLoading] = useState(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [routeSearch, setRouteSearch] = useState('');
  const [brandSearch, setBrandSearch] = useState('');
  const [viewType, setViewType] = useState<'summary' | 'quarterly' | 'monthly'>('summary');
  const [exportOnly, setExportOnly] = useState(false);

  useEffect(() => {
    fetchBranches();
  }, []);

  const fetchBranches = async () => {
    const { data } = await supabase
      .from('branch_master_tbl')
      .select('id, branch_name')
      .eq('is_active', true)
      .order('branch_name');

    if (data) setBranches(data);
  };

  const handleLoadData = async () => {
    if (exportOnly) {
      await exportDataDirectly();
    } else {
      if (viewType === 'quarterly') {
        await fetchQuarterlyData();
      } else if (viewType === 'monthly') {
        await fetchMonthlyData();
      } else {
        await fetchLubeInsights();
      }
    }
  };

  const exportDataDirectly = async () => {
    setLoading(true);
    try {
      let data: RouteData[] = [];
      if (viewType === 'quarterly') {
        data = await fetchQuarterlyDataDirect();
      } else if (viewType === 'monthly') {
        data = await fetchMonthlyDataDirect();
      } else {
        data = await fetchSummaryDataDirect();
      }

      if (data.length > 0) {
        exportDataToCSV(data);
      } else {
        alert('No data found for the selected filters');
      }
    } catch (error) {
      console.error('Export error:', error);
      alert('Error exporting data');
    } finally {
      setLoading(false);
    }
  };

  const exportDataToCSV = (data: RouteData[]) => {
    const lines: string[] = [];
    const headers = viewType === 'summary'
      ? 'Route Code,Route Name,Brand,Customer Code,Customer Name,Qty,Ltr,Amount,Invoices,Status'
      : 'Period,Route Code,Route Name,Brand,Customer Code,Customer Name,Qty,Ltr,Amount,Invoices,Status';
    lines.push(headers);

    data.forEach(route => {
      route.brands.forEach(brand => {
        brand.customers.forEach(customer => {
          const row = viewType === 'summary'
            ? [
                route.route_code,
                route.route_name,
                brand.brand_name,
                customer.customer_code,
                customer.customer_name,
                customer.total_qty,
                customer.total_ltr.toFixed(2),
                customer.total_amount.toFixed(2),
                customer.invoice_count,
                'Active',
              ]
            : [
                customer.period || route.period || '',
                route.route_code,
                route.route_name,
                brand.brand_name,
                customer.customer_code,
                customer.customer_name,
                customer.total_qty,
                customer.total_ltr.toFixed(2),
                customer.total_amount.toFixed(2),
                customer.invoice_count,
                'Active',
              ];
          lines.push(row.join(','));
        });

        brand.potential_customers.forEach(customer => {
          const row = viewType === 'summary'
            ? [
                route.route_code,
                route.route_name,
                brand.brand_name,
                customer.customer_code,
                customer.customer_name,
                0,
                0,
                0,
                0,
                'Potential',
              ]
            : [
                customer.period || route.period || '',
                route.route_code,
                route.route_name,
                brand.brand_name,
                customer.customer_code,
                customer.customer_name,
                0,
                0,
                0,
                0,
                'Potential',
              ];
          lines.push(row.join(','));
        });
      });
    });

    const csvContent = lines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lube_insights_${viewType}_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const getQuarter = (dateStr: string) => {
    const date = new Date(dateStr);
    const month = date.getMonth() + 1;
    const year = date.getFullYear();

    let quarter;
    let fiscalYear;

    if (month >= 4 && month <= 6) {
      quarter = 1;
      fiscalYear = `${year}-${(year + 1).toString().slice(-2)}`;
    } else if (month >= 7 && month <= 9) {
      quarter = 2;
      fiscalYear = `${year}-${(year + 1).toString().slice(-2)}`;
    } else if (month >= 10 && month <= 12) {
      quarter = 3;
      fiscalYear = `${year}-${(year + 1).toString().slice(-2)}`;
    } else {
      quarter = 4;
      fiscalYear = `${year - 1}-${year.toString().slice(-2)}`;
    }

    return `Q${quarter} FY${fiscalYear}`;
  };

  const getMonth = (dateStr: string) => {
    const date = new Date(dateStr);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  };

  const fetchSummaryDataDirect = async (): Promise<RouteData[]> => {
    return await fetchLubeInsightsCore(false);
  };

  const fetchQuarterlyDataDirect = async (): Promise<RouteData[]> => {
    return await fetchLubeInsightsCore(false, 'quarterly');
  };

  const fetchMonthlyDataDirect = async (): Promise<RouteData[]> => {
    return await fetchLubeInsightsCore(false, 'monthly');
  };

  const fetchQuarterlyData = async () => {
    setLoading(true);
    const data = await fetchLubeInsightsCore(true, 'quarterly');
    setRouteData(data);
    setLoading(false);
  };

  const fetchMonthlyData = async () => {
    setLoading(true);
    const data = await fetchLubeInsightsCore(true, 'monthly');
    setRouteData(data);
    setLoading(false);
  };

  const fetchLubeInsights = async () => {
    setLoading(true);
    const data = await fetchLubeInsightsCore(true);
    setRouteData(data);
    setLoading(false);
  };

  const fetchLubeInsightsCore = async (_updateState: boolean, periodType?: 'quarterly' | 'monthly'): Promise<RouteData[]> => {
    try {
      console.log('🔄 [FETCH START] fetchLubeInsightsCore');
      console.log('📊 Filters:', { branchFilter, dateFrom, dateTo, periodType });

      // Step 1: Fetch filtered invoices first (much smaller dataset)
      let invoiceQuery = supabase
        .from('sales_inv_hdr_tbl')
        .select('id, invoice_date, branch_id, customer_id');

      if (branchFilter !== 'all') {
        invoiceQuery = invoiceQuery.eq('branch_id', branchFilter);
      }

      if (dateFrom) {
        invoiceQuery = invoiceQuery.gte('invoice_date', dateFrom);
      }

      if (dateTo) {
        invoiceQuery = invoiceQuery.lte('invoice_date', dateTo);
      }

      const { data: invoices, error: invoiceError } = await invoiceQuery;

      if (invoiceError) {
        console.error('❌ Error fetching invoices:', invoiceError);
        return [];
      }

      if (!invoices || invoices.length === 0) {
        console.warn('⚠️ No invoices found');
        return [];
      }

      console.log('✓ Fetched', invoices.length, 'invoices');

      // Step 2: Fetch only the invoice details we need (with filters applied)
      const invoiceIds = invoices.map(inv => inv.id);

      // Fetch in batches to avoid URL length limits
      const detailBatchSize = 500;
      let allDetails: any[] = [];

      for (let i = 0; i < invoiceIds.length; i += detailBatchSize) {
        const batch = invoiceIds.slice(i, i + detailBatchSize);
        console.log(`Fetching invoice details batch ${Math.floor(i / detailBatchSize) + 1}/${Math.ceil(invoiceIds.length / detailBatchSize)}`);

        const { data: detailsData, error: detailsError } = await supabase
          .from('sales_inv_dtl_tbl')
          .select(`
            invoice_id,
            quantity,
            line_total,
            brand_id,
            product_id,
            brand_master_tbl(brand_name),
            product_master_tbl(qty_in_ltr, product_name)
          `)
          .in('invoice_id', batch);

        if (detailsError) {
          console.error('❌ Error fetching invoice details:', detailsError);
          continue;
        }

        if (detailsData) {
          allDetails.push(...detailsData);
        }
      }

      console.log('✓ Fetched', allDetails.length, 'invoice details');

      if (allDetails.length === 0) {
        return [];
      }

      // Create invoice map for quick lookup
      const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));

      // Filter for products with qty_in_ltr > 0
      let filteredData = allDetails.filter((item: any) => {
        const qtyInLtr = Number(item.product_master_tbl?.qty_in_ltr) || 0;
        return qtyInLtr > 0 && invoiceMap.has(item.invoice_id);
      });

      console.log('✓ After filtering for valid products:', filteredData.length);

      const customerIds = [...new Set(filteredData.map((item: any) => {
        const invoice = invoiceMap.get(item.invoice_id);
        return invoice?.customer_id;
      }).filter(Boolean))];

      if (customerIds.length === 0) {
        return [];
      }

      const batchSize = 100;
      const allRouteMappings: any[] = [];

      for (let i = 0; i < customerIds.length; i += batchSize) {
        const batch = customerIds.slice(i, i + batchSize);
        const { data: mappingData } = await supabase
          .from('route_customer_mapping_tbl')
          .select(`
            customer_id,
            route_id,
            route_master_tbl(
              id,
              route_name,
              route_code
            )
          `)
          .in('customer_id', batch)
          .eq('is_active', true);

        if (mappingData) allRouteMappings.push(...mappingData);
      }

      const customerRouteMap = new Map();
      const routeCustomerMap = new Map<string, Set<string>>();

      allRouteMappings.forEach((mapping: any) => {
        customerRouteMap.set(mapping.customer_id, {
          route_id: mapping.route_id,
          route_name: mapping.route_master_tbl?.route_name || '-',
          route_code: mapping.route_master_tbl?.route_code || '-',
        });

        if (!routeCustomerMap.has(mapping.route_id)) {
          routeCustomerMap.set(mapping.route_id, new Set());
        }
        routeCustomerMap.get(mapping.route_id)?.add(mapping.customer_id);
      });

      const routeMap = new Map<string, any>();

      filteredData.forEach((detail: any) => {
          const invoice = invoiceMap.get(detail.invoice_id);
          if (!invoice) return;

          const brandId = detail.brand_id;
          const brandName = detail.brand_master_tbl?.brand_name || '-';
          const customerId = invoice.customer_id;
          const invoiceDate = invoice.invoice_date;

          if (!brandId || !customerId) return;

          const routeInfo = customerRouteMap.get(customerId);
          if (!routeInfo) return;

          const routeId = routeInfo.route_id;
          const period = periodType === 'quarterly'
            ? getQuarter(invoiceDate)
            : periodType === 'monthly'
            ? getMonth(invoiceDate)
            : '';

          const routeKey = periodType ? `${routeId}_${period}` : routeId;

          if (!routeMap.has(routeKey)) {
            routeMap.set(routeKey, {
              route_id: routeKey,
              route_name: routeInfo.route_name,
              route_code: routeInfo.route_code,
              period: period,
              total_qty: 0,
              total_ltr: 0,
              total_amount: 0,
              brands: new Map(),
              customers_with_purchase: new Set(),
              expanded: false,
            });
          }

          const route = routeMap.get(routeKey);
          const qty = Number(detail.quantity) || 0;
          const qtyInLtr = Number(detail.product_master_tbl?.qty_in_ltr) || 0;

          route.total_qty += qty;
          route.total_ltr += qty * qtyInLtr;
          route.total_amount += Number(detail.line_total) || 0;
          route.customers_with_purchase.add(customerId);

          const brandKey = periodType ? `${brandId}_${period}` : brandId;

          if (!route.brands.has(brandKey)) {
            route.brands.set(brandKey, {
              brand_id: brandKey,
              brand_name: brandName,
              period: period,
              total_qty: 0,
              total_ltr: 0,
              total_amount: 0,
              customers: new Map(),
              expanded: false,
            });
          }

          const brand = route.brands.get(brandKey);
          brand.total_qty += qty;
          brand.total_ltr += qty * qtyInLtr;
          brand.total_amount += Number(detail.line_total) || 0;

          const customerKey = periodType ? `${customerId}_${period}` : customerId;

          if (!brand.customers.has(customerKey)) {
            brand.customers.set(customerKey, {
              customer_id: customerId,
              period: period,
              total_qty: 0,
              total_ltr: 0,
              total_amount: 0,
              invoice_count: 0,
            });
          }

          const customer = brand.customers.get(customerKey);
          customer.total_qty += qty;
          customer.total_ltr += qty * qtyInLtr;
          customer.total_amount += Number(detail.line_total) || 0;
          customer.invoice_count++;
        });

        const uniqueRouteIds = [...new Set(Array.from(routeMap.values()).map((r: any) => r.route_id))];
        const { data: allCustomersData } = await supabase
          .from('route_customer_mapping_tbl')
          .select(`
            customer_id,
            route_id,
            customer_master_tbl(
              id,
              customer_code,
              customer_name
            )
          `)
          .in('route_id', uniqueRouteIds)
          .eq('is_active', true);

        const allCustomersMap = new Map<string, Map<string, any>>();
        allCustomersData?.forEach((mapping: any) => {
          if (!allCustomersMap.has(mapping.route_id)) {
            allCustomersMap.set(mapping.route_id, new Map());
          }
          allCustomersMap.get(mapping.route_id)?.set(mapping.customer_id, {
            customer_id: mapping.customer_id,
            customer_code: mapping.customer_master_tbl?.customer_code || '-',
            customer_name: mapping.customer_master_tbl?.customer_name || '-',
          });
        });

        routeMap.forEach((route: any) => {
          const allRouteCustomers = allCustomersMap.get(route.route_id) || new Map();
          const customersWithPurchase = route.customers_with_purchase;

          route.brands.forEach((brand: any) => {
            brand.customers.forEach((customerData: any, customerId: string) => {
              const customerInfo = allRouteCustomers.get(customerId);
              if (customerInfo) {
                customerData.customer_code = customerInfo.customer_code;
                customerData.customer_name = customerInfo.customer_name;
                customerData.has_purchase = true;
              }
            });

            const potentialCustomers: any[] = [];
            allRouteCustomers.forEach((customerInfo: any, customerId: string) => {
              if (!customersWithPurchase.has(customerId)) {
                potentialCustomers.push({
                  customer_id: customerId,
                  customer_code: customerInfo.customer_code,
                  customer_name: customerInfo.customer_name,
                  total_qty: 0,
                  total_ltr: 0,
                  total_amount: 0,
                  invoice_count: 0,
                  has_purchase: false,
                });
              }
            });

            brand.potential_customers = potentialCustomers;
          });

          route.total_customers = allRouteCustomers.size;
          route.active_customers = customersWithPurchase.size;
          route.potential_customers = allRouteCustomers.size - customersWithPurchase.size;
        });

      const routes = Array.from(routeMap.values()).map((r: any) => ({
        ...r,
        brands: Array.from(r.brands.values()).map((b: any) => ({
          ...b,
          customers: Array.from(b.customers.values()).sort((a: any, b: any) => b.total_ltr - a.total_ltr),
        })).sort((a: any, b: any) => b.total_ltr - a.total_ltr),
      })).sort((a: any, b: any) => {
        const routeCompare = a.route_name.localeCompare(b.route_name);
        if (routeCompare !== 0) return routeCompare;
        if (a.period && b.period) {
          return a.period.localeCompare(b.period);
        }
        return 0;
      });

      console.log('✅ Processed', routes.length, 'routes');
      return routes;
    } catch (error) {
      console.error('Error fetching lube insights:', error);
      return [];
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

  const toggleRoute = (routeId: string) => {
    setRouteData(prev =>
      prev.map(route =>
        route.route_id === routeId
          ? { ...route, expanded: !route.expanded }
          : route
      )
    );
  };

  const toggleBrand = (routeId: string, brandId: string) => {
    setRouteData(prev =>
      prev.map(route =>
        route.route_id === routeId
          ? {
              ...route,
              brands: route.brands.map(brand =>
                brand.brand_id === brandId
                  ? { ...brand, expanded: !brand.expanded }
                  : brand
              ),
            }
          : route
      )
    );
  };

  const exportToCSV = () => {
    exportDataToCSV(displayedRoutes);
  };

  const totals = {
    totalRoutes: displayedRoutes.length,
    totalLtr: displayedRoutes.reduce((sum, r) => sum + r.total_ltr, 0),
    totalAmount: displayedRoutes.reduce((sum, r) => sum + r.total_amount, 0),
    totalCustomers: displayedRoutes.reduce((sum, r) => sum + r.active_customers, 0),
    potentialCustomers: displayedRoutes.reduce((sum, r) => sum + r.potential_customers, 0),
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
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Lube Insights Report</h1>
          <p className="text-slate-600">Route-Brand-Customer analysis for lube products with potential targets</p>
        </div>
        <button
          onClick={exportToCSV}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
        <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-blue-100 text-sm">Routes</p>
            <MapPin className="w-5 h-5 text-blue-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalRoutes}</p>
        </div>

        <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-orange-100 text-sm">Total Litres</p>
            <TrendingUp className="w-5 h-5 text-orange-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalLtr.toFixed(0)}</p>
        </div>

        <div className="bg-gradient-to-br from-cyan-500 to-cyan-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-cyan-100 text-sm">Revenue</p>
            <Award className="w-5 h-5 text-cyan-200" />
          </div>
          <p className="text-3xl font-bold">₹{(totals.totalAmount / 1000).toFixed(0)}K</p>
        </div>

        <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-green-100 text-sm">Active Customers</p>
            <User className="w-5 h-5 text-green-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalCustomers}</p>
        </div>

        <div className="bg-gradient-to-br from-amber-500 to-amber-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-amber-100 text-sm">Potential Targets</p>
            <AlertCircle className="w-5 h-5 text-amber-200" />
          </div>
          <p className="text-3xl font-bold">{totals.potentialCustomers}</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 mb-6">
        <div className="p-4 border-b border-slate-200">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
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

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-4">
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <select
                value={viewType}
                onChange={(e) => setViewType(e.target.value as 'summary' | 'quarterly' | 'monthly')}
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="summary">Summary View</option>
                <option value="quarterly">Quarterly View</option>
                <option value="monthly">Monthly View</option>
              </select>
            </div>

            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                placeholder="From Date (Optional)"
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                placeholder="To Date (Optional)"
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <label className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 transition">
              <input
                type="checkbox"
                checked={exportOnly}
                onChange={(e) => setExportOnly(e.target.checked)}
                className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
              />
              <span className="text-sm text-slate-700 font-medium">Export data directly</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <button
              onClick={handleLoadData}
              disabled={loading}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:bg-slate-400 disabled:cursor-not-allowed font-medium"
            >
              {loading ? 'Loading...' : exportOnly ? 'Export to CSV' : 'Load Data'}
            </button>
          </div>
        </div>

        <div className="p-4">
          <div className="space-y-3">
            {displayedRoutes.map((route) => {
              const uniqueKey = route.period ? `${route.route_id}_${route.period}` : route.route_id;
              return (
              <div key={uniqueKey} className="border border-slate-200 rounded-lg overflow-hidden">
                <div
                  onClick={() => toggleRoute(route.route_id)}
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
                      <h3 className="font-semibold text-slate-800">
                        {route.route_name}
                        {route.period && <span className="ml-2 text-blue-600">({route.period})</span>}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {route.route_code} • {route.brands.length} brands • {route.active_customers} active • {route.potential_customers} potential
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-6">
                    <div className="text-right">
                      <p className="text-sm text-slate-600">Litres</p>
                      <p className="font-semibold text-slate-800">{route.total_ltr.toFixed(0)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-slate-600">Revenue</p>
                      <p className="font-semibold text-slate-800">
                        ₹{route.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                      </p>
                    </div>
                  </div>
                </div>

                {route.expanded && (
                  <div className="bg-white p-4 space-y-2">
                    {route.brands.map((brand) => {
                      const brandKey = brand.period ? `${brand.brand_id}_${brand.period}` : brand.brand_id;
                      return (
                      <div key={brandKey} className="border border-slate-200 rounded-lg overflow-hidden">
                        <div
                          onClick={() => toggleBrand(route.route_id, brand.brand_id)}
                          className="flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 cursor-pointer transition"
                        >
                          <div className="flex items-center gap-2">
                            {brand.expanded ? (
                              <ChevronDown className="w-4 h-4 text-slate-600" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-600" />
                            )}
                            <Award className="w-4 h-4 text-amber-600" />
                            <div>
                              <p className="font-medium text-slate-800">
                                {brand.brand_name}
                                {brand.period && <span className="ml-2 text-amber-600 text-xs">({brand.period})</span>}
                              </p>
                              <p className="text-xs text-slate-500">
                                {brand.customers.length} buying • {brand.potential_customers.length} potential
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <p className="text-xs text-slate-600">Litres</p>
                              <p className="text-sm font-semibold text-slate-800">{brand.total_ltr.toFixed(0)}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs text-slate-600">Revenue</p>
                              <p className="text-sm font-semibold text-slate-800">
                                ₹{brand.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                              </p>
                            </div>
                          </div>
                        </div>

                        {brand.expanded && (
                          <div className="bg-white p-3">
                            {brand.customers.length > 0 && (
                              <div className="mb-4">
                                <h4 className="text-sm font-semibold text-green-700 mb-2 flex items-center gap-2">
                                  <User className="w-4 h-4" />
                                  Active Customers ({brand.customers.length})
                                </h4>
                                <table className="w-full text-sm">
                                  <thead>
                                    <tr className="border-b border-slate-200">
                                      <th className="text-left py-2 px-2 text-xs font-semibold text-slate-700">Code</th>
                                      <th className="text-left py-2 px-2 text-xs font-semibold text-slate-700">Customer</th>
                                      <th className="text-right py-2 px-2 text-xs font-semibold text-slate-700">Qty</th>
                                      <th className="text-right py-2 px-2 text-xs font-semibold text-slate-700">Ltr</th>
                                      <th className="text-right py-2 px-2 text-xs font-semibold text-slate-700">Amount</th>
                                      <th className="text-right py-2 px-2 text-xs font-semibold text-slate-700">Invoices</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {brand.customers.map((customer) => {
                                      const customerKey = customer.period ? `${customer.customer_id}_${customer.period}` : customer.customer_id;
                                      return (
                                      <tr key={customerKey} className="border-b border-slate-100">
                                        <td className="py-2 px-2 text-xs text-slate-600">{customer.customer_code}</td>
                                        <td className="py-2 px-2 text-xs text-slate-700">{customer.customer_name}</td>
                                        <td className="py-2 px-2 text-xs text-right text-slate-600">{customer.total_qty}</td>
                                        <td className="py-2 px-2 text-xs text-right text-slate-600">{customer.total_ltr.toFixed(2)}</td>
                                        <td className="py-2 px-2 text-xs text-right font-medium text-slate-700">
                                          ₹{customer.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                                        </td>
                                        <td className="py-2 px-2 text-xs text-right text-slate-600">{customer.invoice_count}</td>
                                      </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            {brand.potential_customers.length > 0 && (
                              <div>
                                <h4 className="text-sm font-semibold text-amber-700 mb-2 flex items-center gap-2">
                                  <AlertCircle className="w-4 h-4" />
                                  Potential Customers - No Lube Purchase ({brand.potential_customers.length})
                                </h4>
                                <table className="w-full text-sm">
                                  <thead>
                                    <tr className="border-b border-slate-200">
                                      <th className="text-left py-2 px-2 text-xs font-semibold text-slate-700">Code</th>
                                      <th className="text-left py-2 px-2 text-xs font-semibold text-slate-700">Customer</th>
                                      <th className="text-right py-2 px-2 text-xs font-semibold text-slate-700">Status</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {brand.potential_customers.map((customer) => {
                                      const potentialCustomerKey = customer.period ? `${customer.customer_id}_${customer.period}` : customer.customer_id;
                                      return (
                                      <tr key={potentialCustomerKey} className="border-b border-slate-100">
                                        <td className="py-2 px-2 text-xs text-slate-600">{customer.customer_code}</td>
                                        <td className="py-2 px-2 text-xs text-slate-700">{customer.customer_name}</td>
                                        <td className="py-2 px-2 text-xs text-right">
                                          <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded text-xs font-medium">
                                            Target
                                          </span>
                                        </td>
                                      </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
              );
            })}

            {displayedRoutes.length === 0 && (
              <div className="text-center py-12 text-slate-500">
                <p className="text-lg font-medium">No lube data found</p>
                <p className="text-sm mt-1">Click Load Data to fetch lube insights</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
