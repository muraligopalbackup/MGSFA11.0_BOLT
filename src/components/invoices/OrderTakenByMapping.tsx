import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Users, Calendar, Filter, Save, CheckSquare, Square, Search } from 'lucide-react';
import PageHeader from '../shared/PageHeader';

interface Invoice {
  id: string;
  invoice_no: string;
  invoice_date: string;
  customer_id: string;
  total_amount: number;
  order_taken_by: string | null;
  customer_master_tbl?: {
    customer_name: string;
  };
  user_master_tbl?: {
    full_name: string;
  };
}

interface User {
  id: string;
  full_name: string;
  mobile_no: string;
}

interface Route {
  id: string;
  route_name: string;
  route_code: string;
}

interface Customer {
  id: string;
  customer_name: string;
  customer_code: string;
}

export default function OrderTakenByMapping() {
  const [activeTab, setActiveTab] = useState<'unmapped' | 'mapped'>('unmapped');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedInvoices, setSelectedInvoices] = useState<Set<string>>(new Set());
  const [selectedUser, setSelectedUser] = useState('');

  const [filters, setFilters] = useState({
    dateFrom: '',
    dateTo: '',
    customerId: 'all',
    routeId: 'all',
    invoiceNo: ''
  });

  useEffect(() => {
    fetchUsers();
    fetchRoutes();
    fetchCustomers();
  }, []);

  const fetchUsers = async () => {
    try {
      const { data, error } = await supabase
        .from('user_master_tbl')
        .select('id, full_name, mobile_no')
        .eq('is_active', true)
        .order('full_name');

      if (error) {
        console.error('Error fetching users:', error);
        alert(`Failed to load users: ${error.message}`);
        return;
      }

      if (data) setUsers(data);
    } catch (error: any) {
      console.error('Error fetching users:', error);
      alert(`Failed to load users: ${error.message || 'Unknown error'}`);
    }
  };

  const fetchRoutes = async () => {
    try {
      const { data, error } = await supabase
        .from('route_master_tbl')
        .select('id, route_name, route_code')
        .eq('is_active', true)
        .order('route_name');

      if (error) {
        console.error('Error fetching routes:', error);
        return;
      }

      if (data) setRoutes(data);
    } catch (error: any) {
      console.error('Error fetching routes:', error);
    }
  };

  const fetchCustomers = async () => {
    try {
      const { data, error } = await supabase
        .from('customer_master_tbl')
        .select('id, customer_name, customer_code')
        .eq('is_active', true)
        .order('customer_name');

      if (error) {
        console.error('Error fetching customers:', error);
        return;
      }

      if (data) setCustomers(data);
    } catch (error: any) {
      console.error('Error fetching customers:', error);
    }
  };

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('sales_inv_hdr_tbl')
        .select(`
          id,
          invoice_no,
          invoice_date,
          customer_id,
          total_amount,
          order_taken_by,
          customer_master_tbl!customer_id(customer_name),
          user_master_tbl!order_taken_by(full_name)
        `)
        .order('invoice_date', { ascending: false });

      if (activeTab === 'unmapped') {
        query = query.is('order_taken_by', null);
      } else {
        query = query.not('order_taken_by', 'is', null);
      }

      if (filters.dateFrom) {
        query = query.gte('invoice_date', filters.dateFrom);
      }

      if (filters.dateTo) {
        query = query.lte('invoice_date', filters.dateTo);
      }

      if (filters.customerId !== 'all') {
        query = query.eq('customer_id', filters.customerId);
      }

      if (filters.invoiceNo.trim()) {
        query = query.ilike('invoice_no', `%${filters.invoiceNo.trim()}%`);
      }

      if (filters.routeId !== 'all') {
        const { data: routeCustomers } = await supabase
          .from('route_customer_mapping_tbl')
          .select('customer_id')
          .eq('route_id', filters.routeId)
          .eq('is_active', true);

        if (routeCustomers && routeCustomers.length > 0) {
          const customerIds = routeCustomers.map(rc => rc.customer_id);
          query = query.in('customer_id', customerIds);
        } else {
          setInvoices([]);
          setLoading(false);
          return;
        }
      }

      const { data, error } = await query;

      if (error) throw error;
      if (data) {
        setInvoices(data as any);
      }
    } catch (error: any) {
      console.error('Error fetching invoices:', error);
      alert(`Failed to fetch invoices: ${error.message || 'Unknown error'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectAll = () => {
    if (selectedInvoices.size === invoices.length) {
      setSelectedInvoices(new Set());
    } else {
      setSelectedInvoices(new Set(invoices.map(inv => inv.id)));
    }
  };

  const handleToggleInvoice = (invoiceId: string) => {
    const newSelected = new Set(selectedInvoices);
    if (newSelected.has(invoiceId)) {
      newSelected.delete(invoiceId);
    } else {
      newSelected.add(invoiceId);
    }
    setSelectedInvoices(newSelected);
  };

  const handleSubmitMapping = async () => {
    if (selectedInvoices.size === 0) {
      alert('Please select at least one invoice');
      return;
    }

    if (!selectedUser) {
      alert('Please select a user');
      return;
    }

    if (!confirm(`Map ${selectedInvoices.size} invoice(s) to the selected user?`)) {
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from('sales_inv_hdr_tbl')
        .update({ order_taken_by: selectedUser })
        .in('id', Array.from(selectedInvoices));

      if (error) throw error;

      alert('Invoices mapped successfully');
      setSelectedInvoices(new Set());
      setSelectedUser('');
      fetchInvoices();
    } catch (error) {
      console.error('Error mapping invoices:', error);
      alert('Failed to map invoices');
    } finally {
      setLoading(false);
    }
  };

  const handleClearFilters = () => {
    setFilters({
      dateFrom: '',
      dateTo: '',
      customerId: 'all',
      routeId: 'all',
      invoiceNo: ''
    });
  };

  return (
    <div className="max-w-7xl mx-auto">
      <PageHeader
        title="Order Taken By Mapping"
        description="Map field staff to sales invoices"
        icon={Users}
      />

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="w-5 h-5 text-gray-600" />
          <h3 className="text-lg font-semibold text-gray-900">Filters</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              From Date
            </label>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              To Date
            </label>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Route
            </label>
            <select
              value={filters.routeId}
              onChange={(e) => setFilters({ ...filters, routeId: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Routes</option>
              {routes.map(route => (
                <option key={route.id} value={route.id}>
                  {route.route_code} - {route.route_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Customer
            </label>
            <select
              value={filters.customerId}
              onChange={(e) => setFilters({ ...filters, customerId: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Customers</option>
              {customers.map(customer => (
                <option key={customer.id} value={customer.id}>
                  {customer.customer_code} - {customer.customer_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Invoice Number
            </label>
            <input
              type="text"
              value={filters.invoiceNo}
              onChange={(e) => setFilters({ ...filters, invoiceNo: e.target.value })}
              placeholder="Search invoice..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-end gap-2 col-span-1 md:col-span-2">
            <button
              onClick={fetchInvoices}
              disabled={loading}
              className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              <Search className="w-4 h-4" />
              Load Invoices
            </button>
            <button
              onClick={handleClearFilters}
              className="flex-1 px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'unmapped' && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Select User (Order Taken By)
              </label>
              <select
                value={selectedUser}
                onChange={(e) => setSelectedUser(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                disabled={selectedInvoices.size === 0}
              >
                <option value="">Select User</option>
                {users.map(user => (
                  <option key={user.id} value={user.id}>
                    {user.full_name} - {user.mobile_no}
                  </option>
                ))}
              </select>
            </div>
            <div className="pt-6">
              <button
                onClick={handleSubmitMapping}
                disabled={selectedInvoices.size === 0 || !selectedUser || loading}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                Map ({selectedInvoices.size})
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="border-b border-gray-200">
          <div className="flex">
            <button
              onClick={() => {
                setActiveTab('unmapped');
                setSelectedInvoices(new Set());
                setInvoices([]);
              }}
              className={`flex-1 px-6 py-3 text-sm font-medium transition-colors ${
                activeTab === 'unmapped'
                  ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              Unmapped Invoices
            </button>
            <button
              onClick={() => {
                setActiveTab('mapped');
                setSelectedInvoices(new Set());
                setInvoices([]);
              }}
              className={`flex-1 px-6 py-3 text-sm font-medium transition-colors ${
                activeTab === 'mapped'
                  ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              Mapped Invoices
            </button>
          </div>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="text-center py-12">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              <p className="mt-2 text-gray-600">Loading invoices...</p>
            </div>
          ) : invoices.length === 0 ? (
            <div className="text-center py-12">
              <Calendar className="w-12 h-12 text-gray-400 mx-auto mb-3" />
              <p className="text-gray-600">No invoices found</p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm text-gray-600">
                  Showing {invoices.length} invoice(s)
                  {selectedInvoices.size > 0 && ` • ${selectedInvoices.size} selected`}
                </p>
                {activeTab === 'unmapped' && (
                  <button
                    onClick={handleSelectAll}
                    className="text-sm text-blue-600 hover:text-blue-700 font-medium"
                  >
                    {selectedInvoices.size === invoices.length ? 'Deselect All' : 'Select All'}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      {activeTab === 'unmapped' && (
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          <button
                            onClick={handleSelectAll}
                            className="flex items-center justify-center w-5 h-5"
                          >
                            {selectedInvoices.size === invoices.length ? (
                              <CheckSquare className="w-5 h-5 text-blue-600" />
                            ) : (
                              <Square className="w-5 h-5 text-gray-400" />
                            )}
                          </button>
                        </th>
                      )}
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Date
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Invoice No
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Customer Name
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Amount
                      </th>
                      {activeTab === 'mapped' && (
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Order Taken By
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {invoices.map((invoice) => (
                      <tr
                        key={invoice.id}
                        className={`hover:bg-gray-50 transition-colors ${
                          selectedInvoices.has(invoice.id) ? 'bg-blue-50' : ''
                        }`}
                      >
                        {activeTab === 'unmapped' && (
                          <td className="px-4 py-3">
                            <button
                              onClick={() => handleToggleInvoice(invoice.id)}
                              className="flex items-center justify-center w-5 h-5"
                            >
                              {selectedInvoices.has(invoice.id) ? (
                                <CheckSquare className="w-5 h-5 text-blue-600" />
                              ) : (
                                <Square className="w-5 h-5 text-gray-400" />
                              )}
                            </button>
                          </td>
                        )}
                        <td className="px-4 py-3 text-sm text-gray-900">
                          {new Date(invoice.invoice_date).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-sm font-medium text-gray-900">
                          {invoice.invoice_no}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-900">
                          {invoice.customer_master_tbl?.customer_name || '-'}
                        </td>
                        <td className="px-4 py-3 text-sm text-right font-medium text-gray-900">
                          ₹{invoice.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        {activeTab === 'mapped' && (
                          <td className="px-4 py-3 text-sm text-gray-900">
                            {invoice.user_master_tbl?.full_name || '-'}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
