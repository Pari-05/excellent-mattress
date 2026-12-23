import React, { useEffect, useMemo, useState } from 'react';
import { advanceProductionStageTransaction } from '@mms/shared-firebase';
import { STAGE_ALLOWED_NEXT } from '@mms/shared-constants';
import { doc, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  Kanban,
  Search,
  Table2,
  UserCheck,
} from 'lucide-react';
import type {
  Department,
  Order,
  ProductionHistoryEntry,
  ProductionStage,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Badge, Button, Card, CardContent, CardHeader, Input, Select } from '@/components/ui/primitives';
import { formatDate, formatDateTime } from '@/lib/utils';

export function AdminProductionView({
  orders,
  departments,
  workers,
  productionHistory,
  initialDepartmentFilter = 'ALL',
  onSelectOrder,
}: {
  orders: Order[];
  departments: Department[];
  workers: UserProfile[];
  productionHistory: ProductionHistoryEntry[];
  initialDepartmentFilter?: string;
  onSelectOrder: (o: Order) => void;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState(initialDepartmentFilter);
  const [workerFilter, setWorkerFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [dueFilter, setDueFilter] = useState<'ALL' | 'OVERDUE' | 'TODAY'>('ALL');
  const [advancingId, setAdvancingId] = useState<string | null>(null);

  useEffect(() => {
    if (initialDepartmentFilter) {
      setDeptFilter(initialDepartmentFilter);
    }
  }, [initialDepartmentFilter]);

  const today = new Date().toISOString().slice(0, 10);

  // Sort departments in manufacturing workflow order: Cutting -> Stitching -> Quality Control -> Packing -> Dispatch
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

  const activeWorkers = useMemo(
    () => workers.filter((w) => w.role === 'worker' && w.active),
    [workers]
  );

  const productionOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.orderStatus !== 'Cancelled' &&
          o.orderStatus !== 'Dispatched'
      ),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return productionOrders.filter((o) => {
      if (deptFilter !== 'ALL' && o.assignedDepartmentId !== deptFilter) return false;
      if (workerFilter !== 'ALL' && !(o.assignedWorkerIds || []).includes(workerFilter)) return false;
      if (priorityFilter !== 'ALL' && o.priority !== priorityFilter) return false;
      if (dueFilter === 'OVERDUE' && o.expectedDeliveryDate >= today) return false;
      if (dueFilter === 'TODAY' && o.expectedDeliveryDate !== today) return false;
      if (q) {
        const hay = `${o.orderNumber} ${o.customerName} ${o.items?.[0]?.productName || ''} ${o.assignedWorkerNames.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [productionOrders, deptFilter, workerFilter, priorityFilter, dueFilter, search, today]);

  const handleAdvanceValidStage = async (order: Order, targetStage: ProductionStage) => {
    if (!db || !profile) return;
    setAdvancingId(order.id);
    try {
      await advanceProductionStageTransaction({
        db,
        actor: profile,
        orderId: order.id,
        targetStage,
        overrideRequested: false,
      });
      toast('Stage Updated', `${order.orderNumber} → ${targetStage}`, 'success');
    } catch (err: unknown) {
      toast('Transition Blocked', err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setAdvancingId(null);
    }
  };

  const assignOrderToDeptWorker = async (orderId: string, deptId: string, workerUid: string) => {
    if (!db) return;
    const dept = activeDepartments.find((d) => d.id === deptId);
    const worker = workers.find((w) => w.uid === workerUid);
    await updateDoc(doc(db, 'orders', orderId), {
      assignedDepartmentId: dept?.id || null,
      assignedDepartmentName: dept?.name || null,
      assignedWorkerIds: worker ? [worker.uid] : [],
      assignedWorkerNames: worker ? [worker.displayName] : [],
      updatedAt: new Date().toISOString(),
    });
    toast('Task Assigned', 'Synced in real time to worker desktop.', 'success');
  };

  const priorityStripeClass = (p: Order['priority']) =>
    p === 'Urgent'
      ? 'border-l-4 border-l-red-600'
      : p === 'Semi-Urgent'
        ? 'border-l-4 border-l-amber-500'
        : 'border-l-4 border-l-[#2454D6]';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Production Management - Kanban Board</h1>
          <p className="text-xs text-slate-500">
            Track live factory floor status across Cutting, Stitching, Quality Control, Packing &amp; Dispatch
          </p>
        </div>
        <div className="flex gap-1.5 rounded-lg border border-slate-200 bg-white p-1">
          <Button
            size="sm"
            variant={viewMode === 'kanban' ? 'primary' : 'ghost'}
            onClick={() => setViewMode('kanban')}
          >
            <Kanban className="h-3.5 w-3.5" />
            Kanban Board
          </Button>
          <Button
            size="sm"
            variant={viewMode === 'table' ? 'primary' : 'ghost'}
            onClick={() => setViewMode('table')}
          >
            <Table2 className="h-3.5 w-3.5" />
            Table View
          </Button>
        </div>
      </div>

      {/* Department Workload Summary Strip */}
      <div className="flex flex-wrap gap-2">
        {activeDepartments.map((dept) => {
          const count = productionOrders.filter((o) => o.assignedDepartmentId === dept.id).length;
          return (
            <button
              key={dept.id}
              type="button"
              onClick={() => setDeptFilter((prev) => (prev === dept.id ? 'ALL' : dept.id))}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                deptFilter === dept.id
                  ? 'border-[#2454D6] bg-[#EFF4FF] text-[#2454D6]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {dept.name}: <strong>{count} tasks</strong>
            </button>
          );
        })}
      </div>

      {/* Board Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
        <div className="relative w-56">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <Input
            className="pl-8 h-8 text-xs"
            placeholder="Search order, product, worker..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          className="w-40 h-8 text-xs"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
        >
          <option value="ALL">All Departments</option>
          {activeDepartments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        <Select
          className="w-40 h-8 text-xs"
          value={workerFilter}
          onChange={(e) => setWorkerFilter(e.target.value)}
        >
          <option value="ALL">All Workers</option>
          {activeWorkers.map((w) => (
            <option key={w.uid} value={w.uid}>
              {w.displayName}
            </option>
          ))}
        </Select>
        <Select
          className="w-36 h-8 text-xs"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="ALL">All Priorities</option>
          <option value="Urgent">Urgent</option>
          <option value="Semi-Urgent">Semi-Urgent</option>
          <option value="Normal">Normal</option>
        </Select>
        <Select
          className="w-36 h-8 text-xs"
          value={dueFilter}
          onChange={(e) => setDueFilter(e.target.value as 'ALL' | 'OVERDUE' | 'TODAY')}
        >
          <option value="ALL">All Due Dates</option>
          <option value="OVERDUE">Overdue Only</option>
          <option value="TODAY">Due Today</option>
        </Select>
      </div>

      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          {activeDepartments
            .filter((d) => deptFilter === 'ALL' || d.id === deptFilter)
            .map((dept) => {
              const colOrders = filteredOrders.filter((o) => o.assignedDepartmentId === dept.id);
              const activeCount = colOrders.filter((o) => o.orderStatus === 'In Production').length;
              const delayedCount = colOrders.filter(
                (o) => o.expectedDeliveryDate < today && o.orderStatus !== 'Completed'
              ).length;

              return (
                <div
                  key={dept.id}
                  className="flex flex-col rounded-lg border border-slate-200 bg-slate-100/70"
                >
                  {/* Column Header */}
                  <div className="border-b border-slate-200 bg-white px-3 py-2.5 rounded-t-lg">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900">
                        {dept.name}
                      </h3>
                      <div className="flex items-center gap-1">
                        {delayedCount > 0 && (
                          <Badge tone="red">{delayedCount} Late</Badge>
                        )}
                        <Badge tone="blue">{colOrders.length}</Badge>
                      </div>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {activeCount} in progress
                    </p>
                  </div>

                  {/* Task Cards */}
                  <div className="flex-1 space-y-2.5 p-2.5 max-h-[600px] overflow-y-auto">
                    {colOrders.map((o) => {
                      const first = o.items?.[0];
                      const isOverdue =
                        o.expectedDeliveryDate < today && o.orderStatus !== 'Completed';
                      const nextStage = (STAGE_ALLOWED_NEXT[o.productionStage] ?? [])[0];

                      return (
                        <div
                          key={o.id}
                          onClick={() => onSelectOrder(o)}
                          className={`cursor-pointer rounded-md border border-slate-200 bg-white p-2.5 shadow-sm transition-shadow hover:shadow-md ${priorityStripeClass(
                            o.priority
                          )}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-xs font-bold text-blue-700">
                              {o.orderNumber}
                            </span>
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
                          </div>

                          <p className="mt-1 text-xs font-semibold text-slate-900 truncate">
                            {o.customerBusinessName || o.customerName}
                          </p>

                          {first && (
                            <div className="mt-1 rounded bg-slate-50 p-1.5 text-[11px] text-slate-700 space-y-0.5">
                              <p className="font-medium text-slate-900 truncate">
                                {first.productName} × {o.totalQuantity}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {first.length}×{first.breadth}×{first.height} {first.sizeUnit} •{' '}
                                {first.quality} • {first.colour}
                              </p>
                            </div>
                          )}

                          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
                            <span className="truncate">
                              {o.assignedWorkerNames[0] || 'Unassigned'}
                            </span>
                            <span
                              className={
                                isOverdue
                                  ? 'inline-flex items-center gap-0.5 font-semibold text-red-600'
                                  : ''
                              }
                            >
                              {isOverdue && <AlertTriangle className="h-2.5 w-2.5" />}
                              {formatDate(o.expectedDeliveryDate)}
                            </span>
                          </div>

                          <div className="mt-2 flex items-center justify-between gap-1 border-t border-slate-100 pt-2">
                            <Badge tone="blue">{o.productionStage}</Badge>
                            {nextStage && (
                              <button
                                type="button"
                                disabled={advancingId === o.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAdvanceValidStage(o, nextStage);
                                }}
                                className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                {nextStage}
                                <ArrowRight className="h-2.5 w-2.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {colOrders.length === 0 && (
                      <p className="py-8 text-center text-[11px] text-slate-400">
                        No tasks in {dept.name}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      ) : (
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-900">
              Production Task Assignment Table ({filteredOrders.length})
            </h2>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-slate-100">
            {filteredOrders.map((o) => (
              <div
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onSelectOrder(o)}
                  className="text-left hover:underline"
                >
                  <p className="font-semibold text-blue-700">
                    {o.orderNumber} - {o.customerName} ({o.totalQuantity} units)
                  </p>
                  <p className="text-slate-500">
                    Stage: <strong>{o.productionStage}</strong> • Due:{' '}
                    {formatDate(o.expectedDeliveryDate)}
                  </p>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    className="w-40"
                    value={o.assignedDepartmentId || ''}
                    onChange={(e) =>
                      assignOrderToDeptWorker(o.id, e.target.value, o.assignedWorkerIds[0] || '')
                    }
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
                    value={o.assignedWorkerIds[0] || ''}
                    onChange={(e) =>
                      assignOrderToDeptWorker(o.id, o.assignedDepartmentId || '', e.target.value)
                    }
                  >
                    <option value="">Unassigned</option>
                    {activeWorkers.map((w) => (
                      <option key={w.uid} value={w.uid}>
                        {w.displayName} ({w.departmentName || 'General'})
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Production Timeline */}
      <Card>
        <CardHeader className="py-2.5 px-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Recent Production History
          </h2>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-slate-100">
          {productionHistory.slice(0, 8).map((h) => (
            <div key={h.id} className="flex items-center justify-between px-4 py-2 text-xs">
              <div className="flex items-center gap-2">
                <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                <span>
                  <strong>{h.orderNumber}</strong>: {h.fromStage || 'Created'} →{' '}
                  <strong>{h.toStage}</strong> ({h.departmentName || 'Factory'}) by{' '}
                  {h.performedByName}
                </span>
              </div>
              <span className="text-slate-400">{formatDateTime(h.timestamp)}</span>
            </div>
          ))}
          {productionHistory.length === 0 && (
            <p className="p-4 text-center text-xs text-slate-400">
              No production updates recorded yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
