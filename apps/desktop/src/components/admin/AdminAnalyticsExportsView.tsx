import React, { useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, Printer, Save } from 'lucide-react';
import { computeFinancialSummary } from '@mms/shared-validation';
import { generateDocumentTransaction } from '@mms/shared-firebase';
import type {
  BusinessSettings,
  Customer,
  Department,
  DocumentReceipt,
  DocumentType,
  ExpenseRecord,
  InventoryItem,
  InventoryTransaction,
  Order,
  PaymentRecord,
  ProductionHistoryEntry,
  UserProfile,
} from '@mms/shared-types';
import { DocumentPreviewModal } from '@/components/documents/DocumentPreviewModal';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  buildReportRows,
  downloadExportFile,
  type ExportFormat,
  type ExportReportType,
} from '@/lib/exportReports';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Label,
  Select,
} from '@/components/ui/primitives';
import { formatCurrency, formatDate } from '@/lib/utils';

type AnalyticsTab = 'sales' | 'financials' | 'exports' | 'operational';

export function AdminAnalyticsExportsView({
  mode,
  orders,
  customers,
  payments,
  expenses,
  workers,
  departments,
  inventory,
  inventoryTransactions,
  productionHistory,
  receipts,
  settings,
  onSelectOrder,
}: {
  mode: 'analytics_reports' | 'documents' | 'settings';
  orders: Order[];
  customers: Customer[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  workers: UserProfile[];
  departments: Department[];
  inventory: InventoryItem[];
  inventoryTransactions: InventoryTransaction[];
  productionHistory: ProductionHistoryEntry[];
  receipts: DocumentReceipt[];
  settings: BusinessSettings | null;
  onSelectOrder: (o: Order) => void;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const currency = settings?.currencySymbol || '₹';

  const [tab, setTab] = useState<AnalyticsTab>('sales');
  const [previewDoc, setPreviewDoc] = useState<{
    type: DocumentType;
    number: string;
    order: Order;
    payment?: PaymentRecord | null;
  } | null>(null);
  const [reportType, setReportType] = useState<ExportReportType>('all_orders');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [settingsForm, setSettingsForm] = useState({
    businessName: settings?.businessName || 'Mattress Manufacturing Co.',
    address: settings?.address || '',
    phone: settings?.phone || '',
    email: settings?.email || '',
    gstin: settings?.gstin || '',
    gstEnabled: settings?.gstEnabled ?? true,
    defaultGstRate: settings?.defaultGstRate ?? 18,
    currencySymbol: settings?.currencySymbol || '₹',
    orderPrefix: settings?.orderPrefix || 'ORD',
    paymentReceiptPrefix: settings?.paymentReceiptPrefix || 'RCPT',
    orderConfirmationPrefix: settings?.orderConfirmationPrefix || 'OCF',
    packingSlipPrefix: settings?.packingSlipPrefix || 'PSL',
  });

  const filteredOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (startDate && o.orderDate < startDate) return false;
        if (endDate && o.orderDate > endDate) return false;
        return true;
      }),
    [orders, startDate, endDate]
  );

  const filteredPayments = useMemo(
    () =>
      payments.filter((p) => {
        if (startDate && p.paymentDate < startDate) return false;
        if (endDate && p.paymentDate > endDate) return false;
        return true;
      }),
    [payments, startDate, endDate]
  );

  const filteredExpenses = useMemo(
    () =>
      expenses.filter((e) => {
        if (startDate && e.expenseDate < startDate) return false;
        if (endDate && e.expenseDate > endDate) return false;
        return true;
      }),
    [expenses, startDate, endDate]
  );

  const financials = useMemo(
    () =>
      computeFinancialSummary({
        orders: filteredOrders,
        payments: filteredPayments,
        expenses: filteredExpenses,
      }),
    [filteredOrders, filteredPayments, filteredExpenses]
  );

  const salesTrends = useMemo(() => {
    const map = new Map<string, { date: string; orderValue: number; collected: number }>();
    for (const o of filteredOrders.filter((x) => x.orderStatus !== 'Cancelled')) {
      const cur = map.get(o.orderDate) ?? { date: o.orderDate.slice(5), orderValue: 0, collected: 0 };
      cur.orderValue += o.grandTotal;
      map.set(o.orderDate, cur);
    }
    for (const p of filteredPayments) {
      const cur = map.get(p.paymentDate) ?? { date: p.paymentDate.slice(5), orderValue: 0, collected: 0 };
      cur.collected += p.type === 'payment' ? p.amount : -p.amount;
      map.set(p.paymentDate, cur);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
  }, [filteredOrders, filteredPayments]);

  const topSizes = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of filteredOrders.filter((x) => x.orderStatus !== 'Cancelled')) {
      for (const it of o.items) {
        const key = `${it.length}x${it.breadth}x${it.height}`;
        map.set(key, (map.get(key) ?? 0) + it.quantity);
      }
    }
    return Array.from(map.entries())
      .map(([size, qty]) => ({ size, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);
  }, [filteredOrders]);

  const topQualities = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of filteredOrders.filter((x) => x.orderStatus !== 'Cancelled')) {
      for (const it of o.items) {
        map.set(it.quality, (map.get(it.quality) ?? 0) + it.quantity);
      }
    }
    return Array.from(map.entries())
      .map(([quality, qty]) => ({ quality, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);
  }, [filteredOrders]);

  const repeatCustomersCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of filteredOrders.filter((x) => x.orderStatus !== 'Cancelled')) {
      counts.set(o.customerId, (counts.get(o.customerId) ?? 0) + 1);
    }
    return Array.from(counts.values()).filter((c) => c > 1).length;
  }, [filteredOrders]);

  const avgOrderValue = useMemo(() => {
    const active = filteredOrders.filter((o) => o.orderStatus !== 'Cancelled');
    if (active.length === 0) return 0;
    return active.reduce((s, o) => s + o.grandTotal, 0) / active.length;
  }, [filteredOrders]);

  const handleExport = (format: ExportFormat) => {
    const rows = buildReportRows({
      reportType,
      orders,
      customers,
      payments,
      workers,
      inventory,
      productionHistory,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
    downloadExportFile(rows, `${reportType}_${new Date().toISOString().slice(0, 10)}`, format);
    toast('Report Exported', `Downloaded ${rows.length} rows as ${format.toUpperCase()}.`, 'success');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !profile) return;
    await setDoc(
      doc(db, 'businessSettings', 'default'),
      {
        id: 'default',
        ...settingsForm,
        currencyCode: 'INR',
        updatedAt: new Date().toISOString(),
        updatedBy: profile.uid,
      },
      { merge: true }
    );
    toast('Settings Saved', 'Business & GST settings updated.', 'success');
  };

  if (mode === 'settings') {
    return (
      <div className="max-w-3xl space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Business &amp; Tax Settings</h1>
          <p className="text-xs text-slate-500">
            Configure GST calculation rules, branding, and sequential document numbering prefixes
          </p>
        </div>
        <Card>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label>Business Name</Label>
                <Input
                  value={settingsForm.businessName}
                  onChange={(e) => setSettingsForm({ ...settingsForm, businessName: e.target.value })}
                />
              </div>
              <div>
                <Label>GSTIN</Label>
                <Input
                  value={settingsForm.gstin}
                  onChange={(e) => setSettingsForm({ ...settingsForm, gstin: e.target.value.toUpperCase() })}
                />
              </div>
              <div>
                <Label>Phone</Label>
                <Input
                  value={settingsForm.phone}
                  onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })}
                />
              </div>
              <div>
                <Label>Email</Label>
                <Input
                  value={settingsForm.email}
                  onChange={(e) => setSettingsForm({ ...settingsForm, email: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <Label>Factory Address</Label>
                <Input
                  value={settingsForm.address}
                  onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
                />
              </div>
              <div className="flex items-center gap-2 pt-4">
                <input
                  id="gst-enabled"
                  type="checkbox"
                  checked={settingsForm.gstEnabled}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, gstEnabled: e.target.checked })
                  }
                />
                <label htmlFor="gst-enabled" className="text-xs font-medium text-slate-700">
                  Enable GST Calculation on Orders
                </label>
              </div>
              <div>
                <Label>Default GST Rate (%)</Label>
                <Input
                  type="number"
                  value={settingsForm.defaultGstRate}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, defaultGstRate: Number(e.target.value) || 0 })
                  }
                />
              </div>
              <div className="md:col-span-2 flex justify-end">
                <Button type="submit">
                  <Save className="h-4 w-4" />
                  Save Settings
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (mode === 'documents') {
    const handleQuickDoc = async (order: Order, type: DocumentType) => {
      if (!db || !profile) return;
      try {
        const rec = await generateDocumentTransaction({
          db,
          actor: profile,
          orderId: order.id,
          documentType: type,
        });
        const payment = payments.find((p) => p.orderId === order.id) ?? null;
        setPreviewDoc({ type, number: rec.documentNumber, order, payment });
      } catch (err: unknown) {
        toast('Document Error', err instanceof Error ? err.message : 'Failed', 'error');
      }
    };

    const handleOpenExistingReceipt = (r: DocumentReceipt) => {
      const order = orders.find((o) => o.id === r.orderId);
      if (!order) {
        toast('Order Not Found', 'Associated order is unavailable.', 'error');
        return;
      }
      const payment = r.paymentId
        ? payments.find((p) => p.id === r.paymentId) ?? null
        : payments.find((p) => p.orderId === order.id) ?? null;
      setPreviewDoc({
        type: r.documentType,
        number: r.documentNumber,
        order,
        payment,
      });
    };

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Receipt &amp; Document Centre</h1>
          <p className="text-xs text-slate-500">
            View issued receipts or generate Customer Payment Receipts, Order Confirmations, and A5 Packing Slips
          </p>
        </div>

        {/* Issued Receipts & Documents */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">
              Issued Receipts &amp; Packing Slips ({receipts.length})
            </h2>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-slate-100">
            {receipts.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">
                No documents generated yet.
              </p>
            ) : (
              receipts.map((r) => (
                <div key={r.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      <span className="font-mono text-blue-700">{r.documentNumber}</span> -{' '}
                      {r.documentType === 'payment_receipt'
                        ? 'Payment Receipt'
                        : r.documentType === 'order_confirmation'
                          ? 'Order Confirmation'
                          : 'A5 Packing Slip'}
                    </p>
                    <p className="text-slate-500">
                      Order {r.orderNumber} • {r.customerName} • {formatDate(r.generatedAt)}
                      {typeof r.amount === 'number' ? ` • ${formatCurrency(r.amount, currency)}` : ''}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenExistingReceipt(r)}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    View / Print
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Orders Document Generator */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">
              Generate Documents for Orders ({orders.length})
            </h2>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-slate-100">
            {orders.slice(0, 20).map((o) => (
              <div
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {o.orderNumber} - {o.customerBusinessName || o.customerName}
                  </p>
                  <p className="text-slate-500">
                    {formatDate(o.orderDate)} • {o.totalQuantity} units • {o.paymentStatus}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleQuickDoc(o, 'packing_slip')}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Packing Slip
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleQuickDoc(o, 'order_confirmation')}
                  >
                    Order Confirmation
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => onSelectOrder(o)}>
                    Order Details
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {previewDoc && (
          <DocumentPreviewModal
            open={Boolean(previewDoc)}
            onClose={() => setPreviewDoc(null)}
            documentType={previewDoc.type}
            documentNumber={previewDoc.number}
            order={previewDoc.order}
            payment={previewDoc.payment}
            settings={settings}
          />
        )}
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const delayedCount = orders.filter(
    (o) =>
      o.expectedDeliveryDate < today &&
      o.orderStatus !== 'Completed' &&
      o.orderStatus !== 'Dispatched' &&
      o.orderStatus !== 'Cancelled'
  ).length;
  const lowStockList = inventory.filter((i) => i.currentStock <= i.minimumStock);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Analytics &amp; Reports</h1>
          <p className="text-xs text-slate-500">
            Unified sales analytics, verified financial statements, Excel/CSV exports, and operational reports
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            className="w-36"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Input
            type="date"
            className="w-36"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
      </div>

      {/* 4 Internal Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            ['sales', 'Sales Analytics'],
            ['financials', 'Financial Reports'],
            ['exports', 'Data Exports'],
            ['operational', 'Operational Reports'],
          ] as [AnalyticsTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
              tab === key
                ? 'bg-[#2454D6] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'sales' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Gross Sales</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {formatCurrency(financials.grossSales, currency)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Collected Revenue</p>
                <p className="mt-1 text-lg font-bold text-emerald-700">
                  {formatCurrency(financials.netCollectedRevenue, currency)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Average Order Value</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {formatCurrency(avgOrderValue, currency)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Repeat Customers</p>
                <p className="mt-1 text-lg font-bold text-slate-900">{repeatCustomersCount}</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-900">
                  Sales &amp; Revenue Trends
                </h2>
              </CardHeader>
              <CardContent className="h-64">
                {salesTrends.length === 0 ? (
                  <p className="flex h-full items-center justify-center text-xs text-slate-400">
                    No order/payment records in this date range.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={salesTrends}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="orderValue" name="Order Value" stroke="#2454D6" strokeWidth={2} />
                      <Line type="monotone" dataKey="collected" name="Collected" stroke="#059669" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-900">
                  Best-Selling Mattress Sizes &amp; Qualities
                </h2>
              </CardHeader>
              <CardContent className="h-64">
                {topSizes.length === 0 ? (
                  <p className="flex h-full items-center justify-center text-xs text-slate-400">
                    No product sales data yet.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topSizes}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="size" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="qty" name="Units" fill="#2454D6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {topQualities.length > 0 && (
            <Card>
              <CardContent className="p-4 flex flex-wrap gap-2 items-center">
                <span className="text-xs font-semibold text-slate-600">Top Qualities:</span>
                {topQualities.map((q) => (
                  <Badge key={q.quality} tone="blue">
                    {q.quality}: {q.qty} units
                  </Badge>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === 'financials' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Gross Sales', value: formatCurrency(financials.grossSales, currency) },
              { label: 'Discounts', value: formatCurrency(financials.discounts, currency) },
              { label: 'Taxes (GST)', value: formatCurrency(financials.taxes, currency) },
              { label: 'Net Order Value', value: formatCurrency(financials.netOrderValue, currency) },
              { label: 'Payments Collected', value: formatCurrency(financials.paymentsCollected, currency) },
              { label: 'Refunds', value: formatCurrency(financials.refunds, currency) },
              { label: 'Net Collected Revenue', value: formatCurrency(financials.netCollectedRevenue, currency) },
              { label: 'Outstanding Balances', value: formatCurrency(financials.outstandingBalances, currency) },
              {
                label: 'Estimated Costs',
                value:
                  financials.estimatedCosts !== null
                    ? formatCurrency(financials.estimatedCosts, currency)
                    : 'No cost data recorded',
              },
              {
                label: 'Actual Expenses',
                value:
                  financials.actualExpenses !== null
                    ? formatCurrency(financials.actualExpenses, currency)
                    : 'No expense records',
              },
              {
                label: 'Net Profit',
                value:
                  financials.profit !== null
                    ? formatCurrency(financials.profit, currency)
                    : 'Insufficient real cost/expense data',
              },
            ].map((m) => (
              <Card key={m.label}>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-slate-500">{m.label}</p>
                  <p className="mt-1.5 text-lg font-bold text-slate-900">{m.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold text-slate-900">Customer Payment Ledger</h2>
            </CardHeader>
            <CardContent className="p-0 divide-y divide-slate-100 text-xs">
              {filteredPayments.length === 0 ? (
                <p className="p-6 text-center text-slate-400">No payment records in this period.</p>
              ) : (
                filteredPayments.slice(0, 20).map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-5 py-3">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {p.paymentNumber} - {p.orderNumber} ({p.customerName})
                      </p>
                      <p className="text-slate-500">
                        {p.method} • {formatDate(p.paymentDate)} • Receipt: {p.receiptNumber || '-'}
                      </p>
                    </div>
                    <span className="font-bold text-emerald-700">
                      {p.type === 'refund' ? '-' : '+'}
                      {formatCurrency(p.amount, currency)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'exports' && (
        <Card className="max-w-3xl">
          <CardContent className="space-y-4 p-5">
            <div>
              <Label>Select Report Dataset</Label>
              <Select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as ExportReportType)}
              >
                <option value="all_orders">All Orders</option>
                <option value="date_wise_sales">Date-wise Sales</option>
                <option value="customer_wise_sales">Customer-wise Sales</option>
                <option value="product_wise_sales">Product-wise Sales</option>
                <option value="worker_performance">Worker Performance</option>
                <option value="production_reports">Production Reports</option>
                <option value="inventory_reports">Inventory Reports</option>
                <option value="pending_payments">Pending Payments</option>
                <option value="completed_orders">Completed Orders</option>
              </Select>
            </div>
            <div className="flex gap-3">
              <Button onClick={() => handleExport('xlsx')}>
                <FileSpreadsheet className="h-4 w-4" />
                Download Excel (.xlsx)
              </Button>
              <Button variant="outline" onClick={() => handleExport('csv')}>
                <Download className="h-4 w-4" />
                Download CSV (.csv)
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'operational' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Delayed Production</p>
                <p className="mt-1 text-xl font-bold text-red-700">{delayedCount}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Low-Stock Materials</p>
                <p className="mt-1 text-xl font-bold text-amber-700">{lowStockList.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Inventory Movements</p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {inventoryTransactions.length}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Active Departments</p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {departments.filter((d) => d.active).length}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold text-slate-900">
                Department-wise Production &amp; Worker Workload
              </h2>
            </CardHeader>
            <CardContent className="divide-y divide-slate-100 p-0 text-xs">
              {departments.map((d) => {
                const count = orders.filter(
                  (o) => o.assignedDepartmentId === d.id && o.orderStatus !== 'Cancelled'
                ).length;
                return (
                  <div key={d.id} className="flex justify-between px-5 py-3">
                    <span className="font-medium text-slate-800">{d.name}</span>
                    <span className="font-semibold text-blue-700">{count} orders</span>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
