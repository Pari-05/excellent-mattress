import React, { useEffect, useMemo, useState } from 'react';
import { advanceProductionStageTransaction } from '@mms/shared-firebase';
import { canTransitionProductionStage } from '@mms/shared-validation';
import { STAGE_ALLOWED_NEXT } from '@mms/shared-constants';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  History,
  LogOut,
  PackageCheck,
  Printer,
  Search,
} from 'lucide-react';
import type {
  Department,
  Order,
  ProductionHistoryEntry,
  ProductionStage,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useToast } from '@/contexts/ToastContext';
import { Badge, Button, Card, CardContent, EmptyState, Input, Modal } from '@/components/ui/primitives';
import { formatDate, formatDateTime } from '@/lib/utils';
import { OrderDetailPanel } from '@/components/orders/OrderDetailPanel';

type WorkerNav =
  | 'dashboard'
  | 'assigned'
  | 'urgent'
  | 'in_progress'
  | 'completed'
  | 'packing_slips'
  | 'history';

export function WorkerDashboardView({
  profile,
  orders,
  departments,
  productionHistory,
  onLogout,
}: {
  profile: UserProfile;
  orders: Order[];
  departments: Department[];
  productionHistory: ProductionHistoryEntry[];
  onLogout: () => void;
}) {
  const { toast } = useToast();
  const [nav, setNav] = useState<WorkerNav>('dashboard');
  const [search, setSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    order: Order;
    targetStage: ProductionStage;
    label: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const today = new Date().toISOString().slice(0, 10);

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.orderStatus === 'Open' || o.productionStage === 'Pending Acceptance'),
    [orders]
  );
  const urgentOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.priority === 'Urgent' &&
          o.orderStatus !== 'Dispatched' &&
          o.orderStatus !== 'Cancelled'
      ),
    [orders]
  );
  const inProgressOrders = useMemo(
    () => orders.filter((o) => o.orderStatus === 'In Production'),
    [orders]
  );
  const completedOrders = useMemo(
    () => orders.filter((o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched'),
    [orders]
  );
  const todaysWorkload = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.expectedDeliveryDate === today || o.orderDate === today) &&
          o.orderStatus !== 'Cancelled'
      ),
    [orders, today]
  );
  const myHistory = useMemo(
    () => productionHistory.filter((h) => h.performedBy === profile.uid),
    [productionHistory, profile.uid]
  );

  const displayedOrders = useMemo(() => {
    let base = orders;
    if (nav === 'urgent') base = urgentOrders;
    else if (nav === 'in_progress') base = inProgressOrders;
    else if (nav === 'completed') base = completedOrders;
    else if (nav === 'dashboard') base = orders;

    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((o) =>
      `${o.orderNumber} ${o.customerName} ${o.items?.[0]?.productName || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [nav, orders, urgentOrders, inProgressOrders, completedOrders, search]);

  useEffect(() => {
    if (!selectedOrderId && displayedOrders.length > 0) {
      setSelectedOrderId(displayedOrders[0].id);
    }
  }, [displayedOrders, selectedOrderId]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? displayedOrders[0] ?? null,
    [orders, selectedOrderId, displayedOrders]
  );

  const getPrimaryActionForOrder = (
    order: Order
  ): { targetStage: ProductionStage; label: string } | null => {
    const candidates = STAGE_ALLOWED_NEXT[order.productionStage] ?? [];
    for (const target of candidates) {
      const check = canTransitionProductionStage({
        currentStage: order.productionStage,
        targetStage: target,
        actor: profile,
        overrideRequested: false,
      });
      if (check.allowed) {
        const label =
          target === 'Accepted'
            ? 'Accept Task'
            : target === 'Cutting'
              ? 'Start Cutting'
              : target === 'Cutting Completed'
                ? 'Complete Cutting'
                : target === 'Stitching'
                  ? 'Start Stitching'
                  : target === 'Stitching Completed'
                    ? 'Complete Stitching'
                    : target === 'Packing'
                      ? 'Start Packing'
                      : target === 'Packing Completed'
                        ? 'Complete Packing'
                        : target === 'Quality Checked'
                          ? 'Quality Checked'
                          : target === 'Ready for Dispatch'
                            ? 'Ready for Dispatch'
                            : target === 'Dispatched'
                              ? 'Mark Dispatched'
                              : target;
        return { targetStage: target, label };
      }
    }
    return null;
  };

  const handleConfirmStage = async () => {
    if (!db || !confirmAction) return;
    setBusy(true);
    try {
      await advanceProductionStageTransaction({
        db,
        actor: profile,
        orderId: confirmAction.order.id,
        targetStage: confirmAction.targetStage,
        overrideRequested: false,
      });
      toast(
        'Stage Updated',
        `${confirmAction.order.orderNumber} updated to ${confirmAction.targetStage}.`,
        'success'
      );
      setConfirmAction(null);
    } catch (err: unknown) {
      toast('Update Failed', err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const navItems: { id: WorkerNav; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'My Dashboard', icon: ClipboardList },
    { id: 'assigned', label: 'My Assigned Orders', icon: PackageCheck },
    { id: 'urgent', label: 'Urgent Tasks', icon: AlertTriangle },
    { id: 'in_progress', label: 'In Progress', icon: Clock },
    { id: 'completed', label: 'Completed', icon: CheckCircle2 },
    { id: 'packing_slips', label: 'Packing Slips', icon: Printer },
    { id: 'history', label: 'My Work History', icon: History },
  ];

  return (
    <div className="flex h-screen overflow-hidden bg-[#F5F7FB]">
      {/* Worker Left Sidebar */}
      <aside className="no-print flex h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#2454D6] text-[10px] font-bold text-white">
              EM
            </div>
            <p className="text-xs font-bold tracking-wider text-[#172554]">
              EXCELLENT CREATION
            </p>
          </div>
          <h2 className="mt-2 text-sm font-bold text-[#172554]">{profile.displayName}</h2>
          <p className="text-[11px] text-slate-500">
            Dept: {profile.departmentName || 'General'} • Worker Mode
          </p>
        </div>

        <nav className="flex-1 space-y-0.5 p-2 overflow-hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = nav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setNav(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#EFF4FF] text-[#2454D6] border-l-2 border-[#2454D6]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-[#2454D6]' : ''}`} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-2.5">
          <Button
            variant="outline"
            size="sm"
            className="w-full border-red-200 text-[#DC2626] hover:bg-red-50 hover:text-[#B91C1C]"
            onClick={onLogout}
          >
            <LogOut className="h-3.5 w-3.5 text-[#DC2626]" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Worker Main Workspace */}
      <main className="flex-1 p-5 overflow-y-auto space-y-4">
        {/* Compact Summary Metrics Bar */}
        <div className="no-print grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Assigned Tasks', value: orders.length },
            { label: "Today's Workload", value: todaysWorkload.length },
            { label: 'Pending', value: pendingOrders.length },
            { label: 'Urgent', value: urgentOrders.length },
            { label: 'In Progress', value: inProgressOrders.length },
            { label: 'Completed', value: completedOrders.length },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-md border border-[#E5E0D6] bg-white px-3.5 py-2.5"
            >
              <p className="text-[11px] font-medium text-[#737974]">{stat.label}</p>
              <p className="mt-0.5 text-lg font-bold text-[#1F2421]">{stat.value}</p>
            </div>
          ))}
        </div>

        {nav === 'history' ? (
          <Card>
            <CardContent className="divide-y divide-[#EFECE5] p-0">
              {myHistory.length === 0 ? (
                <p className="p-8 text-center text-xs text-[#737974]">
                  No completed production actions yet.
                </p>
              ) : (
                myHistory.map((h) => (
                  <div key={h.id} className="flex items-center justify-between px-4 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#1F2421]">
                        {h.orderNumber} → {h.toStage}
                      </p>
                      <p className="text-[#737974]">{h.departmentName || 'Production'}</p>
                    </div>
                    <span className="text-[#737974]">{formatDateTime(h.timestamp)}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        ) : (
          /* SPLIT-PANE ORDER LIST + ORDER DETAILS */
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* LEFT PANE: Order List */}
            <div className="no-print space-y-2.5 lg:col-span-5">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#8A8F8A]" />
                <Input
                  className="pl-9"
                  placeholder="Search assigned order ID, customer, product..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {displayedOrders.length === 0 ? (
                <EmptyState
                  icon={<PackageCheck className="h-5 w-5" />}
                  title="No orders in this queue"
                  description="Orders assigned to you appear here automatically in real time."
                />
              ) : (
                <div className="space-y-2 max-h-[calc(100vh-220px)] overflow-y-auto pr-1">
                  {displayedOrders.map((o) => {
                    const first = o.items?.[0];
                    const isSelected = activeOrder?.id === o.id;
                    const primaryAction = getPrimaryActionForOrder(o);
                    const stripe =
                      o.priority === 'Urgent'
                        ? 'border-l-4 border-l-red-600'
                        : o.priority === 'Semi-Urgent'
                          ? 'border-l-4 border-l-amber-500'
                          : 'border-l-4 border-l-[#2454D6]';

                    return (
                      <div
                        key={o.id}
                        onClick={() => setSelectedOrderId(o.id)}
                        className={`cursor-pointer rounded-lg border bg-white p-3.5 transition-colors ${stripe} ${
                          isSelected
                            ? 'border-[#2454D6] bg-[#EFF4FF]/40 ring-1 ring-[#2454D6]'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#1F2421]">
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
                          <Badge tone="blue">{o.productionStage}</Badge>
                        </div>

                        <p className="mt-1 text-xs font-semibold text-[#2B302C]">
                          {o.customerName}
                        </p>

                        {first && (
                          <p className="mt-1 text-xs text-[#4B524C]">
                            {first.productName} • {first.length}×{first.breadth}×{first.height}{' '}
                            {first.sizeUnit} • {first.quality} • Qty: <strong>{o.totalQuantity}</strong>
                          </p>
                        )}

                        <div className="mt-2.5 flex items-center justify-between border-t border-[#EFECE5] pt-2">
                          <span className="text-[11px] text-[#737974]">
                            Due: {formatDate(o.expectedDeliveryDate)}
                          </span>
                          {primaryAction && (
                            <Button
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmAction({
                                  order: o,
                                  targetStage: primaryAction.targetStage,
                                  label: primaryAction.label,
                                });
                              }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {primaryAction.label}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT PANE: Order Details */}
            <div className="lg:col-span-7">
              {activeOrder ? (
                <div className="rounded-md border border-[#E5E0D6] bg-white p-5">
                  <OrderDetailPanel
                    order={activeOrder}
                    history={productionHistory}
                    payments={[]}
                    departments={departments}
                    workers={[]}
                    settings={null}
                    onClose={() => setSelectedOrderId(null)}
                  />
                </div>
              ) : (
                <EmptyState
                  icon={<ClipboardList className="h-5 w-5" />}
                  title="Select an order"
                  description="Choose an order from the list on the left to inspect mattress specifications and update production status."
                />
              )}
            </div>
          </div>
        )}
      </main>

      <Modal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title="Confirm Production Stage Update"
        maxWidth="max-w-md"
      >
        {confirmAction && (
          <div className="space-y-4 text-xs">
            <p className="text-[#2B302C]">
              Move order <strong>{confirmAction.order.orderNumber}</strong> from{' '}
              <strong>{confirmAction.order.productionStage}</strong> to{' '}
              <strong>{confirmAction.targetStage}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={handleConfirmStage}>
                {busy ? 'Updating...' : `Confirm: ${confirmAction.label}`}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
