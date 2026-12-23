import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Search,
  UserCheck,
  X,
} from 'lucide-react-native';
import { doc, updateDoc } from 'firebase/firestore';
import {
  PRODUCTION_STAGE_SEQUENCE,
  STAGE_ALLOWED_NEXT,
} from '@mms/shared-constants';
import { advanceProductionStageTransaction } from '@mms/shared-firebase';
import type {
  Department,
  Order,
  ProductionStage,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';

export function ProductionScreen({
  orders,
  departments,
  workers,
  profile,
  initialDepartmentId = 'ALL',
  onOpenOrder,
}: {
  orders: Order[];
  departments: Department[];
  workers: UserProfile[];
  profile: UserProfile;
  initialDepartmentId?: string;
  onOpenOrder?: (orderId: string) => void;
}) {
  const [selectedDept, setSelectedDept] = useState<string>(initialDepartmentId);
  const [priorityFilter, setPriorityFilter] = useState<
    'ALL' | 'Urgent' | 'Semi-Urgent' | 'Normal'
  >('ALL');
  const [search, setSearch] = useState('');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Assign/Reassign modal state
  const [assignOrder, setAssignOrder] = useState<Order | null>(null);
  const [assignDeptId, setAssignDeptId] = useState<string>('');
  const [assignWorkerUid, setAssignWorkerUid] = useState<string>('');
  const [assignSaving, setAssignSaving] = useState(false);

  // Override modal state
  const [overrideOrder, setOverrideOrder] = useState<Order | null>(null);
  const [overrideStage, setOverrideStage] = useState<ProductionStage>('Cutting');
  const [overrideReason, setOverrideReason] = useState('');

  useEffect(() => {
    setSelectedDept(initialDepartmentId || 'ALL');
  }, [initialDepartmentId]);

  const activeDepts = useMemo(
    () => departments.filter((d) => d.active),
    [departments]
  );

  const activeWorkers = useMemo(
    () => workers.filter((w) => w.role === 'worker' && w.active),
    [workers]
  );

  const today = new Date().toISOString().slice(0, 10);

  const productionOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.orderStatus === 'Cancelled' || o.orderStatus === 'Completed') {
        return false;
      }
      if (selectedDept !== 'ALL') {
        const matchId = o.assignedDepartmentId === selectedDept;
        const matchName =
          o.assignedDepartmentName?.toLowerCase() === selectedDept.toLowerCase();
        if (!matchId && !matchName) return false;
      }
      if (priorityFilter !== 'ALL' && o.priority !== priorityFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          o.orderNumber,
          o.customerName,
          o.customerBusinessName,
          o.assignedWorkerNames?.join(' '),
          o.items?.map((i) => i.productName).join(' '),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, selectedDept, priorityFilter, search]);

  const summary = useMemo(() => {
    const active = productionOrders.filter(
      (o) =>
        o.productionStage !== 'Pending Acceptance' &&
        o.orderStatus !== 'Dispatched'
    ).length;
    const pending = productionOrders.filter(
      (o) => o.productionStage === 'Pending Acceptance'
    ).length;
    const delayed = productionOrders.filter(
      (o) => o.expectedDeliveryDate && o.expectedDeliveryDate < today
    ).length;
    return { total: productionOrders.length, active, pending, delayed };
  }, [productionOrders, today]);

  const handleAdvanceStage = async (
    order: Order,
    targetStage: ProductionStage,
    overrideRequested = false,
    notes?: string
  ) => {
    if (!db) return;
    setBusyOrderId(order.id);
    try {
      await advanceProductionStageTransaction({
        db,
        actor: profile,
        orderId: order.id,
        targetStage,
        overrideRequested,
        notes,
      });
    } catch (err: unknown) {
      Alert.alert(
        'Stage Update Failed',
        err instanceof Error ? err.message : 'Could not update production stage.'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const openAssignModal = (order: Order) => {
    setAssignOrder(order);
    setAssignDeptId(order.assignedDepartmentId || activeDepts[0]?.id || '');
    setAssignWorkerUid(order.assignedWorkerIds?.[0] || '');
  };

  const saveAssignment = async () => {
    if (!assignOrder || !db) return;
    setAssignSaving(true);
    try {
      const dept = activeDepts.find(
        (d) => d.id === assignDeptId || d.name === assignDeptId
      );
      const worker = workers.find((w) => w.uid === assignWorkerUid);
      await updateDoc(doc(db, 'orders', assignOrder.id), {
        assignedDepartmentId: dept?.id || assignDeptId || '',
        assignedDepartmentName: dept?.name || assignDeptId || 'Unassigned',
        assignedWorkerIds: worker ? [worker.uid] : [],
        assignedWorkerNames: worker ? [worker.displayName] : [],
        updatedAt: new Date().toISOString(),
      });
      setAssignOrder(null);
    } catch (err: unknown) {
      Alert.alert(
        'Assignment Error',
        err instanceof Error ? err.message : 'Could not assign order.'
      );
    } finally {
      setAssignSaving(false);
    }
  };

  const confirmOverride = async () => {
    if (!overrideOrder) return;
    if (!overrideReason.trim()) {
      Alert.alert('Reason Required', 'Please enter a reason for the stage override.');
      return;
    }
    const target = overrideStage;
    const reason = overrideReason.trim();
    const order = overrideOrder;
    setOverrideOrder(null);
    setOverrideReason('');
    await handleAdvanceStage(order, target, true, `Manager Override: ${reason}`);
  };

  const priorityColors = (p: Order['priority']) => {
    if (p === 'Urgent') return { bg: '#FEF2F2', text: '#DC2626', border: '#FECACA' };
    if (p === 'Semi-Urgent')
      return { bg: '#FFFBEB', text: '#D97706', border: '#FDE68A' };
    return { bg: '#EFF4FF', text: '#2454D6', border: '#BFDBFE' };
  };

  return (
    <View className="flex-1 bg-[#F5F7FB]">
      {/* Search & Filters */}
      <View className="border-b border-[#E2E8F0] bg-white px-4 pb-3 pt-3">
        <View className="flex-row items-center rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2">
          <Search size={16} color="#64748B" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search order ID, customer, product, worker..."
            placeholderTextColor="#94A3B8"
            className="ml-2 flex-1 text-sm text-[#172554]"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <X size={16} color="#64748B" />
            </TouchableOpacity>
          )}
        </View>

        {/* Department Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-2.5"
        >
          <TouchableOpacity
            onPress={() => setSelectedDept('ALL')}
            className={`mr-2 rounded-full border px-3.5 py-1.5 ${
              selectedDept === 'ALL'
                ? 'border-[#2454D6] bg-[#2454D6]'
                : 'border-[#E2E8F0] bg-white'
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                selectedDept === 'ALL' ? 'text-white' : 'text-[#475569]'
              }`}
            >
              All Depts
            </Text>
          </TouchableOpacity>
          {activeDepts.map((dept) => {
            const active =
              selectedDept === dept.id ||
              selectedDept.toLowerCase() === dept.name.toLowerCase();
            return (
              <TouchableOpacity
                key={dept.id}
                onPress={() => setSelectedDept(dept.id)}
                className={`mr-2 rounded-full border px-3.5 py-1.5 ${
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
                  {dept.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Priority Filter Pills */}
        <View className="mt-2 flex-row gap-2">
          {(['ALL', 'Urgent', 'Semi-Urgent', 'Normal'] as const).map((p) => {
            const active = priorityFilter === p;
            return (
              <TouchableOpacity
                key={p}
                onPress={() => setPriorityFilter(p)}
                className={`rounded-md px-2.5 py-1 ${
                  active ? 'bg-[#172554]' : 'bg-[#F1F5F9]'
                }`}
              >
                <Text
                  className={`text-[11px] font-semibold ${
                    active ? 'text-white' : 'text-[#475569]'
                  }`}
                >
                  {p === 'ALL' ? 'All Priority' : p}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Summary Strip */}
      <View className="flex-row justify-between border-b border-[#E2E8F0] bg-white px-4 py-2.5">
        <View className="items-center">
          <Text className="text-sm font-bold text-[#172554]">{summary.total}</Text>
          <Text className="text-[10px] text-[#64748B]">Tasks</Text>
        </View>
        <View className="items-center">
          <Text className="text-sm font-bold text-[#2454D6]">{summary.active}</Text>
          <Text className="text-[10px] text-[#64748B]">Active</Text>
        </View>
        <View className="items-center">
          <Text className="text-sm font-bold text-[#D97706]">{summary.pending}</Text>
          <Text className="text-[10px] text-[#64748B]">Pending Accept</Text>
        </View>
        <View className="items-center">
          <Text className="text-sm font-bold text-[#DC2626]">{summary.delayed}</Text>
          <Text className="text-[10px] text-[#64748B]">Delayed</Text>
        </View>
      </View>

      {/* Task Cards */}
      <ScrollView className="flex-1 px-4 pt-3">
        {productionOrders.length === 0 ? (
          <View className="mt-8 items-center rounded-xl border border-[#E2E8F0] bg-white p-6">
            <Layers size={28} color="#94A3B8" />
            <Text className="mt-2 text-sm font-bold text-[#172554]">
              No Production Tasks
            </Text>
            <Text className="mt-1 text-center text-xs text-[#64748B]">
              No active orders match the selected department or filters.
            </Text>
          </View>
        ) : (
          productionOrders.map((order) => {
            const pCol = priorityColors(order.priority);
            const nextStages = STAGE_ALLOWED_NEXT[order.productionStage] ?? [];
            const primaryNext = nextStages[0];
            const isDelayed =
              Boolean(order.expectedDeliveryDate) &&
              order.expectedDeliveryDate < today;
            const firstItem = order.items?.[0];
            const isBusy = busyOrderId === order.id;

            return (
              <View
                key={order.id}
                className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
              >
                <View className="flex-row items-center justify-between">
                  <TouchableOpacity onPress={() => onOpenOrder?.(order.id)}>
                    <Text className="text-sm font-bold text-[#2454D6]">
                      {order.orderNumber}
                    </Text>
                  </TouchableOpacity>
                  <View className="flex-row items-center gap-1.5">
                    {isDelayed && (
                      <View className="flex-row items-center gap-1 rounded bg-[#FEF2F2] px-2 py-0.5">
                        <Clock size={10} color="#DC2626" />
                        <Text className="text-[10px] font-bold text-[#DC2626]">
                          Delayed
                        </Text>
                      </View>
                    )}
                    <View
                      style={{
                        backgroundColor: pCol.bg,
                        borderColor: pCol.border,
                      }}
                      className="rounded border px-2 py-0.5"
                    >
                      <Text
                        style={{ color: pCol.text }}
                        className="text-[10px] font-bold"
                      >
                        {order.priority}
                      </Text>
                    </View>
                  </View>
                </View>

                <Text className="mt-1.5 text-sm font-bold text-[#172554]">
                  {order.customerBusinessName || order.customerName}
                </Text>

                {firstItem && (
                  <Text className="mt-0.5 text-xs text-[#475569]">
                    {firstItem.productName} • {firstItem.length}×{firstItem.breadth}×
                    {firstItem.height} {firstItem.sizeUnit} • {firstItem.quality} •{' '}
                    {order.totalQuantity} pcs
                    {order.items.length > 1
                      ? ` (+${order.items.length - 1} more)`
                      : ''}
                  </Text>
                )}

                <View className="mt-2.5 flex-row flex-wrap items-center justify-between rounded-lg bg-[#F5F7FB] px-3 py-2">
                  <View>
                    <Text className="text-[10px] font-semibold uppercase text-[#64748B]">
                      Current Stage
                    </Text>
                    <Text className="text-xs font-bold text-[#172554]">
                      {order.productionStage}
                    </Text>
                  </View>
                  <View className="items-end">
                    <Text className="text-[10px] font-semibold uppercase text-[#64748B]">
                      Dept / Worker
                    </Text>
                    <Text className="text-xs font-semibold text-[#172554]">
                      {order.assignedDepartmentName || 'Unassigned'} •{' '}
                      {order.assignedWorkerNames?.[0] || 'No Worker'}
                    </Text>
                  </View>
                </View>

                {/* Action Buttons */}
                <View className="mt-3 flex-row gap-2">
                  <TouchableOpacity
                    onPress={() => openAssignModal(order)}
                    className="flex-row items-center justify-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5"
                  >
                    <UserCheck size={14} color="#172554" />
                    <Text className="text-xs font-semibold text-[#172554]">
                      Assign
                    </Text>
                  </TouchableOpacity>

                  {primaryNext ? (
                    <TouchableOpacity
                      disabled={isBusy}
                      onPress={() => handleAdvanceStage(order, primaryNext)}
                      className="flex-1 flex-row items-center justify-center gap-1.5 rounded-lg bg-[#2454D6] px-3 py-2.5"
                    >
                      <CheckCircle2 size={14} color="#FFFFFF" />
                      <Text className="text-xs font-bold text-white">
                        {isBusy ? 'Updating...' : primaryNext}
                      </Text>
                      <ArrowRight size={14} color="#FFFFFF" />
                    </TouchableOpacity>
                  ) : (
                    <View className="flex-1 items-center justify-center rounded-lg bg-[#ECFDF5] py-2.5">
                      <Text className="text-xs font-bold text-[#059669]">
                        All Stages Complete
                      </Text>
                    </View>
                  )}

                  <TouchableOpacity
                    onPress={() => {
                      setOverrideOrder(order);
                      setOverrideStage(primaryNext || 'Cutting');
                      setOverrideReason('');
                    }}
                    className="items-center justify-center rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-2.5"
                  >
                    <AlertTriangle size={14} color="#D97706" />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
        <View className="h-8" />
      </ScrollView>

      {/* Assign Department & Worker Modal */}
      <Modal
        visible={Boolean(assignOrder)}
        transparent
        animationType="slide"
        onRequestClose={() => setAssignOrder(null)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View className="max-h-[82%] rounded-t-2xl bg-white p-5">
            <View className="flex-row items-center justify-between border-b border-[#E2E8F0] pb-3">
              <Text className="text-base font-bold text-[#172554]">
                Assign {assignOrder?.orderNumber}
              </Text>
              <TouchableOpacity onPress={() => setAssignOrder(null)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView className="mt-3">
              <Text className="text-xs font-bold uppercase text-[#64748B]">
                Department
              </Text>
              <View className="mt-2 flex-row flex-wrap gap-2">
                {activeDepts.map((d) => {
                  const selected =
                    assignDeptId === d.id || assignDeptId === d.name;
                  return (
                    <TouchableOpacity
                      key={d.id}
                      onPress={() => setAssignDeptId(d.id)}
                      className={`rounded-lg border px-3 py-2 ${
                        selected
                          ? 'border-[#2454D6] bg-[#EFF4FF]'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          selected ? 'text-[#2454D6]' : 'text-[#475569]'
                        }`}
                      >
                        {d.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text className="mt-4 text-xs font-bold uppercase text-[#64748B]">
                Worker
              </Text>
              <View className="mt-2 gap-2">
                {activeWorkers
                  .filter((w) => {
                    if (!assignDeptId) return true;
                    const deptObj = activeDepts.find(
                      (d) => d.id === assignDeptId || d.name === assignDeptId
                    );
                    if (!deptObj) return true;
                    return (
                      w.departmentId === deptObj.id ||
                      w.departmentName?.toLowerCase() ===
                        deptObj.name.toLowerCase()
                    );
                  })
                  .map((w) => {
                    const selected = assignWorkerUid === w.uid;
                    return (
                      <TouchableOpacity
                        key={w.uid}
                        onPress={() => setAssignWorkerUid(w.uid)}
                        className={`flex-row items-center justify-between rounded-lg border px-3.5 py-2.5 ${
                          selected
                            ? 'border-[#2454D6] bg-[#EFF4FF]'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <View>
                          <Text className="text-sm font-semibold text-[#172554]">
                            {w.displayName}
                          </Text>
                          <Text className="text-[11px] text-[#64748B]">
                            {w.departmentName || 'Unassigned'}
                            {w.isDemo ? ' • DEMO' : ''}
                          </Text>
                        </View>
                        {selected && <CheckCircle2 size={18} color="#2454D6" />}
                      </TouchableOpacity>
                    );
                  })}
              </View>
            </ScrollView>

            <TouchableOpacity
              disabled={assignSaving}
              onPress={saveAssignment}
              className="mt-4 items-center rounded-xl bg-[#2454D6] py-3.5"
            >
              <Text className="text-sm font-bold text-white">
                {assignSaving ? 'Saving Assignment...' : 'Save Assignment'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Manager Override Modal */}
      <Modal
        visible={Boolean(overrideOrder)}
        transparent
        animationType="slide"
        onRequestClose={() => setOverrideOrder(null)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View className="max-h-[82%] rounded-t-2xl bg-white p-5">
            <View className="flex-row items-center justify-between border-b border-[#E2E8F0] pb-3">
              <Text className="text-base font-bold text-[#172554]">
                Manager Stage Override ({overrideOrder?.orderNumber})
              </Text>
              <TouchableOpacity onPress={() => setOverrideOrder(null)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView className="mt-3">
              <Text className="text-xs font-bold uppercase text-[#64748B]">
                Target Stage
              </Text>
              <View className="mt-2 flex-row flex-wrap gap-2">
                {PRODUCTION_STAGE_SEQUENCE.map((stage) => {
                  const selected = overrideStage === stage;
                  return (
                    <TouchableOpacity
                      key={stage}
                      onPress={() => setOverrideStage(stage)}
                      className={`rounded-lg border px-3 py-1.5 ${
                        selected
                          ? 'border-[#D97706] bg-[#FFFBEB]'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          selected ? 'text-[#D97706]' : 'text-[#475569]'
                        }`}
                      >
                        {stage}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text className="mt-4 text-xs font-bold uppercase text-[#64748B]">
                Mandatory Override Reason
              </Text>
              <TextInput
                value={overrideReason}
                onChangeText={setOverrideReason}
                placeholder="Explain why stage sequence is being overridden..."
                multiline
                className="mt-2 min-h-[80px] rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] p-3 text-sm text-[#172554]"
              />
            </ScrollView>
            <TouchableOpacity
              onPress={confirmOverride}
              className="mt-4 items-center rounded-xl bg-[#D97706] py-3.5"
            >
              <Text className="text-sm font-bold text-white">
                Confirm Override & Audit Log
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}
