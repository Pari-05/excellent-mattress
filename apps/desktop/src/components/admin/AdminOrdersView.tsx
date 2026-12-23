import React, { useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { doc, writeBatch } from 'firebase/firestore';
import { Download, Filter, Plus, Search } from 'lucide-react';
import type {
  BusinessSettings,
  Department,
  Order,
  OrderPriority,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useToast } from '@/contexts/ToastContext';
import { buildReportRows, downloadExportFile } from '@/lib/exportReports';
import {
  Badge,
  Button,
  DataTable,
  Input,
  Select,
} from '@/components/ui/primitives';
import { formatDate } from '@/lib/utils';

export type OrderTabKey = 'all' | 'open' | 'urgent' | 'hold' | 'cancelled' | 'completed';

export function AdminOrdersView({
  orders,
  departments,
  workers,
  globalSearch,
  initialTab = 'all',
  onSelectOrder,
  onOpenCreate,
}: {
  orders: Order[];
  departments: Department[];
  workers: UserProfile[];
  settings: BusinessSettings | null;
  globalSearch: string;
  initialTab?: OrderTabKey;
  onSelectOrder: (order: Order) => void;
  onOpenCreate: () => void;
}) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<OrderTabKey>(initialTab);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [localSearch, setLocalSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkWorkerId, setBulkWorkerId] = useState('');
  const [bulkDeptId, setBulkDeptId] = useState('');

  const tabCounts = useMemo(() => {
    return {
      all: orders.length,
      open: orders.filter(
        (o) => !o.onHold && (o.orderStatus === 'Open' || o.orderStatus === 'In Production')
      ).length,
      urgent: orders.filter((o) => o.priority === 'Urgent').length,
      hold: orders.filter((o) => o.onHold || o.orderStatus === 'On Hold').length,
      cancelled: orders.filter((o) => o.orderStatus === 'Cancelled').length,
      completed: orders.filter(
        (o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched'
      ).length,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    return orders.filter((o) => {
      if (activeTab === 'open' && (o.onHold || (o.orderStatus !== 'Open' && o.orderStatus !== 'In Production'))) {
        return false;
      }
      if (activeTab === 'urgent' && o.priority !== 'Urgent') return false;
      if (activeTab === 'hold' && !o.onHold && o.orderStatus !== 'On Hold') return false;
      if (activeTab === 'cancelled' && o.orderStatus !== 'Cancelled') return false;
      if (
        activeTab === 'completed' &&
        o.orderStatus !== 'Completed' &&
        o.orderStatus !== 'Dispatched'
      ) {
        return false;
      }
      if (priorityFilter !== 'ALL' && o.priority !== priorityFilter) return false;
      if (departmentFilter !== 'ALL' && o.assignedDepartmentId !== departmentFilter) return false;
      if (paymentFilter !== 'ALL' && o.paymentStatus !== paymentFilter) return false;
      if (fromDate && o.orderDate < fromDate) return false;
      if (toDate && o.orderDate > toDate) return false;
      if (q) {
        const hay = `${o.orderNumber} ${o.customerName} ${o.customerBusinessName || ''} ${o.assignedWorkerNames.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    orders,
    activeTab,
    priorityFilter,
    departmentFilter,
    paymentFilter,
    fromDate,
    toDate,
    localSearch,
    globalSearch,
  ]);

  const selectedOrderIds = Object.entries(selectedIds)
    .filter(([, v]) => v)
    .map(([k]) => k);

  const handleBulkAssign = async () => {
    if (!db || selectedOrderIds.length === 0) return;
    const worker = workers.find((w) => w.uid === bulkWorkerId);
    const dept = departments.find((d) => d.id === bulkDeptId);
    const batch = writeBatch(db);
    const now = new Date().toISOString();

    for (const id of selectedOrderIds) {
      batch.update(doc(db, 'orders', id), {
        assignedDepartmentId: dept?.id || null,
        assignedDepartmentName: dept?.name || null,
        assignedWorkerIds: worker ? [worker.uid] : [],
        assignedWorkerNames: worker ? [worker.displayName] : [],
        updatedAt: now,
      });
    }
    await batch.commit();
    setSelectedIds({});
    toast('Bulk Assignment Complete', `Updated ${selectedOrderIds.length} orders.`, 'success');
  };

  const tabs: { key: OrderTabKey; label: string; count: number }[] = [
    { key: 'all', label: 'All Orders', count: tabCounts.all },
    { key: 'open', label: 'Open', count: tabCounts.open },
    { key: 'urgent', label: 'Urgent', count: tabCounts.urgent },
    { key: 'hold', label: 'On Hold', count: tabCounts.hold },
    { key: 'cancelled', label: 'Cancelled', count: tabCounts.cancelled },
    { key: 'completed', label: 'Completed', count: tabCounts.completed },
  ];

  const activeDepartments = useMemo(
    () => departments.filter((d) => d.active),
    [departments]
  );

  const columns: ColumnDef<Order, unknown>[] = [
    {
      id: 'select',
      header: () => <span>Sel</span>,
      cell: ({ row }) => (
        <input
          type="checkbox"
          checked={Boolean(selectedIds[row.original.id])}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) =>
            setSelectedIds((prev) => ({ ...prev, [row.original.id]: e.target.checked }))
          }
        />
      ),
    },
    {
      accessorKey: 'orderNumber',
      header: 'Order ID',
      cell: ({ row }) => (
        <span className="font-mono text-xs font-semibold text-blue-700">
          {row.original.orderNumber}
        </span>
      ),
    },
    {
      accessorKey: 'customerName',
      header: 'Party Name',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">
            {row.original.customerBusinessName || row.original.customerName}
          </p>
          <p className="text-[11px] text-slate-500">{row.original.customerCategory}</p>
        </div>
      ),
    },
    {
      accessorKey: 'orderDate',
      header: 'Order Date',
      cell: ({ row }) => <span className="text-xs">{formatDate(row.original.orderDate)}</span>,
    },
    {
      accessorKey: 'itemCount',
      header: 'Items',
      cell: ({ row }) => <span className="text-xs">{row.original.itemCount}</span>,
    },
    {
      accessorKey: 'totalQuantity',
      header: 'Total Qty',
      cell: ({ row }) => <span className="font-semibold text-xs">{row.original.totalQuantity}</span>,
    },
    {
      accessorKey: 'priority',
      header: 'Priority',
      cell: ({ row }) => {
        const p: OrderPriority = row.original.priority;
        return (
          <Badge tone={p === 'Urgent' ? 'red' : p === 'Semi-Urgent' ? 'amber' : 'neutral'}>
            {p}
          </Badge>
        );
      },
    },
    {
      accessorKey: 'assignedDepartmentName',
      header: 'Department',
      cell: ({ row }) => (
        <span className="text-xs">{row.original.assignedDepartmentName || '-'}</span>
      ),
    },
    {
      id: 'worker',
      header: 'Assigned Worker',
      cell: ({ row }) => (
        <span className="text-xs">{row.original.assignedWorkerNames.join(', ') || 'Unassigned'}</span>
      ),
    },
    {
      accessorKey: 'paymentStatus',
      header: 'Payment',
      cell: ({ row }) => (
        <Badge
          tone={
            row.original.paymentStatus === 'Paid'
              ? 'green'
              : row.original.paymentStatus === 'Partial'
                ? 'amber'
                : 'red'
          }
        >
          {row.original.paymentStatus}
        </Badge>
      ),
    },
    {
      accessorKey: 'productionStage',
      header: 'Production Status',
      cell: ({ row }) => <Badge tone="blue">{row.original.productionStage}</Badge>,
    },
    {
      accessorKey: 'expectedDeliveryDate',
      header: 'Expected Delivery',
      cell: ({ row }) => (
        <span className="text-xs">{formatDate(row.original.expectedDeliveryDate)}</span>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <Button
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onSelectOrder(row.original);
          }}
        >
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">All Orders</h1>
          <p className="text-xs text-slate-500">
            Master order registry synchronized in real time across Android &amp; Desktop ({orders.length} total)
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              const rows = buildReportRows({
                reportType: 'all_orders',
                orders: filteredOrders,
                customers: [],
                payments: [],
                workers,
                inventory: [],
                productionHistory: [],
              });
              downloadExportFile(rows, `orders_${activeTab}_${new Date().toISOString().slice(0, 10)}`, 'xlsx');
              toast('Orders Exported', `Downloaded ${rows.length} orders.`, 'success');
            }}
          >
            <Download className="h-4 w-4" />
            Export
          </Button>
          <Button onClick={onOpenCreate}>
            <Plus className="h-4 w-4" />
            New Order
          </Button>
        </div>
      </div>

      {/* 6 Status/Priority Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#2454D6] text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  active ? 'bg-[#172554] text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Compact Search + Expandable Filters Bar */}
      <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                className="pl-8"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search order, party, worker..."
              />
            </div>
            <Button
              size="sm"
              variant={showFilters ? 'primary' : 'outline'}
              onClick={() => setShowFilters((p) => !p)}
            >
              <Filter className="h-3.5 w-3.5" />
              Filters
            </Button>
          </div>

          {selectedOrderIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-blue-700">
                {selectedOrderIds.length} selected
              </span>
              <Select
                className="w-40"
                value={bulkDeptId}
                onChange={(e) => setBulkDeptId(e.target.value)}
              >
                <option value="">Dept...</option>
                {activeDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
              <Select
                className="w-44"
                value={bulkWorkerId}
                onChange={(e) => setBulkWorkerId(e.target.value)}
              >
                <option value="">Worker...</option>
                {workers
                  .filter((w) => w.role === 'worker' && w.active)
                  .map((w) => (
                    <option key={w.uid} value={w.uid}>
                      {w.displayName}
                    </option>
                  ))}
              </Select>
              <Button size="sm" onClick={handleBulkAssign}>
                Bulk Assign
              </Button>
            </div>
          )}
        </div>

        {showFilters && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
            <Select
              className="w-36"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            >
              <option value="ALL">All Priorities</option>
              <option value="Urgent">Urgent</option>
              <option value="Semi-Urgent">Semi-Urgent</option>
              <option value="Normal">Normal</option>
            </Select>
            <Select
              className="w-40"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            >
              <option value="ALL">All Departments</option>
              {activeDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Select
              className="w-36"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
            >
              <option value="ALL">All Payments</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial</option>
              <option value="Unpaid">Unpaid</option>
              <option value="Refunded">Refunded</option>
            </Select>
            <Input
              type="date"
              className="w-36"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
            <Input
              type="date"
              className="w-36"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
        )}
      </div>

      <DataTable
        data={filteredOrders}
        columns={columns}
        onRowClick={(row) => onSelectOrder(row)}
      />
    </div>
  );
}
