import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Filter, Award, MapPin, ChevronDown, ChevronRight, Users } from 'lucide-react';
import ShareExport from '../shared/ShareExport';

interface MonthData {
  [month: string]: number;
}

interface CustomerData {
  customer_id: string;
  customer_name: string;
  monthlyData: MonthData;
  total: number;
}

interface RouteData {
  route_id: string;
  route_name: string;
  route_code: string;
  customers: CustomerData[];
  monthlyData: MonthData;
  total: number;
  expanded: boolean;
}

interface BrandData {
  brand_id: string;
  brand_name: string;
  routes: RouteData[];
  monthlyData: MonthData;
  total: number;
  expanded: boolean;
}

interface Branch {
  id: string;
  branch_name: string;
}

interface Brand {
  id: string;
  brand_name: string;
}

interface Route {
  id: string;
  route_name: string;
}

export default function BrandRouteMoMSales() {
  const [brandData, setBrandData] = useState<BrandData[]>([]);
  const [loading, setLoading] = useState(false);
  const [months, setMonths] = useState<string[]>([]);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);

  const [branchFilter, setBranchFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [routeFilter, setRouteFilter] = useState('all');

  useEffect(() => {
    fetchFilters();
  }, []);

  const fetchFilters = async () => {
    const [branchesData, brandsData, routesData] = await Promise.all([
      supabase.from('branch_master_tbl').select('id, branch_name').eq('is_active', true).order('branch_name'),
      supabase.from('brand_master_tbl').select('id, brand_name').eq('is_active', true).order('brand_name'),
      supabase.from('route_master_tbl').select('id, route_name').eq('is_active', true).order('route_name'),
    ]);

    if (branchesData.data) setBranches(branchesData.data);
    if (brandsData.data) setBrands(brandsData.data);
    if (routesData.data) setRoutes(routesData.data);
  };

  const handleLoadData = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('sales_inv_dtl_tbl')
        .select(`
          quantity,
          line_total,
          brand_id,
          brand_master_tbl(brand_name),
          sales_inv_hdr_tbl(
            invoice_date,
            branch_id,
            route_id,
            customer_id,
            customer_master_tbl(customer_name)
          )
        `);

      const { data, error } = await query;

      if (error) {
        console.error('Query error:', error);
        alert('Error loading data: ' + error.message);
        setLoading(false);
        return;
      }

      if (!data || data.length === 0) {
        alert('No data found');
        setBrandData([]);
        setLoading(false);
        return;
      }

      const filteredData = data.filter((item: any) => {
        const branchId = item.sales_inv_hdr_tbl?.branch_id;
        const brandId = item.brand_id;
        const routeId = item.sales_inv_hdr_tbl?.route_id;

        if (branchFilter !== 'all' && branchId !== branchFilter) return false;
        if (brandFilter !== 'all' && brandId !== brandFilter) return false;
        if (routeFilter !== 'all' && routeId !== routeFilter) return false;

        return true;
      });

      if (filteredData.length === 0) {
        alert('No data found with selected filters');
        setBrandData([]);
        setLoading(false);
        return;
      }

      const allMonths = new Set<string>();
      filteredData.forEach((item: any) => {
        const date = new Date(item.sales_inv_hdr_tbl?.invoice_date);
        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        allMonths.add(monthKey);
      });

      const sortedMonths = Array.from(allMonths).sort();
      setMonths(sortedMonths);

      const brandMap = new Map<string, any>();

      filteredData.forEach((detail: any) => {
        const brandId = detail.brand_id;
        const brandName = detail.brand_master_tbl?.brand_name || '-';
        const routeId = detail.sales_inv_hdr_tbl?.route_id;
        const customerId = detail.sales_inv_hdr_tbl?.customer_id;
        const customerName = detail.sales_inv_hdr_tbl?.customer_master_tbl?.customer_name || '-';
        const amount = detail.line_total || 0;
        const date = new Date(detail.sales_inv_hdr_tbl?.invoice_date);
        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

        if (!brandId || !routeId || !customerId) return;

        if (!brandMap.has(brandId)) {
          brandMap.set(brandId, {
            brand_id: brandId,
            brand_name: brandName,
            routes: new Map(),
            monthlyData: {},
            total: 0,
          });
        }

        const brand = brandMap.get(brandId);
        brand.monthlyData[monthKey] = (brand.monthlyData[monthKey] || 0) + amount;
        brand.total += amount;

        if (!brand.routes.has(routeId)) {
          brand.routes.set(routeId, {
            route_id: routeId,
            customers: new Map(),
            monthlyData: {},
            total: 0,
          });
        }

        const route = brand.routes.get(routeId);
        route.monthlyData[monthKey] = (route.monthlyData[monthKey] || 0) + amount;
        route.total += amount;

        if (!route.customers.has(customerId)) {
          route.customers.set(customerId, {
            customer_id: customerId,
            customer_name: customerName,
            monthlyData: {},
            total: 0,
          });
        }

        const customer = route.customers.get(customerId);
        customer.monthlyData[monthKey] = (customer.monthlyData[monthKey] || 0) + amount;
        customer.total += amount;
      });

      const routeIds = new Set<string>();
      brandMap.forEach(brand => {
        brand.routes.forEach((_: any, routeId: string) => routeIds.add(routeId));
      });

      const { data: routeData } = await supabase
        .from('route_master_tbl')
        .select('id, route_name, route_code')
        .in('id', Array.from(routeIds));

      const routeInfoMap = new Map();
      routeData?.forEach((r: any) => {
        routeInfoMap.set(r.id, { route_name: r.route_name, route_code: r.route_code });
      });

      const result: BrandData[] = [];
      brandMap.forEach((brand) => {
        const routes: RouteData[] = [];
        brand.routes.forEach((route: any, routeId: string) => {
          const routeInfo = routeInfoMap.get(routeId) || { route_name: '-', route_code: '-' };
          const customers: CustomerData[] = [];
          route.customers.forEach((customer: any) => {
            customers.push(customer);
          });

          routes.push({
            route_id: routeId,
            route_name: routeInfo.route_name,
            route_code: routeInfo.route_code,
            customers: customers.sort((a, b) => a.customer_name.localeCompare(b.customer_name)),
            monthlyData: route.monthlyData,
            total: route.total,
            expanded: false,
          });
        });

        result.push({
          brand_id: brand.brand_id,
          brand_name: brand.brand_name,
          routes: routes.sort((a, b) => a.route_name.localeCompare(b.route_name)),
          monthlyData: brand.monthlyData,
          total: brand.total,
          expanded: false,
        });
      });

      setBrandData(result.sort((a, b) => b.total - a.total));
    } catch (error) {
      console.error('Error:', error);
      alert('Error loading data');
    } finally {
      setLoading(false);
    }
  };

  const toggleBrand = (brandId: string) => {
    setBrandData(prev =>
      prev.map(brand =>
        brand.brand_id === brandId ? { ...brand, expanded: !brand.expanded } : brand
      )
    );
  };

  const toggleRoute = (brandId: string, routeId: string) => {
    setBrandData(prev =>
      prev.map(brand =>
        brand.brand_id === brandId
          ? {
              ...brand,
              routes: brand.routes.map(route =>
                route.route_id === routeId ? { ...route, expanded: !route.expanded } : route
              ),
            }
          : brand
      )
    );
  };

  const formatCurrency = (value: number) => {
    return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatMonth = (monthKey: string) => {
    const [year, month] = monthKey.split('-');
    const date = new Date(parseInt(year), parseInt(month) - 1);
    return date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  };

  const exportToCSV = () => {
    const headers = ['Brand', 'Route', 'Customer', ...months.map(formatMonth), 'Total'];
    const rows: string[][] = [];

    brandData.forEach(brand => {
      brand.routes.forEach(route => {
        route.customers.forEach(customer => {
          const row = [
            brand.brand_name,
            route.route_name,
            customer.customer_name,
            ...months.map(month => (customer.monthlyData[month] || 0).toFixed(2)),
            customer.total.toFixed(2),
          ];
          rows.push(row);
        });
      });
    });

    const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brand_route_mom_sales_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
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
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Brand-Route MoM Sales Analysis</h1>
          <p className="text-slate-600">Month-on-month sales performance by Brand, Route, and Customer</p>
        </div>
        {brandData.length > 0 && (
          <ShareExport
            onPrint={() => window.print()}
            onExportCSV={exportToCSV}
            shareTitle="Brand-Route MoM Sales"
            shareText="View our brand-route month-on-month sales analysis"
          />
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 mb-6 p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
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
            <Award className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">All Brands</option>
              {brands.map(brand => (
                <option key={brand.id} value={brand.id}>{brand.brand_name}</option>
              ))}
            </select>
          </div>

          <div className="relative">
            <MapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
            <select
              value={routeFilter}
              onChange={(e) => setRouteFilter(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">All Routes</option>
              {routes.map(route => (
                <option key={route.id} value={route.id}>{route.route_name}</option>
              ))}
            </select>
          </div>

          <button
            onClick={handleLoadData}
            disabled={loading}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:bg-slate-400 disabled:cursor-not-allowed font-medium"
          >
            {loading ? 'Loading...' : 'Load Data'}
          </button>
        </div>
      </div>

      {brandData.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 sticky top-0">
                <tr className="border-b border-slate-200">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-slate-700 min-w-[250px]">Brand / Route / Customer</th>
                  {months.map(month => (
                    <th key={month} className="text-right py-3 px-4 text-sm font-semibold text-slate-700 min-w-[120px]">
                      {formatMonth(month)}
                    </th>
                  ))}
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700 min-w-[120px]">Total</th>
                </tr>
              </thead>
              <tbody>
                {brandData.map((brand) => (
                  <>
                    <tr key={brand.brand_id} className="border-b border-slate-200 bg-blue-50 hover:bg-blue-100 cursor-pointer" onClick={() => toggleBrand(brand.brand_id)}>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          {brand.expanded ? <ChevronDown className="w-5 h-5 text-blue-600" /> : <ChevronRight className="w-5 h-5 text-blue-600" />}
                          <Award className="w-5 h-5 text-blue-600" />
                          <span className="font-semibold text-slate-800">{brand.brand_name}</span>
                        </div>
                      </td>
                      {months.map(month => (
                        <td key={month} className="py-3 px-4 text-right font-medium text-slate-700">
                          {formatCurrency(brand.monthlyData[month] || 0)}
                        </td>
                      ))}
                      <td className="py-3 px-4 text-right font-bold text-blue-700">
                        {formatCurrency(brand.total)}
                      </td>
                    </tr>

                    {brand.expanded && brand.routes.map((route) => (
                      <>
                        <tr key={route.route_id} className="border-b border-slate-100 bg-green-50 hover:bg-green-100 cursor-pointer" onClick={() => toggleRoute(brand.brand_id, route.route_id)}>
                          <td className="py-3 px-4 pl-12">
                            <div className="flex items-center gap-2">
                              {route.expanded ? <ChevronDown className="w-4 h-4 text-green-600" /> : <ChevronRight className="w-4 h-4 text-green-600" />}
                              <MapPin className="w-4 h-4 text-green-600" />
                              <span className="font-medium text-slate-700">{route.route_name}</span>
                            </div>
                          </td>
                          {months.map(month => (
                            <td key={month} className="py-3 px-4 text-right text-slate-600">
                              {formatCurrency(route.monthlyData[month] || 0)}
                            </td>
                          ))}
                          <td className="py-3 px-4 text-right font-semibold text-green-700">
                            {formatCurrency(route.total)}
                          </td>
                        </tr>

                        {route.expanded && route.customers.map((customer) => (
                          <tr key={customer.customer_id} className="border-b border-slate-100 hover:bg-slate-50">
                            <td className="py-2 px-4 pl-20">
                              <div className="flex items-center gap-2">
                                <Users className="w-4 h-4 text-slate-400" />
                                <span className="text-sm text-slate-600">{customer.customer_name}</span>
                              </div>
                            </td>
                            {months.map(month => (
                              <td key={month} className="py-2 px-4 text-right text-sm text-slate-600">
                                {customer.monthlyData[month] ? formatCurrency(customer.monthlyData[month]) : '-'}
                              </td>
                            ))}
                            <td className="py-2 px-4 text-right text-sm font-medium text-slate-700">
                              {formatCurrency(customer.total)}
                            </td>
                          </tr>
                        ))}
                      </>
                    ))}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {brandData.length === 0 && !loading && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-center">
          <div className="text-6xl mb-4">📊</div>
          <h3 className="text-xl font-semibold text-slate-800 mb-2">No Data Loaded</h3>
          <p className="text-slate-600">Select your filters and click "Load Data" to view the analysis</p>
        </div>
      )}
    </div>
  );
}
