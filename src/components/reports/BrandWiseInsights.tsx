import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Calendar, Download, Filter, Award, TrendingUp, Package, BarChart3 } from 'lucide-react';

interface BrandSales {
  brand_id: string;
  brand_name: string;
  period?: string;
  total_quantity: number;
  total_amount: number;
  product_count: number;
  avg_price: number;
}

interface Branch {
  id: string;
  branch_name: string;
}

type ViewType = 'summary' | 'quarterly' | 'monthly';

export default function BrandWiseInsights() {
  const [, setBrandSales] = useState<BrandSales[]>([]);
  const [filteredSales, setFilteredSales] = useState<BrandSales[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewType, setViewType] = useState<ViewType>('summary');

  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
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

  const handleLoadData = () => {
    if (exportOnly) {
      exportDataDirectly();
    } else {
      fetchBrandSales();
    }
  };

  const fetchBrandSales = async () => {
    setLoading(true);

    try {
      if (viewType === 'summary') {
        await fetchSummaryData();
      } else if (viewType === 'quarterly') {
        await fetchQuarterlyData();
      } else if (viewType === 'monthly') {
        await fetchMonthlyData();
      }
    } catch (error) {
      console.error('Error fetching brand sales:', error);
    } finally {
      setLoading(false);
    }
  };

  const exportDataDirectly = async () => {
    setLoading(true);

    try {
      let salesData: BrandSales[] = [];

      if (viewType === 'summary') {
        salesData = await fetchSummaryDataDirect();
      } else if (viewType === 'quarterly') {
        salesData = await fetchQuarterlyDataDirect();
      } else if (viewType === 'monthly') {
        salesData = await fetchMonthlyDataDirect();
      }

      if (salesData.length > 0) {
        const headers = viewType === 'summary'
          ? ['Brand Name', 'Products', 'Total Quantity', 'Total Sales', 'Avg Price']
          : ['Period', 'Brand Name', 'Products', 'Total Quantity', 'Total Sales', 'Avg Price'];

        const rows = salesData.map(brand =>
          viewType === 'summary'
            ? [
                brand.brand_name,
                brand.product_count,
                brand.total_quantity,
                brand.total_amount.toFixed(2),
                brand.avg_price.toFixed(2),
              ]
            : [
                brand.period || '',
                brand.brand_name,
                brand.product_count,
                brand.total_quantity,
                brand.total_amount.toFixed(2),
                brand.avg_price.toFixed(2),
              ]
        );

        const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `brand_wise_insights_${viewType}_${new Date().toISOString().split('T')[0]}.csv`;
        a.click();
        window.URL.revokeObjectURL(url);

        alert(`Successfully exported ${salesData.length} records!`);
      } else {
        alert('No data found for the selected filters.');
      }
    } catch (error) {
      console.error('Error exporting data:', error);
      alert('Error exporting data. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fetchSummaryData = async () => {
    let query = supabase
      .from('sales_inv_hdr_tbl')
      .select('id, invoice_date, branch_id');

    if (branchFilter !== 'all') {
      query = query.eq('branch_id', branchFilter);
    }

    if (dateFrom) {
      query = query.gte('invoice_date', dateFrom);
    }

    if (dateTo) {
      query = query.lte('invoice_date', dateTo);
    }

    const { data: invoices, error: invError } = await query;

    if (invError) {
      console.error('Error fetching invoices:', invError);
      return;
    }

    if (!invoices || invoices.length === 0) {
      setFilteredSales([]);
      return;
    }

    const invoiceIds = invoices.map(inv => inv.id);

    const { data: allDetails, error: detailsError } = await supabase
      .from('sales_inv_dtl_tbl')
      .select('invoice_id, quantity, unit_price, line_total, brand_id, product_id');

    if (detailsError) {
      console.error('Error fetching invoice details:', detailsError);
      return;
    }

    const invoiceIdSet = new Set(invoiceIds);
    const details = allDetails?.filter(d => invoiceIdSet.has(d.invoice_id)) || [];

    if (details.length === 0) {
      setFilteredSales([]);
      return;
    }

    const brandIds = [...new Set(details.map(d => d.brand_id).filter(Boolean))];

    const { data: brands, error: brandsError } = await supabase
      .from('brand_master_tbl')
      .select('id, brand_name')
      .in('id', brandIds)
      .eq('is_active', true);

    if (brandsError) {
      console.error('Error fetching brands:', brandsError);
      return;
    }

    const brandsMap = new Map(brands?.map(b => [b.id, b]) || []);
    const brandMap = new Map<string, any>();

    details.forEach((detail: any) => {
      const brandId = detail.brand_id;
      if (!brandId) return;

      const brand = brandsMap.get(brandId);
      if (!brand) return;

      if (!brandMap.has(brandId)) {
        brandMap.set(brandId, {
          brand_id: brandId,
          brand_name: brand.brand_name,
          total_quantity: 0,
          total_amount: 0,
          products: new Set(),
          prices: [],
        });
      }

      const brandData = brandMap.get(brandId);
      brandData.total_quantity += detail.quantity || 0;
      brandData.total_amount += detail.line_total || 0;
      brandData.products.add(detail.product_id);
      brandData.prices.push(detail.unit_price || 0);
    });

    const salesData = Array.from(brandMap.values()).map(b => ({
      brand_id: b.brand_id,
      brand_name: b.brand_name,
      total_quantity: b.total_quantity,
      total_amount: b.total_amount,
      product_count: b.products.size,
      avg_price: b.prices.length > 0 ? b.prices.reduce((a: number, b: number) => a + b, 0) / b.prices.length : 0,
    }));

    salesData.sort((a, b) => a.brand_name.localeCompare(b.brand_name));

    setBrandSales(salesData);
    setFilteredSales(salesData);
  };

  const fetchQuarterlyData = async () => {
    let query = supabase
      .from('sales_inv_hdr_tbl')
      .select('id, invoice_date, branch_id');

    if (branchFilter !== 'all') {
      query = query.eq('branch_id', branchFilter);
    }

    const { data: invoices, error: invError } = await query;

    if (invError) {
      console.error('Error fetching invoices for quarterly:', invError);
      return;
    }

    if (!invoices || invoices.length === 0) {
      setFilteredSales([]);
      return;
    }

    const invoiceIds = invoices.map(inv => inv.id);

    const { data: allDetails, error: detailsError } = await supabase
      .from('sales_inv_dtl_tbl')
      .select('invoice_id, quantity, unit_price, line_total, brand_id, product_id');

    if (detailsError) {
      console.error('Error fetching invoice details:', detailsError);
      return;
    }

    const invoiceIdSet = new Set(invoiceIds);
    const details = allDetails?.filter(d => invoiceIdSet.has(d.invoice_id)) || [];

    if (details.length === 0) {
      setFilteredSales([]);
      return;
    }

    const brandIds = [...new Set(details.map(d => d.brand_id).filter(Boolean))];

    const { data: brands, error: brandsError } = await supabase
      .from('brand_master_tbl')
      .select('id, brand_name')
      .in('id', brandIds)
      .eq('is_active', true);

    if (brandsError) {
      console.error('❌ Error fetching brands:', brandsError);
      return;
    }

    const brandsMap = new Map(brands?.map(b => [b.id, b]) || []);
    const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));
    const quarterMap = new Map<string, any>();

    details.forEach((detail: any) => {
      const invoice = invoiceMap.get(detail.invoice_id);
      if (!invoice?.invoice_date) return;

      const brandId = detail.brand_id;
      if (!brandId) return;

      const brand = brandsMap.get(brandId);
      if (!brand) return;

      const date = new Date(invoice.invoice_date);
      const year = date.getFullYear();
      const month = date.getMonth();
      const quarter = Math.floor(month / 3) + 1;
      const quarterKey = `${brandId}_Q${quarter}_${year}`;
      const quarterLabel = `Q${quarter} ${year}`;

      if (!quarterMap.has(quarterKey)) {
        quarterMap.set(quarterKey, {
          brand_id: brandId,
          brand_name: brand.brand_name,
          period: quarterLabel,
          total_quantity: 0,
          total_amount: 0,
          products: new Set(),
          prices: [],
        });
      }

      const quarterData = quarterMap.get(quarterKey);
      quarterData.total_quantity += detail.quantity || 0;
      quarterData.total_amount += detail.line_total || 0;
      quarterData.products.add(detail.product_id);
      quarterData.prices.push(detail.unit_price || 0);
    });

    const salesData = Array.from(quarterMap.values()).map(q => ({
      brand_id: q.brand_id,
      brand_name: q.brand_name,
      period: q.period,
      total_quantity: q.total_quantity,
      total_amount: q.total_amount,
      product_count: q.products.size,
      avg_price: q.prices.length > 0 ? q.prices.reduce((a: number, b: number) => a + b, 0) / q.prices.length : 0,
    }));

    salesData.sort((a, b) => {
      const brandCompare = a.brand_name.localeCompare(b.brand_name);
      if (brandCompare !== 0) return brandCompare;
      return (b.period || '').localeCompare(a.period || '');
    });

    setBrandSales(salesData);
    setFilteredSales(salesData);
  };

  const fetchMonthlyData = async () => {
    let query = supabase
      .from('sales_inv_hdr_tbl')
      .select('id, invoice_date, branch_id');

    if (branchFilter !== 'all') {
      query = query.eq('branch_id', branchFilter);
    }

    if (dateFrom) {
      query = query.gte('invoice_date', dateFrom);
    }

    if (dateTo) {
      query = query.lte('invoice_date', dateTo);
    }

    const { data: invoices, error: invError } = await query;

    if (invError) {
      console.error('❌ Error fetching invoices for monthly:', invError);
      return;
    }

    if (!invoices || invoices.length === 0) {
      setFilteredSales([]);
      return;
    }

    const invoiceIds = invoices.map(inv => inv.id);

    const { data: allDetails, error: detailsError } = await supabase
      .from('sales_inv_dtl_tbl')
      .select('invoice_id, quantity, unit_price, line_total, brand_id, product_id');

    if (detailsError) {
      console.error('❌ Error fetching invoice details:', detailsError);
      return;
    }

    const invoiceIdSet = new Set(invoiceIds);
    const details = allDetails?.filter(d => invoiceIdSet.has(d.invoice_id)) || [];

    if (details.length === 0) {
      setFilteredSales([]);
      return;
    }

    const brandIds = [...new Set(details.map(d => d.brand_id).filter(Boolean))];

    const { data: brands, error: brandsError } = await supabase
      .from('brand_master_tbl')
      .select('id, brand_name')
      .in('id', brandIds)
      .eq('is_active', true);

    if (brandsError) {
      console.error('❌ Error fetching brands:', brandsError);
      return;
    }

    const brandsMap = new Map(brands?.map(b => [b.id, b]) || []);
    const invoiceMap = new Map(invoices.map(inv => [inv.id, inv]));
    const monthMap = new Map<string, any>();

    details.forEach((detail: any) => {
      const invoice = invoiceMap.get(detail.invoice_id);
      if (!invoice?.invoice_date) return;

      const brandId = detail.brand_id;
      if (!brandId) return;

      const brand = brandsMap.get(brandId);
      if (!brand) return;

      const date = new Date(invoice.invoice_date);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const monthKey = `${brandId}_${year}-${String(month).padStart(2, '0')}`;
      const monthLabel = `${date.toLocaleDateString('en-US', { month: 'short' })} ${year}`;

      if (!monthMap.has(monthKey)) {
        monthMap.set(monthKey, {
          brand_id: brandId,
          brand_name: brand.brand_name,
          period: monthLabel,
          total_quantity: 0,
          total_amount: 0,
          products: new Set(),
          prices: [],
        });
      }

      const monthData = monthMap.get(monthKey);
      monthData.total_quantity += detail.quantity || 0;
      monthData.total_amount += detail.line_total || 0;
      monthData.products.add(detail.product_id);
      monthData.prices.push(detail.unit_price || 0);
    });

    const salesData = Array.from(monthMap.values()).map(m => ({
      brand_id: m.brand_id,
      brand_name: m.brand_name,
      period: m.period,
      total_quantity: m.total_quantity,
      total_amount: m.total_amount,
      product_count: m.products.size,
      avg_price: m.prices.length > 0 ? m.prices.reduce((a: number, b: number) => a + b, 0) / m.prices.length : 0,
    }));

    salesData.sort((a, b) => {
      const brandCompare = a.brand_name.localeCompare(b.brand_name);
      if (brandCompare !== 0) return brandCompare;
      return (b.period || '').localeCompare(a.period || '');
    });

    setBrandSales(salesData);
    setFilteredSales(salesData);
  };

  const fetchSummaryDataDirect = async (): Promise<BrandSales[]> => {
    let query = supabase
      .from('sales_inv_hdr_tbl')
      .select('id, invoice_date, branch_id');

    if (branchFilter !== 'all') {
      query = query.eq('branch_id', branchFilter);
    }

    if (dateFrom) {
      query = query.gte('invoice_date', dateFrom);
    }

    if (dateTo) {
      query = query.lte('invoice_date', dateTo);
    }

    const { data: invoices, error: invError } = await query;

    if (invError || !invoices || invoices.length === 0) {
      return [];
    }

    const invoiceIds = invoices.map(inv => inv.id);

    const { data: allDetails, error: detailsError } = await supabase
      .from('sales_inv_dtl_tbl')
      .select('invoice_id, quantity, unit_price, line_total, brand_id, product_id');

    if (detailsError || !allDetails) {
      return [];
    }

    const invoiceIdSet = new Set(invoiceIds);
    const details = allDetails.filter(d => invoiceIdSet.has(d.invoice_id));

    if (details.length === 0) {
      return [];
    }

    const brandIds = [...new Set(details.map(d => d.brand_id).filter(Boolean))];

    const { data: brands, error: brandsError } = await supabase
      .from('brand_master_tbl')
      .select('id, brand_name')
      .in('id', brandIds)
      .eq('is_active', true);

    if (brandsError || !brands) {
      return [];
    }

    const brandsMap = new Map(brands.map(b => [b.id, b]));
    const brandMap = new Map<string, any>();

    details.forEach((detail: any) => {
      const brandId = detail.brand_id;
      if (!brandId) return;

      const brand = brandsMap.get(brandId);
      if (!brand) return;

      if (!brandMap.has(brandId)) {
        brandMap.set(brandId, {
          brand_id: brandId,
          brand_name: brand.brand_name,
          total_quantity: 0,
          total_amount: 0,
          products: new Set(),
          prices: [],
        });
      }

      const brandData = brandMap.get(brandId);
      brandData.total_quantity += detail.quantity || 0;
      brandData.total_amount += detail.line_total || 0;
      brandData.products.add(detail.product_id);
      brandData.prices.push(detail.unit_price || 0);
    });

    const salesData = Array.from(brandMap.values()).map(b => ({
      brand_id: b.brand_id,
      brand_name: b.brand_name,
      total_quantity: b.total_quantity,
      total_amount: b.total_amount,
      product_count: b.products.size,
      avg_price: b.prices.length > 0 ? b.prices.reduce((a: number, b: number) => a + b, 0) / b.prices.length : 0,
    }));

    salesData.sort((a, b) => a.brand_name.localeCompare(b.brand_name));
    return salesData;
  };

  const fetchQuarterlyDataDirect = async (): Promise<BrandSales[]> => {
    let query = supabase
      .from('sales_inv_hdr_tbl')
      .select('id, invoice_date, branch_id');

    if (branchFilter !== 'all') {
      query = query.eq('branch_id', branchFilter);
    }

    if (dateFrom) {
      query = query.gte('invoice_date', dateFrom);
    }

    if (dateTo) {
      query = query.lte('invoice_date', dateTo);
    }

    const { data: invoices, error: invError } = await query;

    if (invError || !invoices || invoices.length === 0) {
      return [];
    }

    const invoicesByDate = new Map(invoices.map(inv => [inv.id, inv.invoice_date]));
    const invoiceIds = invoices.map(inv => inv.id);

    const { data: allDetails, error: detailsError } = await supabase
      .from('sales_inv_dtl_tbl')
      .select('invoice_id, quantity, unit_price, line_total, brand_id, product_id');

    if (detailsError || !allDetails) {
      return [];
    }

    const invoiceIdSet = new Set(invoiceIds);
    const details = allDetails.filter(d => invoiceIdSet.has(d.invoice_id));

    if (details.length === 0) {
      return [];
    }

    const brandIds = [...new Set(details.map(d => d.brand_id).filter(Boolean))];

    const { data: brands, error: brandsError } = await supabase
      .from('brand_master_tbl')
      .select('id, brand_name')
      .in('id', brandIds)
      .eq('is_active', true);

    if (brandsError || !brands) {
      return [];
    }

    const brandsMap = new Map(brands.map(b => [b.id, b]));
    const quarterMap = new Map<string, any>();

    details.forEach((detail: any) => {
      const brandId = detail.brand_id;
      if (!brandId) return;

      const brand = brandsMap.get(brandId);
      if (!brand) return;

      const invoiceDate = invoicesByDate.get(detail.invoice_id);
      if (!invoiceDate) return;

      const date = new Date(invoiceDate);
      const year = date.getFullYear();
      const quarter = Math.floor(date.getMonth() / 3) + 1;
      const period = `${year}-Q${quarter}`;
      const key = `${brandId}_${period}`;

      if (!quarterMap.has(key)) {
        quarterMap.set(key, {
          brand_id: brandId,
          brand_name: brand.brand_name,
          period,
          total_quantity: 0,
          total_amount: 0,
          products: new Set(),
          prices: [],
        });
      }

      const brandData = quarterMap.get(key);
      brandData.total_quantity += detail.quantity || 0;
      brandData.total_amount += detail.line_total || 0;
      brandData.products.add(detail.product_id);
      brandData.prices.push(detail.unit_price || 0);
    });

    const salesData = Array.from(quarterMap.values()).map(q => ({
      brand_id: q.brand_id,
      brand_name: q.brand_name,
      period: q.period,
      total_quantity: q.total_quantity,
      total_amount: q.total_amount,
      product_count: q.products.size,
      avg_price: q.prices.length > 0 ? q.prices.reduce((a: number, b: number) => a + b, 0) / q.prices.length : 0,
    }));

    salesData.sort((a, b) => {
      const brandCompare = a.brand_name.localeCompare(b.brand_name);
      if (brandCompare !== 0) return brandCompare;
      return (b.period || '').localeCompare(a.period || '');
    });

    return salesData;
  };

  const fetchMonthlyDataDirect = async (): Promise<BrandSales[]> => {
    let query = supabase
      .from('sales_inv_hdr_tbl')
      .select('id, invoice_date, branch_id');

    if (branchFilter !== 'all') {
      query = query.eq('branch_id', branchFilter);
    }

    if (dateFrom) {
      query = query.gte('invoice_date', dateFrom);
    }

    if (dateTo) {
      query = query.lte('invoice_date', dateTo);
    }

    const { data: invoices, error: invError } = await query;

    if (invError || !invoices || invoices.length === 0) {
      return [];
    }

    const invoicesByDate = new Map(invoices.map(inv => [inv.id, inv.invoice_date]));
    const invoiceIds = invoices.map(inv => inv.id);

    const { data: allDetails, error: detailsError } = await supabase
      .from('sales_inv_dtl_tbl')
      .select('invoice_id, quantity, unit_price, line_total, brand_id, product_id');

    if (detailsError || !allDetails) {
      return [];
    }

    const invoiceIdSet = new Set(invoiceIds);
    const details = allDetails.filter(d => invoiceIdSet.has(d.invoice_id));

    if (details.length === 0) {
      return [];
    }

    const brandIds = [...new Set(details.map(d => d.brand_id).filter(Boolean))];

    const { data: brands, error: brandsError } = await supabase
      .from('brand_master_tbl')
      .select('id, brand_name')
      .in('id', brandIds)
      .eq('is_active', true);

    if (brandsError || !brands) {
      return [];
    }

    const brandsMap = new Map(brands.map(b => [b.id, b]));
    const monthMap = new Map<string, any>();

    details.forEach((detail: any) => {
      const brandId = detail.brand_id;
      if (!brandId) return;

      const brand = brandsMap.get(brandId);
      if (!brand) return;

      const invoiceDate = invoicesByDate.get(detail.invoice_id);
      if (!invoiceDate) return;

      const date = new Date(invoiceDate);
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const period = `${year}-${month}`;
      const key = `${brandId}_${period}`;

      if (!monthMap.has(key)) {
        monthMap.set(key, {
          brand_id: brandId,
          brand_name: brand.brand_name,
          period,
          total_quantity: 0,
          total_amount: 0,
          products: new Set(),
          prices: [],
        });
      }

      const brandData = monthMap.get(key);
      brandData.total_quantity += detail.quantity || 0;
      brandData.total_amount += detail.line_total || 0;
      brandData.products.add(detail.product_id);
      brandData.prices.push(detail.unit_price || 0);
    });

    const salesData = Array.from(monthMap.values()).map(m => ({
      brand_id: m.brand_id,
      brand_name: m.brand_name,
      period: m.period,
      total_quantity: m.total_quantity,
      total_amount: m.total_amount,
      product_count: m.products.size,
      avg_price: m.prices.length > 0 ? m.prices.reduce((a: number, b: number) => a + b, 0) / m.prices.length : 0,
    }));

    salesData.sort((a, b) => {
      const brandCompare = a.brand_name.localeCompare(b.brand_name);
      if (brandCompare !== 0) return brandCompare;
      return (b.period || '').localeCompare(a.period || '');
    });

    return salesData;
  };

  const exportToCSV = () => {
    const headers = viewType === 'summary'
      ? ['Brand Name', 'Products', 'Total Quantity', 'Total Sales', 'Avg Price']
      : ['Period', 'Brand Name', 'Products', 'Total Quantity', 'Total Sales', 'Avg Price'];

    const rows = filteredSales.map(brand =>
      viewType === 'summary'
        ? [
            brand.brand_name,
            brand.product_count,
            brand.total_quantity,
            brand.total_amount.toFixed(2),
            brand.avg_price.toFixed(2),
          ]
        : [
            brand.period || '',
            brand.brand_name,
            brand.product_count,
            brand.total_quantity,
            brand.total_amount.toFixed(2),
            brand.avg_price.toFixed(2),
          ]
    );

    const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brand_wise_insights_${viewType}_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const totals = {
    totalQuantity: filteredSales.reduce((sum, b) => sum + b.total_quantity, 0),
    totalAmount: filteredSales.reduce((sum, b) => sum + b.total_amount, 0),
    totalProducts: filteredSales.reduce((sum, b) => sum + b.product_count, 0),
  };

  try {
    const jsx = (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Brand-Wise Insights</h1>
          <p className="text-slate-600">Performance analytics across product brands</p>
        </div>
        <button
          type="button"
          onClick={exportToCSV}
          disabled={filteredSales.length === 0}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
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
          <p className="text-3xl font-bold">{viewType === 'summary' ? filteredSales.length : new Set(filteredSales.map(s => s.brand_id)).size}</p>
        </div>

        <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-green-100 text-sm">Total Products</p>
            <Package className="w-5 h-5 text-green-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalProducts}</p>
        </div>

        <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-purple-100 text-sm">Units Sold</p>
            <TrendingUp className="w-5 h-5 text-purple-200" />
          </div>
          <p className="text-3xl font-bold">{totals.totalQuantity.toLocaleString()}</p>
        </div>

        <div className="bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl p-6 text-white shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p className="text-orange-100 text-sm">Total Revenue</p>
          </div>
          <p className="text-3xl font-bold">₹{(totals.totalAmount / 1000).toFixed(1)}K</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 mb-6">
        <div className="p-4 border-b border-slate-200">
          <div className="flex items-center gap-3 mb-4">
            <BarChart3 className="w-5 h-5 text-slate-600" />
            <span className="text-sm font-medium text-slate-700">View Type:</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setViewType('summary')}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition ${
                  viewType === 'summary'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Summary
              </button>
              <button
                type="button"
                onClick={() => setViewType('quarterly')}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition ${
                  viewType === 'quarterly'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Quarterly
              </button>
              <button
                type="button"
                onClick={() => setViewType('monthly')}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition ${
                  viewType === 'monthly'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Monthly
              </button>
            </div>
          </div>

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
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                placeholder="From Date"
              />
            </div>

            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                placeholder="To Date"
              />
            </div>

            <button
              type="button"
              onClick={handleLoadData}
              disabled={loading}
              className={`px-6 py-2 ${exportOnly ? 'bg-green-600 hover:bg-green-700' : 'bg-blue-600 hover:bg-blue-700'} text-white rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2`}
            >
              {loading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  {exportOnly ? 'Exporting...' : 'Loading...'}
                </>
              ) : (
                <>
                  {exportOnly ? <Download className="w-4 h-4" /> : null}
                  {exportOnly ? 'Export Data' : 'Load Data'}
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 px-1">
            <input
              type="checkbox"
              id="exportOnly"
              checked={exportOnly}
              onChange={(e) => setExportOnly(e.target.checked)}
              className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-2 focus:ring-blue-500"
            />
            <label htmlFor="exportOnly" className="text-sm text-slate-700 cursor-pointer select-none">
              Export data directly (don't load on page)
            </label>
          </div>
        </div>

        <div className="p-4">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-slate-700">Rank</th>
                  {viewType !== 'summary' && (
                    <th className="text-left py-3 px-4 text-sm font-semibold text-slate-700">Period</th>
                  )}
                  <th className="text-left py-3 px-4 text-sm font-semibold text-slate-700">Brand Name</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Products</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Quantity Sold</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Total Sales</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Avg Price</th>
                  <th className="text-right py-3 px-4 text-sm font-semibold text-slate-700">Market Share</th>
                </tr>
              </thead>
              <tbody>
                {filteredSales.map((brand, index) => {
                  try {
                    const marketShare = (brand.total_amount / totals.totalAmount) * 100;

                    return (
                      <tr key={`${brand.brand_id}_${brand.period || 'summary'}_${index}`} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 px-4 text-sm text-slate-600">#{index + 1}</td>
                      {viewType !== 'summary' && (
                        <td className="py-3 px-4 text-sm text-slate-600">{brand.period}</td>
                      )}
                      <td className="py-3 px-4 text-sm font-medium text-slate-700">{brand.brand_name}</td>
                      <td className="py-3 px-4 text-sm text-right text-slate-600">{brand.product_count}</td>
                      <td className="py-3 px-4 text-sm text-right text-slate-600">{brand.total_quantity.toLocaleString()}</td>
                      <td className="py-3 px-4 text-sm text-right font-medium text-slate-700">
                        ₹{brand.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-sm text-right text-slate-600">
                        ₹{brand.avg_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-sm text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-20 bg-slate-200 rounded-full h-2">
                            <div
                              className="bg-blue-600 h-2 rounded-full"
                              style={{ width: `${marketShare}%` }}
                            ></div>
                          </div>
                          <span className="text-xs font-medium text-slate-600">{marketShare.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                    );
                  } catch (err) {
                    console.error('❌ Error rendering row', index, ':', err, brand);
                    return null;
                  }
                })}
              </tbody>
            </table>

            {filteredSales.length === 0 && !loading && (
              <div className="text-center py-12 text-slate-500">
                <p className="text-lg font-medium">No brand data found</p>
                <p className="text-sm mt-1">Click "Load Data" to fetch data with your filters</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
    );

    return jsx;
  } catch (renderError) {
    console.error('💥 FATAL RENDER ERROR:', renderError);
    return <div className="p-8 text-red-600">Error rendering component: {String(renderError)}</div>;
  }
}
