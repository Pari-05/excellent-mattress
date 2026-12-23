import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  History,
  Home,
  LogOut,
  Printer,
  User,
  X,
} from 'lucide-react-native';
import { PRODUCTION_STAGE_SEQUENCE } from '@mms/shared-constants';
import { advanceProductionStageTransaction } from '@mms/shared-firebase';
import { getAvailableNextStagesForActor } from '@mms/shared-validation';
import type {
  BusinessSettings,
  Order,
  ProductionHistoryEntry,
  ProductionStage,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { printOrShareDocument } from '@/lib/documents';

const WorkerTab = createBottomTabNavigator();

function getStageActionLabel(stage: ProductionStage): string {
  switch (stage) {
    case 'Accepted':
      return 'Accept Task';
    case 'Cutting':
      return 'Start Cutting';
    case 'Cutting Completed':
      return 'Complete Cutting';
    case 'Stitching':
      return 'Start Stitching';
    case 'Stitching Completed':
      return 'Complete Stitching';
    case 'Packing':
      return 'Start Packing';
    case 'Packing Completed':
      return 'Complete Packing';
    case 'Quality Checked':
      return 'Mark Quality Checked';
    case 'Ready for Dispatch':
      return 'Ready for Dispatch';
    case 'Dispatched':
      return 'Mark Dispatched';
    default:
      return stage;
  }
}

export function WorkerMobileShell({
  profile,
  orders,
  productionHistory,
  settings,
}: {
  profile: UserProfile;
  orders: Order[];
  productionHistory: ProductionHistoryEntry[];
  settings: BusinessSettings | null;
}) {
  const { logout } = useAuth();
  const [selectedTask, setSelectedTask] = useState<Order | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const formattedDate = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  const activeTasks = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.orderStatus !== 'Cancelled' &&
          o.orderStatus !== 'Completed' &&
          o.orderStatus !== 'Dispatched'
      ),
    [orders]
  );

  const urgentTasks = useMemo(
    () => activeTasks.filter((o) => o.priority === 'Urgent'),
    [activeTasks]
  );

  const pendingTasks = useMemo(
    () =>
      activeTasks.filter((o) => o.productionStage === 'Pending Acceptance'),
    [activeTasks]
  );

  const inProgressTasks = useMemo(
    () =>
      activeTasks.filter((o) => o.productionStage !== 'Pending Acceptance'),
    [activeTasks]
  );

  const completedTasks = useMemo(
    () =>
      orders.filter(
        (o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched'
      ),
    [orders]
  );

  const todaysWorkload = useMemo(
    () =>
      activeTasks.filter(
        (o) => !o.expectedDeliveryDate || o.expectedDeliveryDate <= today
      ),
    [activeTasks, today]
  );

  const liveSelectedTask = useMemo(() => {
    if (!selectedTask) return null;
    return orders.find((o) => o.id === selectedTask.id) || selectedTask;
  }, [selectedTask, orders]);

  const confirmAndAdvance = (order: Order, nextStage: ProductionStage) => {
    const label = getStageActionLabel(nextStage);
    Alert.alert(
      `${label}?`,
      `Confirm updating order ${order.orderNumber} from "${order.productionStage}" to "${nextStage}".`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: label,
          onPress: async () => {
            if (!db) return;
            setBusyOrderId(order.id);
            try {
              await advanceProductionStageTransaction({
                db,
                actor: profile,
                orderId: order.id,
                targetStage: nextStage,
              });
              Alert.alert(
                'Progress Saved',
                `${order.orderNumber} updated to ${nextStage}.`
              );
            } catch (err: unknown) {
              Alert.alert(
                'Action Not Allowed',
                err instanceof Error
                  ? err.message
                  : 'Unable to update production stage.'
              );
            } finally {
              setBusyOrderId(null);
            }
          },
        },
      ]
    );
  };

  const handlePrintSlip = async (order: Order) => {
    if (!settings) return;
    try {
      await printOrShareDocument({
        documentType: 'packing_slip',
        documentNumber: `SLIP-${order.orderNumber}`,
        order,
        settings,
        share: false,
      });
    } catch (err: unknown) {
      Alert.alert(
        'Print Error',
        err instanceof Error ? err.message : 'Unable to open packing slip.'
      );
    }
  };

  const renderTaskCard = (order: Order) => {
    const nextStages = getAvailableNextStagesForActor(
      order.productionStage,
      profile
    );
    const primaryNext = nextStages[0];
    const firstItem = order.items?.[0];
    const isBusy = busyOrderId === order.id;

    const pBg =
      order.priority === 'Urgent'
        ? '#FEF2F2'
        : order.priority === 'Semi-Urgent'
        ? '#FFFBEB'
        : '#EFF4FF';
    const pText =
      order.priority === 'Urgent'
        ? '#DC2626'
        : order.priority === 'Semi-Urgent'
        ? '#D97706'
        : '#2454D6';

    return (
      <TouchableOpacity
        key={order.id}
        onPress={() => setSelectedTask(order)}
        className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
      >
        <View className="flex-row items-center justify-between">
          <Text className="text-base font-bold text-[#2454D6]">
            {order.orderNumber}
          </Text>
          <View style={{ backgroundColor: pBg }} className="rounded px-2.5 py-1">
            <Text style={{ color: pText }} className="text-xs font-bold">
              {order.priority}
            </Text>
          </View>
        </View>

        <Text className="mt-1 text-base font-bold text-[#172554]">
          {order.customerBusinessName || order.customerName}
        </Text>

        {firstItem && (
          <View className="mt-2 rounded-lg bg-[#F5F7FB] p-3">
            <Text className="text-sm font-bold text-[#172554]">
              {firstItem.productName} • Qty {order.totalQuantity}
            </Text>
            <Text className="mt-0.5 text-xs text-[#475569]">
              Size: {firstItem.length}×{firstItem.breadth}×{firstItem.height}{' '}
              {firstItem.sizeUnit} • {firstItem.quality} •{' '}
              {firstItem.colour}
            </Text>
          </View>
        )}

        <View className="mt-2.5 flex-row items-center justify-between">
          <Text className="text-xs font-semibold text-[#475569]">
            Stage: <Text className="text-[#172554]">{order.productionStage}</Text>
          </Text>
          <Text className="text-xs text-[#64748B]">
            Due {order.expectedDeliveryDate || '-'}
          </Text>
        </View>

        {primaryNext ? (
          <TouchableOpacity
            disabled={isBusy}
            onPress={() => confirmAndAdvance(order, primaryNext)}
            className="mt-3 items-center rounded-xl bg-[#2454D6] py-3.5"
          >
            <Text className="text-sm font-bold text-white">
              {isBusy ? 'Updating...' : getStageActionLabel(primaryNext)}
            </Text>
          </TouchableOpacity>
        ) : (
          <View className="mt-3 items-center rounded-xl bg-[#ECFDF5] py-3">
            <Text className="text-xs font-bold text-[#059669]">
              Waiting for Next Department ({order.productionStage})
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const renderHomeTab = () => (
    <ScrollView className="flex-1 bg-[#F5F7FB] px-4 pt-3">
      {/* Worker Header */}
      <View className="flex-row items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-4">
        <View className="flex-1 pr-2">
          <Text className="text-[11px] font-bold uppercase tracking-wider text-[#2454D6]">
            EXCELLENT CREATION • {formattedDate}
          </Text>
          <Text className="mt-0.5 text-lg font-bold text-[#172554]">
            {profile.displayName}
          </Text>
          <Text className="text-xs font-semibold text-[#64748B]">
            {profile.departmentName || 'Production'} Department
          </Text>
        </View>
        <View className="relative h-10 w-10 items-center justify-center rounded-full bg-[#EFF4FF]">
          <Bell size={18} color="#2454D6" />
          {urgentTasks.length + pendingTasks.length > 0 && (
            <View className="absolute -right-1 -top-1 min-w-[18px] items-center rounded-full bg-[#DC2626] px-1 py-0.5">
              <Text className="text-[10px] font-bold text-white">
                {urgentTasks.length + pendingTasks.length}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* 6 Worker Stat Cards */}
      <View className="mt-3 flex-row flex-wrap justify-between">
        {[
          { label: 'Assigned Tasks', val: activeTasks.length, color: '#2454D6' },
          {
            label: "Today's Workload",
            val: todaysWorkload.length,
            color: '#172554',
          },
          { label: 'Pending Accept', val: pendingTasks.length, color: '#D97706' },
          { label: 'Urgent Tasks', val: urgentTasks.length, color: '#DC2626' },
          { label: 'In Progress', val: inProgressTasks.length, color: '#2454D6' },
          { label: 'Completed', val: completedTasks.length, color: '#059669' },
        ].map((st) => (
          <View
            key={st.label}
            className="mb-2.5 w-[31.8%] rounded-xl border border-[#E2E8F0] bg-white p-3"
          >
            <Text style={{ color: st.color }} className="text-xl font-bold">
              {st.val}
            </Text>
            <Text className="mt-0.5 text-[10px] font-semibold text-[#64748B]">
              {st.label}
            </Text>
          </View>
        ))}
      </View>

      {/* TODAY'S TASKS */}
      <Text className="mt-2 text-sm font-bold uppercase tracking-wider text-[#172554]">
        Today&apos;s Tasks
      </Text>
      <View className="mt-2.5">
        {activeTasks.length === 0 ? (
          <View className="items-center rounded-xl border border-[#E2E8F0] bg-white p-6">
            <CheckCircle2 size={32} color="#059669" />
            <Text className="mt-2 text-sm font-bold text-[#172554]">
              All Caught Up
            </Text>
            <Text className="mt-1 text-center text-xs text-[#64748B]">
              No pending tasks assigned to you right now.
            </Text>
          </View>
        ) : (
          activeTasks.map(renderTaskCard)
        )}
      </View>
      <View className="h-8" />
    </ScrollView>
  );

  const renderTaskListTab = (list: Order[], emptyTitle: string) => (
    <ScrollView className="flex-1 bg-[#F5F7FB] px-4 pt-3">
      {list.length === 0 ? (
        <View className="mt-8 items-center rounded-xl border border-[#E2E8F0] bg-white p-6">
          <Clock size={28} color="#94A3B8" />
          <Text className="mt-2 text-sm font-bold text-[#172554]">
            {emptyTitle}
          </Text>
        </View>
      ) : (
        list.map(renderTaskCard)
      )}
      <View className="h-8" />
    </ScrollView>
  );

  const renderHistoryTab = () => (
    <ScrollView className="flex-1 bg-[#F5F7FB] px-4 pt-3">
      <Text className="mb-2 text-xs font-bold uppercase tracking-wider text-[#64748B]">
        Completed Orders ({completedTasks.length})
      </Text>
      {completedTasks.map((o) => (
        <View
          key={o.id}
          className="mb-2.5 rounded-xl border border-[#E2E8F0] bg-white p-3.5"
        >
          <View className="flex-row justify-between">
            <Text className="text-sm font-bold text-[#172554]">
              {o.orderNumber}
            </Text>
            <Text className="text-xs font-bold text-[#059669]">
              {o.productionStage}
            </Text>
          </View>
          <Text className="mt-0.5 text-xs text-[#64748B]">
            {o.totalQuantity} pcs • {o.expectedDeliveryDate}
          </Text>
        </View>
      ))}

      <Text className="mb-2 mt-4 text-xs font-bold uppercase tracking-wider text-[#64748B]">
        Recent Stage Updates ({productionHistory.length})
      </Text>
      {productionHistory.slice(0, 20).map((h) => (
        <View
          key={h.id}
          className="mb-2 rounded-xl border border-[#E2E8F0] bg-white p-3"
        >
          <Text className="text-xs font-bold text-[#2454D6]">
            {h.orderNumber}
          </Text>
          <Text className="mt-0.5 text-xs font-semibold text-[#172554]">
            {h.fromStage || 'Created'} → {h.toStage}
          </Text>
          <Text className="mt-0.5 text-[10px] text-[#64748B]">
            {h.departmentName} • {h.timestamp.slice(0, 16).replace('T', ' ')}
          </Text>
        </View>
      ))}
      <View className="h-8" />
    </ScrollView>
  );

  const renderProfileTab = () => (
    <ScrollView className="flex-1 bg-[#F5F7FB] px-4 pt-3">
      <View className="rounded-xl border border-[#E2E8F0] bg-white p-5">
        <View className="h-14 w-14 items-center justify-center rounded-full bg-[#2454D6]">
          <Text className="text-lg font-bold text-white">
            {profile.displayName
              .split(' ')
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </Text>
        </View>
        <Text className="mt-3 text-lg font-bold text-[#172554]">
          {profile.displayName}
        </Text>
        <Text className="text-xs text-[#64748B]">{profile.email}</Text>
        <View className="mt-3 flex-row gap-2">
          <View className="rounded-lg bg-[#EFF4FF] px-3 py-1.5">
            <Text className="text-xs font-bold text-[#2454D6]">
              Dept: {profile.departmentName || 'Production'}
            </Text>
          </View>
          <View className="rounded-lg bg-[#ECFDF5] px-3 py-1.5">
            <Text className="text-xs font-bold text-[#059669]">Active</Text>
          </View>
        </View>
      </View>

      <TouchableOpacity
        onPress={logout}
        className="mt-4 flex-row items-center justify-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] py-3.5"
      >
        <LogOut size={16} color="#DC2626" />
        <Text className="text-sm font-bold text-[#DC2626]">Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );

  return (
    <NavigationContainer>
      <WorkerTab.Navigator
        screenOptions={{
          headerShown: true,
          headerStyle: { backgroundColor: '#FFFFFF' },
          headerTintColor: '#172554',
          headerTitleStyle: { fontWeight: 'bold', fontSize: 16 },
          tabBarStyle: {
            backgroundColor: '#FFFFFF',
            borderTopColor: '#E2E8F0',
            height: 60,
            paddingBottom: 6,
          },
          tabBarActiveTintColor: '#2454D6',
          tabBarInactiveTintColor: '#64748B',
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        }}
      >
        <WorkerTab.Screen
          name="Home"
          options={{
            title: 'EXCELLENT CREATION',
            tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
          }}
        >
          {renderHomeTab}
        </WorkerTab.Screen>

        <WorkerTab.Screen
          name="My Tasks"
          options={{
            tabBarIcon: ({ color, size }) => (
              <ClipboardList color={color} size={size} />
            ),
          }}
        >
          {() => renderTaskListTab(activeTasks, 'No Active Assigned Tasks')}
        </WorkerTab.Screen>

        <WorkerTab.Screen
          name="Urgent"
          options={{
            tabBarIcon: ({ color, size }) => (
              <AlertTriangle color={color} size={size} />
            ),
          }}
        >
          {() => renderTaskListTab(urgentTasks, 'No Urgent Tasks')}
        </WorkerTab.Screen>

        <WorkerTab.Screen
          name="History"
          options={{
            tabBarIcon: ({ color, size }) => (
              <History color={color} size={size} />
            ),
          }}
        >
          {renderHistoryTab}
        </WorkerTab.Screen>

        <WorkerTab.Screen
          name="Profile"
          options={{
            tabBarIcon: ({ color, size }) => <User color={color} size={size} />,
          }}
        >
          {renderProfileTab}
        </WorkerTab.Screen>
      </WorkerTab.Navigator>

      {/* Focused Worker Task Detail Modal */}
      <Modal
        visible={Boolean(liveSelectedTask)}
        animationType="slide"
        onRequestClose={() => setSelectedTask(null)}
      >
        {liveSelectedTask && (
          <View className="flex-1 bg-[#F5F7FB]">
            <View className="flex-row items-center justify-between border-b border-[#E2E8F0] bg-white px-4 pb-3 pt-10">
              <View>
                <Text className="text-base font-bold text-[#172554]">
                  {liveSelectedTask.orderNumber}
                </Text>
                <Text className="text-xs font-semibold text-[#2454D6]">
                  {liveSelectedTask.productionStage} • {liveSelectedTask.priority}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedTask(null)}>
                <X size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView className="flex-1 px-4 pt-3">
              <View className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
                <Text className="text-xs font-bold uppercase text-[#64748B]">
                  Mattress Specifications ({liveSelectedTask.totalQuantity} pcs)
                </Text>
                {liveSelectedTask.items.map((item) => (
                  <View
                    key={item.id}
                    className="mt-2.5 rounded-lg bg-[#F5F7FB] p-3"
                  >
                    <Text className="text-sm font-bold text-[#172554]">
                      {item.productName} × {item.quantity}
                    </Text>
                    <Text className="mt-1 text-xs text-[#475569]">
                      Dimensions: {item.length} × {item.breadth} × {item.height}{' '}
                      {item.sizeUnit}
                    </Text>
                    <Text className="mt-0.5 text-xs text-[#475569]">
                      Quality: {item.quality} • Colour: {item.colour}
                      {item.privateLabel ? ' • Private Label' : ''}
                    </Text>
                    {item.specialInstructions && (
                      <Text className="mt-1.5 text-xs font-semibold text-[#D97706]">
                        Instructions: {item.specialInstructions}
                      </Text>
                    )}
                  </View>
                ))}
              </View>

              {liveSelectedTask.notes && (
                <View className="mb-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4">
                  <Text className="text-xs font-bold uppercase text-[#92400E]">
                    Order Notes
                  </Text>
                  <Text className="mt-1 text-xs text-[#92400E]">
                    {liveSelectedTask.notes}
                  </Text>
                </View>
              )}

              <View className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
                <Text className="text-xs font-bold uppercase text-[#64748B]">
                  Stage Progress
                </Text>
                <View className="mt-2.5">
                  {PRODUCTION_STAGE_SEQUENCE.map((st, idx) => {
                    const curIdx = PRODUCTION_STAGE_SEQUENCE.indexOf(
                      liveSelectedTask.productionStage
                    );
                    const done = idx < curIdx;
                    const cur = idx === curIdx;
                    return (
                      <View key={st} className="mb-2 flex-row items-center">
                        <View
                          className={`h-4 w-4 rounded-full ${
                            done
                              ? 'bg-[#059669]'
                              : cur
                              ? 'bg-[#2454D6]'
                              : 'bg-[#E2E8F0]'
                          }`}
                        />
                        <Text
                          className={`ml-2 text-xs ${
                            cur
                              ? 'font-bold text-[#2454D6]'
                              : done
                              ? 'font-semibold text-[#172554]'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          {st}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {profile.permissions.includes('print_packing_slips') && (
                <TouchableOpacity
                  onPress={() => handlePrintSlip(liveSelectedTask)}
                  className="mb-6 flex-row items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white py-3.5"
                >
                  <Printer size={16} color="#172554" />
                  <Text className="text-sm font-bold text-[#172554]">
                    Print A5 Packing Slip
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>

            {/* Consistent Bottom Primary Action */}
            {(() => {
              const next = getAvailableNextStagesForActor(
                liveSelectedTask.productionStage,
                profile
              )[0];
              if (!next) return null;
              const isBusy = busyOrderId === liveSelectedTask.id;
              return (
                <View className="border-t border-[#E2E8F0] bg-white p-4">
                  <TouchableOpacity
                    disabled={isBusy}
                    onPress={() => confirmAndAdvance(liveSelectedTask, next)}
                    className="items-center rounded-xl bg-[#2454D6] py-4"
                  >
                    <Text className="text-base font-bold text-white">
                      {isBusy ? 'Updating...' : getStageActionLabel(next)}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })()}
          </View>
        )}
      </Modal>
    </NavigationContainer>
  );
}
