import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  IndianRupee,
  Package,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react-native';
import { computeFinancialSummary } from '@mms/shared-validation';
import type {
  BusinessSettings,
  Department,
  ExpenseRecord,
  Order,
  PaymentRecord,
} from '@mms/shared-types';

type RangeKey = 'today' | '7d' | '30d' | 'month';

const CORE_DEPARTMENTS = [
  { id: 'Cutting', name: 'Cutting', stage: 'Cutting' },
  { id: 'Stitching', name: 'Stitching', stage: 'Stitching' },
  { id: 'Packing', name: 'Packing', stage: 'Packing' },
  { id: 'Quality Control', name: 'Quality Control', stage: 'Quality Checked' },
  { id: 'Dispatch', name: 'Dispatch', stage: 'Ready for Dispatch' },
];

export function DashboardScreen({
  orders,
  payments,
  expenses,
  departments = [],
  settings,
  adminName = 'Administrator',
  onOpenOrders,
  onOpenOrder,
  onOpenProduction,
}: {
  orders: Order[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  departments?: Department[];
  settings: BusinessSettings | null;
  adminName?: string;
  onOpenOrders?: (filter?: string) => void;
  onOpenOrder?: (orderId: string) => void;
  onOpenProduction?: (departmentId?: string) => void;
}) {
  const [range, setRange] = useState<RangeKey>('30d');
  const currency = settings?.currencySymbol || '₹';

  const now = new Date();
  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const formattedDate = now.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const { startStr, endStr } = useMemo(() => {
    const dNow = new Date();
    const todayStr = dNow.toISOString().slice(0, 10);
    if (range === 'today') return { startStr: todayStr, endStr: todayStr };
    if (range === '7d') {
      const d = new Date(dNow);
      d.setDate(d.getDate() - 6);
      return { startStr: d.toISOString().slice(0, 10), endStr: todayStr };
    }
    if (range === '30d') {
      const d = new Date(dNow);
      d.setDate(d.getDate() - 29);
      return { startStr: d.toISOString().slice(0, 10), endStr: todayStr };
    }
    return { startStr: `${todayStr.slice(0, 7)}-01`, endStr: todayStr };
  }, [range]);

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

  const today = now.toISOString().slice(0, 10);
  const todaysOrders = orders.filter(
    (o) => o.orderDate === today && o.orderStatus !== 'Cancelled'
  );
  const urgentOrdersCount = orders.filter(
    (o) =>
      o.priority === 'Urgent' &&
      o.orderStatus !== 'Cancelled' &&
      o.orderStatus !== 'Completed' &&
      o.orderStatus !== 'Dispatched'
  ).length;

  const activeOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.orderStatus !== 'Cancelled' &&
          o.orderStatus !== 'Completed' &&
          o.orderStatus !== 'Dispatched'
      ),
    [orders]
  );

  // Attention buckets
  const waitingAssignment = activeOrders.filter(
    (o) => !o.assignedWorkerIds || o.assignedWorkerIds.length === 0
  ).length;
  const waitingAcceptance = activeOrders.filter(
    (o) =>
      o.assignedWorkerIds &&
      o.assignedWorkerIds.length > 0 &&
      o.productionStage === 'Pending Acceptance'
  ).length;
  const delayedProduction = activeOrders.filter(
    (o) => o.expectedDeliveryDate && o.expectedDeliveryDate < today
  ).length;
  const awaitingQC = activeOrders.filter(
    (o) => o.productionStage === 'Packing Completed'
  ).length;
  const readyForDispatch = activeOrders.filter(
    (o) => o.productionStage === 'Ready for Dispatch'
  ).length;

  const totalAlerts =
    waitingAssignment +
    waitingAcceptance +
    delayedProduction +
    urgentOrdersCount;

  const departmentStats = useMemo(() => {
    const list =
      departments.length > 0
        ? departments.filter((d) => d.active)
        : CORE_DEPARTMENTS.map((d) => ({
            id: d.id,
            name: d.name,
            active: true,
          }));

    return list.map((dept) => {
      const deptOrders = orders.filter(
        (o) =>
          o.assignedDepartmentId === dept.id ||
          o.assignedDepartmentName?.toLowerCase() === dept.name.toLowerCase()
      );
      const active = deptOrders.filter(
        (o) =>
          o.orderStatus !== 'Cancelled' &&
          o.orderStatus !== 'Completed' &&
          o.orderStatus !== 'Dispatched' &&
          o.productionStage !== 'Pending Acceptance'
      ).length;
      const pending = deptOrders.filter(
        (o) =>
          o.orderStatus !== 'Cancelled' &&
          o.orderStatus !== 'Completed' &&
          o.productionStage === 'Pending Acceptance'
      ).length;
      const completed = deptOrders.filter(
        (o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched'
      ).length;
      const delayed = deptOrders.filter(
        (o) =>
          o.orderStatus !== 'Cancelled' &&
          o.orderStatus !== 'Completed' &&
          o.orderStatus !== 'Dispatched' &&
          o.expectedDeliveryDate &&
          o.expectedDeliveryDate < today
      ).length;

      return {
        id: dept.id,
        name: dept.name,
        active,
        pending,
        completed,
        delayed,
      };
    });
  }, [departments, orders, today]);

  const recentOrders = useMemo(() => orders.slice(0, 6), [orders]);

  const kpis = [
    {
      label: "Today's Orders",
      val: String(todaysOrders.length),
      sub: 'Created today',
      icon: ShoppingBag,
      tint: '#2454D6',
      bg: '#EFF4FF',
    },
    {
      label: 'Total Orders',
      val: String(filteredOrders.length),
      sub: 'Selected period',
      icon: Package,
      tint: '#172554',
      bg: '#F1F5F9',
    },
    {
      label: 'Order Value',
      val: `${currency}${Math.round(financials.netOrderValue).toLocaleString('en-IN')}`,
      sub: 'Net billed',
      icon: TrendingUp,
      tint: '#2454D6',
      bg: '#EFF4FF',
    },
    {
      label: 'Collected Revenue',
      val: `${currency}${Math.round(financials.netCollectedRevenue).toLocaleString('en-IN')}`,
      sub: 'Actual payments',
      icon: IndianRupee,
      tint: '#059669',
      bg: '#ECFDF5',
    },
    {
      label: 'Outstanding',
      val: `${currency}${Math.round(financials.outstandingBalances).toLocaleString('en-IN')}`,
      sub: 'Pending dues',
      icon: Clock,
      tint: '#D97706',
      bg: '#FFFBEB',
    },
    {
      label: 'Urgent Orders',
      val: String(urgentOrdersCount),
      sub: 'Active priority',
      icon: AlertTriangle,
      tint: '#DC2626',
      bg: '#FEF2F2',
    },
  ];

  const attentionRows = [
    {
      key: 'unassigned',
      label: 'Waiting for assignment',
      count: waitingAssignment,
      tone: 'amber',
      action: () => onOpenProduction?.(),
    },
    {
      key: 'acceptance',
      label: 'Waiting for worker acceptance',
      count: waitingAcceptance,
      tone: 'amber',
      action: () => onOpenProduction?.(),
    },
    {
      key: 'delayed',
      label: 'Delayed in production',
      count: delayedProduction,
      tone: 'red',
      action: () => onOpenOrders?.('Open'),
    },
    {
      key: 'urgent',
      label: 'Urgent active orders',
      count: urgentOrdersCount,
      tone: 'red',
      action: () => onOpenOrders?.('Urgent'),
    },
    {
      key: 'qc',
      label: 'Awaiting quality inspection',
      count: awaitingQC,
      tone: 'blue',
      action: () => onOpenProduction?.('Quality Control'),
    },
    {
      key: 'dispatch',
      label: 'Ready for dispatch',
      count: readyForDispatch,
      tone: 'green',
      action: () => onOpenProduction?.('Dispatch'),
    },
  ];

  const priorityBadgeStyle = (priority: Order['priority']) => {
    if (priority === 'Urgent') return { bg: '#FEF2F2', text: '#DC2626' };
    if (priority === 'Semi-Urgent') return { bg: '#FFFBEB', text: '#D97706' };
    return { bg: '#EFF4FF', text: '#2454D6' };
  };

  return (
    <ScrollView className="flex-1 bg-[#F5F7FB] px-4 pt-3">
      {/* Greeting Header */}
      <View className="flex-row items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-4 py-3.5 shadow-sm">
        <View className="flex-1 pr-2">
          <Text className="text-[11px] font-semibold uppercase tracking-wider text-[#2454D6]">
            {formattedDate}
          </Text>
          <Text className="mt-0.5 text-lg font-bold text-[#172554]" numberOfLines={1}>
            {greeting}, {adminName.split(' ')[0]}
          </Text>
          <Text className="text-xs text-[#64748B]">
            EXCELLENT CREATION Operations Overview
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => onOpenOrders?.('Urgent')}
          className="relative h-10 w-10 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F5F7FB]"
        >
          <Bell size={18} color="#172554" />
          {totalAlerts > 0 && (
            <View className="absolute -right-1 -top-1 min-w-[18px] items-center justify-center rounded-full bg-[#DC2626] px-1 py-0.5">
              <Text className="text-[10px] font-bold text-white">
                {totalAlerts > 99 ? '99+' : totalAlerts}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Period Selector */}
      <View className="mt-3 flex-row gap-2">
        {(
          [
            ['today', 'Today'],
            ['7d', '7 Days'],
            ['30d', '30 Days'],
            ['month', 'This Month'],
          ] as [RangeKey, string][]
        ).map(([key, label]) => {
          const active = range === key;
          return (
            <TouchableOpacity
              key={key}
              onPress={() => setRange(key)}
              className={`flex-1 items-center rounded-lg border py-2 ${
                active
                  ? 'border-[#2454D6] bg-[#2454D6]'
                  : 'border-[#E2E8F0] bg-white'
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  active ? 'text-white' : 'text-[#475569]'
                }`}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Compact Business Metrics (2 columns x 3 rows) */}
      <View className="mt-4 flex-row flex-wrap justify-between">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <View
              key={item.label}
              className="mb-2.5 w-[48.5%] rounded-xl border border-[#E2E8F0] bg-white p-3.5"
            >
              <View className="flex-row items-center justify-between">
                <Text className="text-[11px] font-semibold text-[#64748B]">
                  {item.label}
                </Text>
                <View
                  style={{ backgroundColor: item.bg }}
                  className="h-7 w-7 items-center justify-center rounded-lg"
                >
                  <Icon size={14} color={item.tint} />
                </View>
              </View>
              <Text className="mt-2 text-lg font-bold text-[#172554]" numberOfLines={1}>
                {item.val}
              </Text>
              <Text className="mt-0.5 text-[10px] text-[#94A3B8]">{item.sub}</Text>
            </View>
          );
        })}
      </View>

      {/* Production Overview (Horizontally Scrollable Department Cards) */}
      <View className="mt-2 flex-row items-center justify-between">
        <Text className="text-sm font-bold text-[#172554]">Production Overview</Text>
        <TouchableOpacity onPress={() => onOpenProduction?.()}>
          <Text className="text-xs font-semibold text-[#2454D6]">Open Board →</Text>
        </TouchableOpacity>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mt-2.5"
        contentContainerStyle={{ paddingRight: 16 }}
      >
        {departmentStats.map((dept) => (
          <TouchableOpacity
            key={dept.id}
            onPress={() => onOpenProduction?.(dept.id)}
            className="mr-3 w-44 rounded-xl border border-[#E2E8F0] bg-white p-3.5"
          >
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-bold text-[#172554]" numberOfLines={1}>
                {dept.name}
              </Text>
              {dept.delayed > 0 && (
                <View className="rounded bg-[#FEF2F2] px-1.5 py-0.5">
                  <Text className="text-[10px] font-bold text-[#DC2626]">
                    {dept.delayed} late
                  </Text>
                </View>
              )}
            </View>
            <View className="mt-3 flex-row justify-between">
              <View>
                <Text className="text-base font-bold text-[#2454D6]">{dept.active}</Text>
                <Text className="text-[10px] text-[#64748B]">Active</Text>
              </View>
              <View>
                <Text className="text-base font-bold text-[#D97706]">{dept.pending}</Text>
                <Text className="text-[10px] text-[#64748B]">Pending</Text>
              </View>
              <View>
                <Text className="text-base font-bold text-[#059669]">{dept.completed}</Text>
                <Text className="text-[10px] text-[#64748B]">Done</Text>
              </View>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Needs Attention */}
      <View className="mt-4 rounded-xl border border-[#E2E8F0] bg-white p-4">
        <View className="flex-row items-center justify-between">
          <Text className="text-sm font-bold text-[#172554]">Needs Attention</Text>
          <Text className="text-[11px] font-medium text-[#64748B]">
            Tap to resolve
          </Text>
        </View>
        <View className="mt-2.5 divide-y divide-[#F1F5F9]">
          {attentionRows.map((row) => {
            const pillColors =
              row.count === 0
                ? { bg: '#ECFDF5', text: '#059669' }
                : row.tone === 'red'
                ? { bg: '#FEF2F2', text: '#DC2626' }
                : row.tone === 'amber'
                ? { bg: '#FFFBEB', text: '#D97706' }
                : row.tone === 'green'
                ? { bg: '#ECFDF5', text: '#059669' }
                : { bg: '#EFF4FF', text: '#2454D6' };

            return (
              <TouchableOpacity
                key={row.key}
                onPress={row.action}
                className="flex-row items-center justify-between py-2.5"
              >
                <View className="flex-row items-center gap-2">
                  {row.count === 0 ? (
                    <CheckCircle2 size={15} color="#059669" />
                  ) : (
                    <AlertTriangle size={15} color={pillColors.text} />
                  )}
                  <Text className="text-xs font-medium text-[#172554]">
                    {row.label}
                  </Text>
                </View>
                <View className="flex-row items-center gap-2">
                  <View
                    style={{ backgroundColor: pillColors.bg }}
                    className="rounded-full px-2.5 py-0.5"
                  >
                    <Text
                      style={{ color: pillColors.text }}
                      className="text-xs font-bold"
                    >
                      {row.count}
                    </Text>
                  </View>
                  <ArrowRight size={14} color="#94A3B8" />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Recent Orders */}
      <View className="mb-8 mt-4 rounded-xl border border-[#E2E8F0] bg-white p-4">
        <View className="flex-row items-center justify-between">
          <Text className="text-sm font-bold text-[#172554]">Recent Orders</Text>
          <TouchableOpacity onPress={() => onOpenOrders?.('All')}>
            <Text className="text-xs font-semibold text-[#2454D6]">View All →</Text>
          </TouchableOpacity>
        </View>
        {recentOrders.length === 0 ? (
          <Text className="mt-3 text-xs text-[#64748B]">
            No orders recorded yet.
          </Text>
        ) : (
          <View className="mt-2 divide-y divide-[#F1F5F9]">
            {recentOrders.map((order) => {
              const pStyle = priorityBadgeStyle(order.priority);
              return (
                <TouchableOpacity
                  key={order.id}
                  onPress={() => onOpenOrder?.(order.id)}
                  className="py-3"
                >
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-bold text-[#2454D6]">
                      {order.orderNumber}
                    </Text>
                    <View
                      style={{ backgroundColor: pStyle.bg }}
                      className="rounded px-2 py-0.5"
                    >
                      <Text
                        style={{ color: pStyle.text }}
                        className="text-[10px] font-bold"
                      >
                        {order.priority}
                      </Text>
                    </View>
                  </View>
                  <View className="mt-1 flex-row items-center justify-between">
                    <Text
                      className="flex-1 pr-2 text-sm font-semibold text-[#172554]"
                      numberOfLines={1}
                    >
                      {order.customerBusinessName || order.customerName}
                    </Text>
                    <Text className="text-xs font-semibold text-[#475569]">
                      {order.totalQuantity} pcs
                    </Text>
                  </View>
                  <View className="mt-1 flex-row items-center justify-between">
                    <Text className="text-[11px] text-[#64748B]">
                      {order.productionStage} •{' '}
                      {order.assignedWorkerNames?.[0] || 'Unassigned'}
                    </Text>
                    <Text className="text-[11px] text-[#64748B]">
                      Due {order.expectedDeliveryDate || '-'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}
