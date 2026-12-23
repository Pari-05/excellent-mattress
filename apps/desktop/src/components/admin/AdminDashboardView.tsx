import React, { useMemo, useState } from 'react';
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
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Clock,
  IndianRupee,
  ShoppingBag,
} from 'lucide-react';
import { computeFinancialSummary } from '@mms/shared-validation';
import type {
  BusinessSettings,
  Department,
  ExpenseRecord,
  Order,
  PaymentRecord,
} from '@mms/shared-types';
import { Badge, Button, Card, CardContent, CardHeader, Input, Select } from '@/components/ui/primitives';
import { formatCurrency, formatDate } from '@/lib/utils';

type DatePreset = 'today' | '7d' | '30d' | 'month' | 'custom';

export function AdminDashboardView({
  orders,
  departments,
  payments,
  expenses,
  settings,
  onSelectOrder,
  onOpenDepartmentProduction,
  onOpenAllOrders,
}: {
  orders: Order[];
  departments: Department[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  settings: BusinessSettings | null;
  onSelectOrder: (order: Order) => void;
  onOpenDepartmentProduction: (departmentId: string) => void;
  onOpenAllOrders: (tab?: 'all' | 'open' | 'urgent' | 'hold' | 'cancelled' | 'completed') => void;
}) {
  const [preset, setPreset] = useState<DatePreset>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const currency = settings?.currencySymbol || '₹';

  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  const { startStr, endStr } = useMemo(() => {
    const now = new Date();
    if (preset === 'today') return { startStr: todayStr, endStr: todayStr };
    if (preset === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      return { startStr: d.toISOString().slice(0, 10), endStr: todayStr };
    }
    if (preset === '30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      return { startStr: d.toISOString().slice(0, 10), endStr: todayStr };
    }
    if (preset === 'month') {
      return { startStr: `${monthPrefix}-01`, endStr: todayStr };
    }
    return { startStr: customStart || '2000-01-01', endStr: customEnd || todayStr };
  }, [preset, customStart, customEnd, todayStr, monthPrefix]);

  const filteredOrders = useMemo(
    () => orders.filter((o) => o.orderDate >= startStr && o.orderDate <= endStr),
    [orders, startStr, endStr]
  );
  const filteredPayments = useMemo(
    () => payments.filter((p) => p.paymentDate >= startStr && p.paymentDate <= endStr),
    [payments, startStr, endStr]
  );
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => e.expenseDate >= startStr && e.expenseDate <= endStr),
    [expenses, startStr, endStr]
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

  const urgentCount = filteredOrders.filter(
    (o) =>
      o.priority === 'Urgent' &&
      o.orderStatus !== 'Cancelled' &&
      o.orderStatus !== 'Dispatched'
  ).length;

  // AREA B: Factory Operations (5 departments in clean structured workflow table)
  const workflowOrder = ['Cutting', 'Stitching', 'Quality Control', 'Packing', 'Dispatch'];
  const activeDepartments = useMemo(() => {
    const active = departments.filter((d) => d.active);
    return [...active].sort((a, b) => {
      const ia = workflowOrder.indexOf(a.name);
      const ib = workflowOrder.indexOf(b.name);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.stageOrder - b.stageOrder;
    });
  }, [departments]);

  const departmentRows = useMemo(() => {
    return activeDepartments.map((dept) => {
      const deptOrders = orders.filter(
        (o) => o.assignedDepartmentId === dept.id && o.orderStatus !== 'Cancelled'
      );
      const active = deptOrders.filter((o) => o.orderStatus === 'In Production').length;
      const pending = deptOrders.filter((o) => o.orderStatus === 'Open').length;
      const completed = deptOrders.filter(
        (o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched'
      ).length;
      const delayed = deptOrders.filter(
        (o) =>
          o.expectedDeliveryDate < todayStr &&
          o.orderStatus !== 'Completed' &&
          o.orderStatus !== 'Dispatched'
      ).length;
      return { dept, active, pending, completed, delayed, total: deptOrders.length };
    });
  }, [activeDepartments, orders, todayStr]);

  // AREA C: Action Centre - "Needs Attention"
  const attentionItems = useMemo(() => {
    const active = orders.filter(
      (o) => o.orderStatus !== 'Cancelled' && o.orderStatus !== 'Dispatched'
    );
    return [
      {
        label: 'Orders waiting for assignment',
        count: active.filter((o) => !o.assignedWorkerIds || o.assignedWorkerIds.length === 0).length,
        severity: 'amber' as const,
        onClick: () => onOpenAllOrders('open'),
      },
      {
        label: 'Orders waiting for worker acceptance',
        count: active.filter((o) => o.productionStage === 'Pending Acceptance').length,
        severity: 'amber' as const,
        onClick: () => onOpenAllOrders('open'),
      },
      {
        label: 'Delayed production',
        count: active.filter(
          (o) => o.expectedDeliveryDate < todayStr && o.orderStatus !== 'Completed'
        ).length,
        severity: 'red' as const,
        onClick: () => onOpenDepartmentProduction('ALL'),
      },
      {
        label: 'Urgent orders',
        count: active.filter((o) => o.priority === 'Urgent').length,
        severity: 'red' as const,
        onClick: () => onOpenAllOrders('urgent'),
      },
      {
        label: 'Orders awaiting quality inspection',
        count: active.filter(
          (o) =>
            o.productionStage === 'Stitching Completed' ||
            o.productionStage === 'Packing Completed'
        ).length,
        severity: 'blue' as const,
        onClick: () => onOpenDepartmentProduction('dept-qc'),
      },
      {
        label: 'Orders awaiting dispatch',
        count: active.filter((o) => o.productionStage === 'Ready for Dispatch').length,
        severity: 'blue' as const,
        onClick: () => onOpenDepartmentProduction('dept-dispatch'),
      },
    ];
  }, [orders, todayStr, onOpenAllOrders, onOpenDepartmentProduction]);

  // AREA D: Recent Orders (6 recent orders)
  const recentOrders = useMemo(() => orders.slice(0, 6), [orders]);

  // AREA E: Business Performance
  const dailyTrendData = useMemo(() => {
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

  const topSizesData = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of filteredOrders.filter((x) => x.orderStatus !== 'Cancelled')) {
      for (const item of o.items) {
        const key = `${item.length}x${item.breadth}x${item.height}`;
        map.set(key, (map.get(key) ?? 0) + item.quantity);
      }
    }
    return Array.from(map.entries())
      .map(([size, qty]) => ({ size, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);
  }, [filteredOrders]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { qty: number; revenue: number }>();
    for (const o of filteredOrders.filter((x) => x.orderStatus !== 'Cancelled')) {
      for (const item of o.items) {
        const cur = map.get(item.productName) ?? { qty: 0, revenue: 0 };
        cur.qty += item.quantity;
        cur.revenue += item.lineTotal;
        map.set(item.productName, cur);
      }
    }
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [filteredOrders]);

  return (
    <div className="space-y-5">
      {/* Page Header + Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Dashboard</h1>
          <p className="text-xs text-slate-500">
            Business health, factory operations, and action items for EXCELLENT CREATION
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-36 h-8 text-xs"
            value={preset}
            onChange={(e) => setPreset(e.target.value as DatePreset)}
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="month">This month</option>
            <option value="custom">Custom range</option>
          </Select>
          {preset === 'custom' && (
            <>
              <Input
                type="date"
                className="w-36 h-8 text-xs"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <Input
                type="date"
                className="w-36 h-8 text-xs"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </>
          )}
        </div>
      </div>

      {/* Top Active Alerts Banner (when bottlenecks exist) */}
      {attentionItems.some((a) => a.count > 0 && a.severity === 'red') && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-[#EFF4FF] px-4 py-2.5 text-xs text-[#172554]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#2454D6]" />
            <span>
              <strong>
                {attentionItems.filter((a) => a.count > 0).reduce((s, a) => s + a.count, 0)} Active
                alerts require your attention
              </strong>{' '}
              - Review urgent orders, unassigned tasks, or delayed production.
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => onOpenAllOrders('urgent')}>
            View Urgent →
          </Button>
        </div>
      )}

      {/* AREA A: BUSINESS HEALTH (4 Calm, Compact KPIs) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Total Orders',
            val: String(filteredOrders.length),
            sub: `Order Value: ${formatCurrency(financials.netOrderValue, currency)}`,
            icon: ShoppingBag,
            tone: 'text-[#2454D6] bg-[#EFF4FF]',
          },
          {
            label: 'Collected Revenue',
            val: formatCurrency(financials.netCollectedRevenue, currency),
            sub: `${filteredPayments.length} payment record(s)`,
            icon: IndianRupee,
            tone: 'text-emerald-700 bg-emerald-50',
          },
          {
            label: 'Outstanding Payments',
            val: formatCurrency(financials.outstandingBalances, currency),
            sub: 'Receivable across active orders',
            icon: Clock,
            tone: 'text-amber-700 bg-amber-50',
          },
          {
            label: 'Urgent Orders',
            val: String(urgentCount),
            sub: 'Active high-priority orders',
            icon: AlertTriangle,
            tone: urgentCount > 0 ? 'text-red-700 bg-red-50' : 'text-slate-600 bg-slate-100',
          },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">{k.label}</span>
                  <span className={`rounded p-1.5 ${k.tone}`}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-1.5 text-xl font-bold text-slate-900">{k.val}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{k.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* AREA B (Factory Operations) + AREA C (Action Centre: Needs Attention) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* AREA B: FACTORY OPERATIONS */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex items-center justify-between py-3 px-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Factory Operations</h2>
              <p className="text-[11px] text-slate-500">
                Click any department to open its filtered production board
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onOpenDepartmentProduction('ALL')}
            >
              View Production Board
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-3 py-2.5 text-right">Active</th>
                  <th className="px-3 py-2.5 text-right">Pending</th>
                  <th className="px-3 py-2.5 text-right">Completed</th>
                  <th className="px-3 py-2.5 text-right">Delayed</th>
                  <th className="px-4 py-2.5 text-right">Board</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departmentRows.map(({ dept, active, pending, completed, delayed }) => (
                  <tr
                    key={dept.id}
                    onClick={() => onOpenDepartmentProduction(dept.id)}
                    className="cursor-pointer hover:bg-slate-50"
                  >
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{dept.name}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-blue-700">{active}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700">{pending}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">{completed}</td>
                    <td className="px-3 py-2.5 text-right">
                      {delayed > 0 ? (
                        <Badge tone="red">{delayed}</Badge>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right text-blue-700">
                      <ArrowRight className="inline h-3.5 w-3.5" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* AREA C: ACTION CENTRE - NEEDS ATTENTION */}
        <Card className="lg:col-span-5">
          <CardHeader className="py-3 px-4">
            <h2 className="text-sm font-semibold text-slate-900">Needs Attention</h2>
            <p className="text-[11px] text-slate-500">
              Actionable bottlenecks requiring supervisor or admin action
            </p>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 p-0">
            {attentionItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs transition-colors hover:bg-slate-50"
              >
                <span className="flex items-center gap-2 text-slate-800">
                  <AlertCircle
                    className={`h-3.5 w-3.5 shrink-0 ${
                      item.count === 0
                        ? 'text-slate-300'
                        : item.severity === 'red'
                          ? 'text-red-600'
                          : item.severity === 'amber'
                            ? 'text-amber-600'
                            : 'text-blue-600'
                    }`}
                  />
                  {item.label}
                </span>
                <Badge
                  tone={
                    item.count === 0
                      ? 'neutral'
                      : item.severity === 'red'
                        ? 'red'
                        : item.severity === 'amber'
                          ? 'amber'
                          : 'blue'
                  }
                >
                  {item.count}
                </Badge>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* AREA D: RECENT ORDERS */}
      <Card>
        <CardHeader className="flex items-center justify-between py-3 px-4">
          <h2 className="text-sm font-semibold text-slate-900">Recent Orders</h2>
          <Button size="sm" variant="outline" onClick={() => onOpenAllOrders('all')}>
            View All Orders
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Order ID</th>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Order Date</th>
                <th className="px-4 py-2.5">Quantity</th>
                <th className="px-4 py-2.5">Priority</th>
                <th className="px-4 py-2.5">Current Stage</th>
                <th className="px-4 py-2.5">Assigned Worker</th>
                <th className="px-4 py-2.5">Expected Delivery</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentOrders.map((o) => (
                <tr
                  key={o.id}
                  onClick={() => onSelectOrder(o)}
                  className="cursor-pointer hover:bg-slate-50"
                >
                  <td className="px-4 py-2.5 font-mono font-semibold text-blue-700">
                    {o.orderNumber}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {o.customerBusinessName || o.customerName}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{formatDate(o.orderDate)}</td>
                  <td className="px-4 py-2.5 font-semibold">{o.totalQuantity}</td>
                  <td className="px-4 py-2.5">
                    <Badge
                      tone={
                        o.priority === 'Urgent'
                          ? 'red'
                          : o.priority === 'Semi-Urgent'
                            ? 'amber'
                            : 'neutral'
                      }
                    >
                      {o.priority}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge tone="blue">{o.productionStage}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {o.assignedWorkerNames[0] || 'Unassigned'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {formatDate(o.expectedDeliveryDate)}
                  </td>
                </tr>
              ))}
              {recentOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-400">
                    No orders recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* AREA E: BUSINESS PERFORMANCE (Secondary Analytics) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="py-3 px-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Business Performance - Order Value vs. Collected Payments
            </h2>
          </CardHeader>
          <CardContent className="h-52">
            {dailyTrendData.length < 2 ? (
              <div className="flex h-full flex-col items-center justify-center rounded border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
                <p className="font-medium">
                  {dailyTrendData.length === 0
                    ? 'No sales or payment records in the selected period.'
                    : `Single-day snapshot (${dailyTrendData[0].date}): Order Value ${formatCurrency(
                        dailyTrendData[0].orderValue,
                        currency
                      )} • Collected ${formatCurrency(dailyTrendData[0].collected, currency)}`}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Trend charts render automatically once data spans multiple days.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyTrendData}>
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
          <CardHeader className="py-3 px-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Top Products &amp; Mattress Sizes
            </h2>
          </CardHeader>
          <CardContent className="space-y-3">
            {topSizesData.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No product or size sales recorded in this period.
              </p>
            ) : (
              <div className="h-28">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topSizesData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" tick={{ fontSize: 10 }} />
                    <YAxis dataKey="size" type="category" width={70} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="qty" name="Units" fill="#2454D6" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {topProducts.length > 0 && (
              <div className="space-y-1 border-t border-slate-100 pt-2 text-xs">
                {topProducts.map((p) => (
                  <div key={p.name} className="flex justify-between">
                    <span className="truncate text-slate-700">{p.name}</span>
                    <span className="font-semibold text-slate-900">
                      {p.qty} units ({formatCurrency(p.revenue, currency)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
