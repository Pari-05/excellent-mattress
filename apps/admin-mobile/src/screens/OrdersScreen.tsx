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
  CheckCircle2,
  CreditCard,
  FileText,
  PauseCircle,
  Plus,
  Printer,
  Search,
  Share2,
  Trash2,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react-native';
import { doc, updateDoc } from 'firebase/firestore';
import {
  createOrderTransaction,
  generateDocumentTransaction,
  recordPaymentTransaction,
} from '@mms/shared-firebase';
import {
  DEFAULT_COLOURS,
  DEFAULT_QUALITIES,
  ORDER_PRIORITIES,
  PAYMENT_METHODS,
  PRODUCTION_STAGE_SEQUENCE,
  STANDARD_MATTRESS_SIZES,
} from '@mms/shared-constants';
import {
  calculateOrderItemTotals,
  calculateOrderTotals,
  createOrderSchema,
} from '@mms/shared-validation';
import type {
  BusinessSettings,
  Customer,
  DeliveryMethod,
  Department,
  DocumentType,
  Order,
  OrderItem,
  OrderPriority,
  PaymentMethod,
  PaymentRecord,
  Product,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { printOrShareDocument } from '@/lib/documents';

export type OrderTabKey =
  | 'All'
  | 'Open'
  | 'Urgent'
  | 'On Hold'
  | 'Cancelled'
  | 'Completed';

export function OrdersScreen({
  orders,
  customers,
  products,
  departments,
  workers,
  payments,
  settings,
  initialTab = 'All',
  selectedOrderId = null,
  onClearSelectedOrder,
}: {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  departments: Department[];
  workers: UserProfile[];
  payments: PaymentRecord[];
  settings: BusinessSettings | null;
  initialTab?: OrderTabKey;
  selectedOrderId?: string | null;
  onClearSelectedOrder?: () => void;
}) {
  const { profile } = useAuth();
  const currency = settings?.currencySymbol || '₹';

  const [activeTab, setActiveTab] = useState<OrderTabKey>(initialTab);
  const [search, setSearch] = useState('');
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [detailSegment, setDetailSegment] = useState<'Order' | 'Customer'>(
    'Order'
  );

  // Payment modal state
  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  // New Order 4-Step Wizard state
  const [showCreate, setShowCreate] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [creating, setCreating] = useState(false);

  const [customerId, setCustomerId] = useState(customers[0]?.id || '');
  const [priority, setPriority] = useState<OrderPriority>('Normal');
  const [deliveryMethod, setDeliveryMethod] =
    useState<DeliveryMethod>('Porter');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [onHold, setOnHold] = useState(false);
  const [departmentId, setDepartmentId] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [advancePayment, setAdvancePayment] = useState('0');
  const [notes, setNotes] = useState('');

  // Draft item builder
  const [items, setItems] = useState<OrderItem[]>([]);
  const [itemProductId, setItemProductId] = useState(products[0]?.id || '');
  const [itemSizeIdx, setItemSizeIdx] = useState(2); // Queen default
  const [itemQuality, setItemQuality] = useState(DEFAULT_QUALITIES[0]);
  const [itemColour, setItemColour] = useState(DEFAULT_COLOURS[0]);
  const [itemQty, setItemQty] = useState('1');
  const [itemPrivateLabel, setItemPrivateLabel] = useState(false);
  const [itemSpecial, setItemSpecial] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (selectedOrderId) {
      const found = orders.find((o) => o.id === selectedOrderId);
      if (found) {
        setDetailOrder(found);
        setDetailSegment('Order');
      }
      onClearSelectedOrder?.();
    }
  }, [selectedOrderId, orders, onClearSelectedOrder]);

  // Keep detailOrder synced with real-time snapshot
  const liveDetailOrder = useMemo(() => {
    if (!detailOrder) return null;
    return orders.find((o) => o.id === detailOrder.id) || detailOrder;
  }, [detailOrder, orders]);

  const tabCounts = useMemo(() => {
    return {
      All: orders.length,
      Open: orders.filter(
        (o) =>
          o.orderStatus !== 'Completed' &&
          o.orderStatus !== 'Cancelled' &&
          o.orderStatus !== 'On Hold' &&
          o.orderStatus !== 'Dispatched'
      ).length,
      Urgent: orders.filter((o) => o.priority === 'Urgent').length,
      'On Hold': orders.filter((o) => o.orderStatus === 'On Hold').length,
      Cancelled: orders.filter((o) => o.orderStatus === 'Cancelled').length,
      Completed: orders.filter(
        (o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched'
      ).length,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (activeTab === 'Open') {
        if (
          o.orderStatus === 'Completed' ||
          o.orderStatus === 'Cancelled' ||
          o.orderStatus === 'On Hold' ||
          o.orderStatus === 'Dispatched'
        ) {
          return false;
        }
      } else if (activeTab === 'Urgent') {
        if (o.priority !== 'Urgent') return false;
      } else if (activeTab === 'On Hold') {
        if (o.orderStatus !== 'On Hold') return false;
      } else if (activeTab === 'Cancelled') {
        if (o.orderStatus !== 'Cancelled') return false;
      } else if (activeTab === 'Completed') {
        if (o.orderStatus !== 'Completed' && o.orderStatus !== 'Dispatched') {
          return false;
        }
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          o.orderNumber,
          o.customerName,
          o.customerBusinessName,
          o.customerPhone,
          o.productionStage,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, activeTab, search]);

  const selectedCustomer = customers.find((c) => c.id === customerId);
  const activeDepts = departments.filter((d) => d.active);
  const activeWorkers = workers.filter((w) => w.role === 'worker' && w.active);

  const openWizard = () => {
    const firstCust = customers[0];
    setCustomerId(firstCust?.id || '');
    setDeliveryAddress(firstCust?.address || '');
    setItemProductId(products[0]?.id || '');
    setDepartmentId(activeDepts[0]?.id || '');
    setWorkerId('');
    setItems([]);
    setAdvancePayment('0');
    setNotes('');
    setOnHold(false);
    setWizardStep(1);
    setShowCreate(true);
  };

  const addDraftItem = () => {
    const prod = products.find((p) => p.id === itemProductId) || products[0];
    if (!prod) {
      Alert.alert('No Product', 'Please add a product first.');
      return;
    }
    const sz = STANDARD_MATTRESS_SIZES[itemSizeIdx] || STANDARD_MATTRESS_SIZES[0];
    const qty = Math.max(1, Number(itemQty) || 1);
    const unitPrice =
      selectedCustomer?.category === 'Wholesaler' ||
      selectedCustomer?.category === 'Distributor'
        ? prod.wholesalePrice
        : prod.retailPrice;

    const gstEnabled = settings?.gstEnabled ?? true;
    const taxRate = prod.gstRate ?? settings?.defaultGstRate ?? 18;
    const baseItem = {
      id: `item_${Date.now()}_${items.length}`,
      productId: prod.id,
      productName: prod.name,
      length: sz.length,
      breadth: sz.breadth,
      height: sz.height,
      sizeUnit: sz.unit,
      quality: itemQuality,
      colour: itemColour,
      quantity: qty,
      unitPrice,
      discountAmount: 0,
      taxRate,
      privateLabel: itemPrivateLabel,
      specialInstructions: itemSpecial.trim() || undefined,
    };
    const { taxAmount, lineTotal } = calculateOrderItemTotals(baseItem, gstEnabled);
    const item: OrderItem = {
      ...baseItem,
      taxAmount,
      lineTotal,
    };
    setItems((prev) => [...prev, item]);
    setItemSpecial('');
    setItemQty('1');
  };

  const draftTotals = useMemo(
    () => calculateOrderTotals(items, settings?.gstEnabled ?? true),
    [items, settings]
  );

  const handleSubmitOrder = async () => {
    if (!profile || !db) return;
    if (items.length === 0) {
      Alert.alert('Add Item', 'Please add at least one mattress item.');
      setWizardStep(2);
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const payload = {
      customerId,
      items,
      orderDate: today,
      expectedDeliveryDate,
      priority,
      onHold,
      deliveryMethod,
      deliveryAddress:
        deliveryAddress.trim() || selectedCustomer?.address || 'Factory Pickup',
      paymentMethod,
      advancePayment: Number(advancePayment) || 0,
      assignedDepartmentId: departmentId || undefined,
      assignedWorkerIds: workerId ? [workerId] : [],
      notes: notes.trim() || undefined,
    };

    const parsed = createOrderSchema.safeParse(payload);
    if (!parsed.success) {
      Alert.alert(
        'Validation Error',
        parsed.error.issues[0]?.message || 'Check order fields.'
      );
      return;
    }

    setCreating(true);
    try {
      const created = await createOrderTransaction({
        db,
        actor: profile,
        input: parsed.data,
      });
      setShowCreate(false);
      setDetailOrder(created);
      Alert.alert(
        'Order Created',
        `Order ${created.orderNumber} saved and synced.`
      );
    } catch (err: unknown) {
      Alert.alert(
        'Order Creation Failed',
        err instanceof Error ? err.message : 'Unable to save order.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleToggleHold = async (order: Order) => {
    if (!db) return;
    const nextStatus =
      order.orderStatus === 'On Hold' ? 'In Production' : 'On Hold';
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        orderStatus: nextStatus,
        updatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Could not update order status.'
      );
    }
  };

  const handleCancelOrder = (order: Order) => {
    Alert.alert(
      'Cancel Order?',
      `Mark ${order.orderNumber} as Cancelled?`,
      [
        { text: 'Keep Order', style: 'cancel' },
        {
          text: 'Cancel Order',
          style: 'destructive',
          onPress: async () => {
            if (!db) return;
            try {
              await updateDoc(doc(db, 'orders', order.id), {
                orderStatus: 'Cancelled',
                updatedAt: new Date().toISOString(),
              });
            } catch (err: unknown) {
              Alert.alert(
                'Error',
                err instanceof Error ? err.message : 'Could not cancel order.'
              );
            }
          },
        },
      ]
    );
  };

  const handleRecordPayment = async () => {
    if (!profile || !liveDetailOrder || !db) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid payment amount.');
      return;
    }
    setPayBusy(true);
    try {
      await recordPaymentTransaction({
        db,
        actor: profile,
        input: {
          orderId: liveDetailOrder.id,
          amount: amt,
          type: 'payment',
          method: payMethod,
          referenceNumber: payRef.trim() || undefined,
          paymentDate: new Date().toISOString().slice(0, 10),
          notes: payNotes.trim() || undefined,
          idempotencyKey: `mob_pay_${liveDetailOrder.id}_${Date.now()}`,
        },
      });
      setShowPayModal(false);
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      Alert.alert('Payment Recorded', 'Order balance updated in real time.');
    } catch (err: unknown) {
      Alert.alert(
        'Payment Error',
        err instanceof Error ? err.message : 'Failed to record payment.'
      );
    } finally {
      setPayBusy(false);
    }
  };

  const handleDocAction = async (
    order: Order,
    docType: DocumentType,
    share: boolean
  ) => {
    if (!profile || !settings || !db) return;
    try {
      const receipt = await generateDocumentTransaction({
        db,
        actor: profile,
        orderId: order.id,
        documentType: docType,
      });
      const latestPay = payments.find((p) => p.orderId === order.id);
      await printOrShareDocument({
        documentType: docType,
        documentNumber: receipt.documentNumber,
        order,
        payment: latestPay,
        settings,
        share,
      });
    } catch (err: unknown) {
      Alert.alert(
        'Document Error',
        err instanceof Error ? err.message : 'Could not generate document.'
      );
    }
  };

  const priorityColors = (p: OrderPriority) => {
    if (p === 'Urgent') return { bg: '#FEF2F2', text: '#DC2626' };
    if (p === 'Semi-Urgent') return { bg: '#FFFBEB', text: '#D97706' };
    return { bg: '#EFF4FF', text: '#2454D6' };
  };

  const statusColors = (s: Order['orderStatus']) => {
    if (s === 'Completed' || s === 'Dispatched')
      return { bg: '#ECFDF5', text: '#059669' };
    if (s === 'Cancelled') return { bg: '#FEF2F2', text: '#DC2626' };
    if (s === 'On Hold') return { bg: '#FFFBEB', text: '#D97706' };
    return { bg: '#EFF4FF', text: '#2454D6' };
  };

  const orderPayments = useMemo(() => {
    if (!liveDetailOrder) return [];
    return payments.filter((p) => p.orderId === liveDetailOrder.id);
  }, [liveDetailOrder, payments]);

  return (
    <View className="flex-1 bg-[#F5F7FB]">
      {/* Top Search & New Order */}
      <View className="border-b border-[#E2E8F0] bg-white px-4 pb-3 pt-3">
        <View className="flex-row items-center gap-2">
          <View className="flex-1 flex-row items-center rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2">
            <Search size={16} color="#64748B" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search order ID, party, phone..."
              placeholderTextColor="#94A3B8"
              className="ml-2 flex-1 text-sm text-[#172554]"
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <X size={16} color="#64748B" />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            onPress={openWizard}
            className="flex-row items-center gap-1 rounded-lg bg-[#2454D6] px-3.5 py-2.5"
          >
            <Plus size={16} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white">New</Text>
          </TouchableOpacity>
        </View>

        {/* 6 Master Order Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-2.5"
        >
          {(
            [
              'All',
              'Open',
              'Urgent',
              'On Hold',
              'Cancelled',
              'Completed',
            ] as OrderTabKey[]
          ).map((tab) => {
            const active = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => setActiveTab(tab)}
                className={`mr-2 flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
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
                  {tab}
                </Text>
                <View
                  className={`rounded-full px-1.5 py-0.5 ${
                    active ? 'bg-white/20' : 'bg-[#F1F5F9]'
                  }`}
                >
                  <Text
                    className={`text-[10px] font-bold ${
                      active ? 'text-white' : 'text-[#172554]'
                    }`}
                  >
                    {tabCounts[tab]}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Order Cards List */}
      <ScrollView className="flex-1 px-4 pt-3">
        {filteredOrders.length === 0 ? (
          <View className="mt-8 items-center rounded-xl border border-[#E2E8F0] bg-white p-6">
            <Text className="text-sm font-bold text-[#172554]">
              No Orders in {activeTab}
            </Text>
            <Text className="mt-1 text-center text-xs text-[#64748B]">
              Try switching tabs or tap + New to create an order.
            </Text>
          </View>
        ) : (
          filteredOrders.map((order) => {
            const pCol = priorityColors(order.priority);
            const sCol = statusColors(order.orderStatus);
            return (
              <TouchableOpacity
                key={order.id}
                onPress={() => {
                  setDetailOrder(order);
                  setDetailSegment('Order');
                }}
                className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm font-bold text-[#2454D6]">
                    {order.orderNumber}
                  </Text>
                  <View className="flex-row items-center gap-1.5">
                    <View
                      style={{ backgroundColor: pCol.bg }}
                      className="rounded px-2 py-0.5"
                    >
                      <Text
                        style={{ color: pCol.text }}
                        className="text-[10px] font-bold"
                      >
                        {order.priority}
                      </Text>
                    </View>
                    <View
                      style={{ backgroundColor: sCol.bg }}
                      className="rounded px-2 py-0.5"
                    >
                      <Text
                        style={{ color: sCol.text }}
                        className="text-[10px] font-bold"
                      >
                        {order.orderStatus}
                      </Text>
                    </View>
                  </View>
                </View>

                <Text className="mt-1.5 text-sm font-bold text-[#172554]">
                  {order.customerBusinessName || order.customerName}
                </Text>
                <Text className="mt-0.5 text-xs text-[#64748B]">
                  {order.totalQuantity} pcs • {order.productionStage} •{' '}
                  {order.assignedDepartmentName || 'Unassigned'}
                </Text>

                <View className="mt-3 flex-row items-center justify-between border-t border-[#F1F5F9] pt-2.5">
                  <Text className="text-xs font-bold text-[#172554]">
                    {currency}
                    {order.grandTotal.toLocaleString('en-IN')}
                  </Text>
                  <Text
                    className={`text-xs font-semibold ${
                      order.balanceDue > 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                    }`}
                  >
                    {order.balanceDue > 0
                      ? `Due: ${currency}${order.balanceDue.toLocaleString('en-IN')}`
                      : 'Paid in Full'}
                  </Text>
                  <Text className="text-[11px] text-[#64748B]">
                    {order.expectedDeliveryDate}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}
        <View className="h-8" />
      </ScrollView>

      {/* Segmented Order Detail Modal */}
      <Modal
        visible={Boolean(liveDetailOrder)}
        animationType="slide"
        onRequestClose={() => setDetailOrder(null)}
      >
        {liveDetailOrder && (
          <View className="flex-1 bg-[#F5F7FB]">
            {/* Top Bar */}
            <View className="flex-row items-center justify-between border-b border-[#E2E8F0] bg-white px-4 pb-3 pt-10">
              <View>
                <Text className="text-base font-bold text-[#172554]">
                  {liveDetailOrder.orderNumber}
                </Text>
                <Text className="text-xs text-[#64748B]">
                  {liveDetailOrder.orderDate} • Due{' '}
                  {liveDetailOrder.expectedDeliveryDate}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setDetailOrder(null)}
                className="rounded-lg border border-[#E2E8F0] px-3 py-1.5"
              >
                <Text className="text-xs font-semibold text-[#172554]">
                  Close
                </Text>
              </TouchableOpacity>
            </View>

            {/* Segmented Toggle: Order | Customer */}
            <View className="border-b border-[#E2E8F0] bg-white px-4 py-2.5">
              <View className="flex-row rounded-lg bg-[#F5F7FB] p-1">
                {(['Order', 'Customer'] as const).map((seg) => {
                  const active = detailSegment === seg;
                  return (
                    <TouchableOpacity
                      key={seg}
                      onPress={() => setDetailSegment(seg)}
                      className={`flex-1 items-center rounded-md py-2 ${
                        active ? 'bg-white shadow-sm' : ''
                      }`}
                    >
                      <Text
                        className={`text-xs font-bold ${
                          active ? 'text-[#2454D6]' : 'text-[#64748B]'
                        }`}
                      >
                        {seg} Details
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <ScrollView className="flex-1 px-4 pt-3">
              {detailSegment === 'Order' ? (
                <>
                  {/* Quick Status Actions */}
                  {liveDetailOrder.orderStatus !== 'Cancelled' &&
                    liveDetailOrder.orderStatus !== 'Completed' && (
                      <View className="mb-3 flex-row gap-2">
                        <TouchableOpacity
                          onPress={() => handleToggleHold(liveDetailOrder)}
                          className="flex-1 flex-row items-center justify-center gap-1.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] py-2.5"
                        >
                          <PauseCircle size={15} color="#D97706" />
                          <Text className="text-xs font-bold text-[#D97706]">
                            {liveDetailOrder.orderStatus === 'On Hold'
                              ? 'Resume Order'
                              : 'Put On Hold'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleCancelOrder(liveDetailOrder)}
                          className="flex-1 flex-row items-center justify-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] py-2.5"
                        >
                          <XCircle size={15} color="#DC2626" />
                          <Text className="text-xs font-bold text-[#DC2626]">
                            Cancel Order
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}

                  {/* Vertical Production Timeline */}
                  <View className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
                    <Text className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                      Production Timeline
                    </Text>
                    <View className="mt-3">
                      {PRODUCTION_STAGE_SEQUENCE.map((stage, idx) => {
                        const currentIdx = PRODUCTION_STAGE_SEQUENCE.indexOf(
                          liveDetailOrder.productionStage
                        );
                        const done = idx < currentIdx;
                        const current = idx === currentIdx;
                        return (
                          <View key={stage} className="mb-2.5 flex-row items-center">
                            <View
                              className={`h-5 w-5 items-center justify-center rounded-full ${
                                done
                                  ? 'bg-[#059669]'
                                  : current
                                  ? 'bg-[#2454D6]'
                                  : 'bg-[#E2E8F0]'
                              }`}
                            >
                              {done && <CheckCircle2 size={12} color="#FFFFFF" />}
                            </View>
                            <Text
                              className={`ml-2.5 text-xs ${
                                current
                                  ? 'font-bold text-[#2454D6]'
                                  : done
                                  ? 'font-semibold text-[#172554]'
                                  : 'text-[#94A3B8]'
                              }`}
                            >
                              {stage}
                              {current ? ' (Current)' : ''}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>

                  {/* Order Summary (Items) */}
                  <View className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
                    <Text className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                      Mattress Items ({liveDetailOrder.items.length})
                    </Text>
                    <View className="mt-2 divide-y divide-[#F1F5F9]">
                      {liveDetailOrder.items.map((item) => (
                        <View key={item.id} className="py-2.5">
                          <View className="flex-row justify-between">
                            <Text className="text-sm font-bold text-[#172554]">
                              {item.productName}
                            </Text>
                            <Text className="text-xs font-bold text-[#172554]">
                              Qty: {item.quantity}
                            </Text>
                          </View>
                          <Text className="mt-0.5 text-xs text-[#475569]">
                            {item.length}×{item.breadth}×{item.height}{' '}
                            {item.sizeUnit} • {item.quality} • {item.colour}
                            {item.privateLabel ? ' • Private Label' : ''}
                          </Text>
                          {item.specialInstructions && (
                            <Text className="mt-1 text-[11px] italic text-[#D97706]">
                              Note: {item.specialInstructions}
                            </Text>
                          )}
                        </View>
                      ))}
                    </View>
                  </View>

                  {/* Financial Summary */}
                  <View className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                        Financial Summary
                      </Text>
                      {liveDetailOrder.balanceDue > 0 && (
                        <TouchableOpacity
                          onPress={() => {
                            setPayAmount(String(liveDetailOrder.balanceDue));
                            setShowPayModal(true);
                          }}
                          className="flex-row items-center gap-1 rounded-lg bg-[#2454D6] px-2.5 py-1.5"
                        >
                          <CreditCard size={13} color="#FFFFFF" />
                          <Text className="text-xs font-bold text-white">
                            + Record Payment
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <View className="mt-3 gap-1.5">
                      <View className="flex-row justify-between">
                        <Text className="text-xs text-[#64748B]">Order Total</Text>
                        <Text className="text-xs font-bold text-[#172554]">
                          {currency}
                          {liveDetailOrder.grandTotal.toLocaleString('en-IN')}
                        </Text>
                      </View>
                      <View className="flex-row justify-between">
                        <Text className="text-xs text-[#64748B]">Total Paid</Text>
                        <Text className="text-xs font-bold text-[#059669]">
                          {currency}
                          {liveDetailOrder.amountPaid.toLocaleString('en-IN')}
                        </Text>
                      </View>
                      <View className="mt-1 flex-row justify-between rounded-lg bg-[#FEF2F2] px-3 py-2">
                        <Text className="text-xs font-bold text-[#DC2626]">
                          Balance Due
                        </Text>
                        <Text className="text-xs font-bold text-[#DC2626]">
                          {currency}
                          {liveDetailOrder.balanceDue.toLocaleString('en-IN')}
                        </Text>
                      </View>
                    </View>

                    {orderPayments.length > 0 && (
                      <View className="mt-3 border-t border-[#F1F5F9] pt-2.5">
                        <Text className="text-[11px] font-bold text-[#64748B]">
                          Payment History
                        </Text>
                        {orderPayments.map((p) => (
                          <View
                            key={p.id}
                            className="mt-1.5 flex-row justify-between"
                          >
                            <Text className="text-xs text-[#172554]">
                              {p.paymentDate} • {p.method}
                            </Text>
                            <Text className="text-xs font-bold text-[#059669]">
                              {currency}
                              {p.amount.toLocaleString('en-IN')}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>

                  {/* Documents: PDF / Print / Share */}
                  <View className="mb-8 rounded-xl border border-[#E2E8F0] bg-white p-4">
                    <Text className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                      Receipts & Packing Slips
                    </Text>
                    <View className="mt-2.5 gap-2">
                      {(
                        [
                          ['payment_receipt', 'Payment Receipt'],
                          ['order_confirmation', 'Order Confirmation'],
                          ['packing_slip', 'A5 Factory Packing Slip'],
                        ] as [DocumentType, string][]
                      ).map(([docType, label]) => (
                        <View
                          key={docType}
                          className="flex-row items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2"
                        >
                          <View className="flex-row items-center gap-2">
                            <FileText size={15} color="#2454D6" />
                            <Text className="text-xs font-semibold text-[#172554]">
                              {label}
                            </Text>
                          </View>
                          <View className="flex-row gap-2">
                            <TouchableOpacity
                              onPress={() =>
                                handleDocAction(liveDetailOrder, docType, false)
                              }
                              className="flex-row items-center gap-1 rounded bg-white px-2.5 py-1"
                            >
                              <Printer size={12} color="#172554" />
                              <Text className="text-[11px] font-semibold text-[#172554]">
                                Print
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() =>
                                handleDocAction(liveDetailOrder, docType, true)
                              }
                              className="flex-row items-center gap-1 rounded bg-[#2454D6] px-2.5 py-1"
                            >
                              <Share2 size={12} color="#FFFFFF" />
                              <Text className="text-[11px] font-semibold text-white">
                                Share
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))}
                    </View>
                  </View>
                </>
              ) : (
                /* Customer & Delivery Segment */
                <View className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                  <View className="flex-row items-center gap-2">
                    <User size={16} color="#2454D6" />
                    <Text className="text-sm font-bold text-[#172554]">
                      Customer & Delivery Information
                    </Text>
                  </View>
                  <View className="mt-3 gap-2.5">
                    <View>
                      <Text className="text-[10px] font-bold uppercase text-[#64748B]">
                        Party Name
                      </Text>
                      <Text className="text-sm font-semibold text-[#172554]">
                        {liveDetailOrder.customerBusinessName ||
                          liveDetailOrder.customerName}
                      </Text>
                    </View>
                    <View>
                      <Text className="text-[10px] font-bold uppercase text-[#64748B]">
                        Contact Phone
                      </Text>
                      <Text className="text-sm text-[#172554]">
                        {liveDetailOrder.customerPhone}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-2 pt-1">
                      <Truck size={15} color="#2454D6" />
                      <Text className="text-xs font-bold text-[#172554]">
                        {liveDetailOrder.deliveryMethod}
                      </Text>
                    </View>
                    <View>
                      <Text className="text-[10px] font-bold uppercase text-[#64748B]">
                        Delivery Address
                      </Text>
                      <Text className="text-xs text-[#475569]">
                        {liveDetailOrder.deliveryAddress}
                      </Text>
                    </View>
                    <View>
                      <Text className="text-[10px] font-bold uppercase text-[#64748B]">
                        Assigned Department & Worker
                      </Text>
                      <Text className="text-xs font-semibold text-[#172554]">
                        {liveDetailOrder.assignedDepartmentName || 'Unassigned'} •{' '}
                        {liveDetailOrder.assignedWorkerNames?.[0] ||
                          'No Worker'}
                      </Text>
                    </View>
                    {liveDetailOrder.notes && (
                      <View>
                        <Text className="text-[10px] font-bold uppercase text-[#64748B]">
                          Notes
                        </Text>
                        <Text className="text-xs text-[#475569]">
                          {liveDetailOrder.notes}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        visible={showPayModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPayModal(false)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View className="rounded-t-2xl bg-white p-5">
            <View className="flex-row items-center justify-between border-b border-[#E2E8F0] pb-3">
              <Text className="text-base font-bold text-[#172554]">
                Record Payment
              </Text>
              <TouchableOpacity onPress={() => setShowPayModal(false)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text className="mt-3 text-xs font-semibold text-[#64748B]">
              Amount ({currency})
            </Text>
            <TextInput
              value={payAmount}
              onChangeText={setPayAmount}
              keyboardType="numeric"
              className="mt-1 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2.5 text-sm font-bold text-[#172554]"
            />
            <Text className="mt-3 text-xs font-semibold text-[#64748B]">
              Method
            </Text>
            <View className="mt-1.5 flex-row flex-wrap gap-2">
              {PAYMENT_METHODS.map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => setPayMethod(m)}
                  className={`rounded-lg border px-3 py-1.5 ${
                    payMethod === m
                      ? 'border-[#2454D6] bg-[#EFF4FF]'
                      : 'border-[#E2E8F0] bg-white'
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      payMethod === m ? 'text-[#2454D6]' : 'text-[#475569]'
                    }`}
                  >
                    {m}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              value={payRef}
              onChangeText={setPayRef}
              placeholder="Reference / UTR (optional)"
              className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2.5 text-xs text-[#172554]"
            />
            <TextInput
              value={payNotes}
              onChangeText={setPayNotes}
              placeholder="Notes (optional)"
              className="mt-2 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2.5 text-xs text-[#172554]"
            />
            <TouchableOpacity
              disabled={payBusy}
              onPress={handleRecordPayment}
              className="mt-4 items-center rounded-xl bg-[#2454D6] py-3.5"
            >
              <Text className="text-sm font-bold text-white">
                {payBusy ? 'Recording...' : 'Save Payment'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 4-Step New Order Wizard Modal */}
      <Modal
        visible={showCreate}
        animationType="slide"
        onRequestClose={() => setShowCreate(false)}
      >
        <View className="flex-1 bg-[#F5F7FB]">
          <View className="flex-row items-center justify-between border-b border-[#E2E8F0] bg-white px-4 pb-3 pt-10">
            <View>
              <Text className="text-base font-bold text-[#172554]">
                New Order - Step {wizardStep} of 4
              </Text>
              <Text className="text-xs text-[#64748B]">
                {wizardStep === 1
                  ? 'Select Customer'
                  : wizardStep === 2
                  ? 'Add Mattress Items'
                  : wizardStep === 3
                  ? 'Delivery & Production Assignment'
                  : 'Payment & Confirm'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setShowCreate(false)}>
              <X size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Stepper Indicator */}
          <View className="flex-row gap-1 bg-white px-4 pb-3">
            {[1, 2, 3, 4].map((s) => (
              <View
                key={s}
                className={`h-1.5 flex-1 rounded-full ${
                  s <= wizardStep ? 'bg-[#2454D6]' : 'bg-[#E2E8F0]'
                }`}
              />
            ))}
          </View>

          <ScrollView className="flex-1 px-4 pt-3">
            {wizardStep === 1 && (
              <View className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                <Text className="text-xs font-bold uppercase text-[#64748B]">
                  Choose Customer ({customers.length})
                </Text>
                <View className="mt-2.5 gap-2">
                  {customers.map((c) => {
                    const selected = c.id === customerId;
                    return (
                      <TouchableOpacity
                        key={c.id}
                        onPress={() => {
                          setCustomerId(c.id);
                          setDeliveryAddress(c.address);
                        }}
                        className={`rounded-lg border p-3 ${
                          selected
                            ? 'border-[#2454D6] bg-[#EFF4FF]'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <Text className="text-sm font-bold text-[#172554]">
                          {c.businessName || c.name}
                        </Text>
                        <Text className="text-xs text-[#64748B]">
                          {c.category} • {c.phone}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {wizardStep === 2 && (
              <>
                <View className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                  <Text className="text-xs font-bold uppercase text-[#64748B]">
                    Select Product
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-2"
                  >
                    {products.map((p) => (
                      <TouchableOpacity
                        key={p.id}
                        onPress={() => setItemProductId(p.id)}
                        className={`mr-2 rounded-lg border px-3 py-2 ${
                          itemProductId === p.id
                            ? 'border-[#2454D6] bg-[#EFF4FF]'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <Text className="text-xs font-bold text-[#172554]">
                          {p.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <Text className="mt-3 text-xs font-bold uppercase text-[#64748B]">
                    Size
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-1.5"
                  >
                    {STANDARD_MATTRESS_SIZES.map((sz, i) => (
                      <TouchableOpacity
                        key={sz.label}
                        onPress={() => setItemSizeIdx(i)}
                        className={`mr-2 rounded-lg border px-3 py-1.5 ${
                          itemSizeIdx === i
                            ? 'border-[#2454D6] bg-[#EFF4FF]'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <Text className="text-xs font-semibold text-[#172554]">
                          {sz.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <Text className="mt-3 text-xs font-bold uppercase text-[#64748B]">
                    Quality & Colour
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-1.5"
                  >
                    {DEFAULT_QUALITIES.map((q) => (
                      <TouchableOpacity
                        key={q}
                        onPress={() => setItemQuality(q)}
                        className={`mr-2 rounded-lg border px-2.5 py-1.5 ${
                          itemQuality === q
                            ? 'border-[#2454D6] bg-[#EFF4FF]'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <Text className="text-xs text-[#172554]">{q}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-2"
                  >
                    {DEFAULT_COLOURS.map((c) => (
                      <TouchableOpacity
                        key={c}
                        onPress={() => setItemColour(c)}
                        className={`mr-2 rounded-lg border px-2.5 py-1.5 ${
                          itemColour === c
                            ? 'border-[#2454D6] bg-[#EFF4FF]'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <Text className="text-xs text-[#172554]">{c}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <View className="mt-3 flex-row items-center gap-2">
                    <TextInput
                      value={itemQty}
                      onChangeText={setItemQty}
                      keyboardType="numeric"
                      placeholder="Qty"
                      className="w-20 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2 text-sm font-bold text-[#172554]"
                    />
                    <TouchableOpacity
                      onPress={() => setItemPrivateLabel(!itemPrivateLabel)}
                      className={`rounded-lg border px-3 py-2 ${
                        itemPrivateLabel
                          ? 'border-[#2454D6] bg-[#EFF4FF]'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <Text className="text-xs font-semibold text-[#172554]">
                        {itemPrivateLabel ? '✓ Private Label' : 'Private Label'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TextInput
                    value={itemSpecial}
                    onChangeText={setItemSpecial}
                    placeholder="Special instructions (optional)"
                    className="mt-2.5 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2 text-xs text-[#172554]"
                  />

                  <TouchableOpacity
                    onPress={addDraftItem}
                    className="mt-3 items-center rounded-lg bg-[#172554] py-2.5"
                  >
                    <Text className="text-xs font-bold text-white">
                      + Add Mattress Item
                    </Text>
                  </TouchableOpacity>
                </View>

                {items.length > 0 && (
                  <View className="mt-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
                    <Text className="text-xs font-bold uppercase text-[#64748B]">
                      Added Items ({items.length})
                    </Text>
                    {items.map((it) => (
                      <View
                        key={it.id}
                        className="mt-2 flex-row items-center justify-between border-t border-[#F1F5F9] pt-2"
                      >
                        <View className="flex-1 pr-2">
                          <Text className="text-xs font-bold text-[#172554]">
                            {it.productName} × {it.quantity}
                          </Text>
                          <Text className="text-[11px] text-[#64748B]">
                            {it.length}×{it.breadth}×{it.height} {it.sizeUnit} •{' '}
                            {it.quality}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() =>
                            setItems((prev) => prev.filter((x) => x.id !== it.id))
                          }
                        >
                          <Trash2 size={16} color="#DC2626" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}

            {wizardStep === 3 && (
              <View className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                <Text className="text-xs font-bold uppercase text-[#64748B]">
                  Priority
                </Text>
                <View className="mt-1.5 flex-row gap-2">
                  {ORDER_PRIORITIES.map((p) => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setPriority(p)}
                      className={`flex-1 items-center rounded-lg border py-2 ${
                        priority === p
                          ? 'border-[#2454D6] bg-[#EFF4FF]'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <Text className="text-xs font-bold text-[#172554]">
                        {p}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text className="mt-3 text-xs font-bold uppercase text-[#64748B]">
                  Delivery Method & Address
                </Text>
                <View className="mt-1.5 flex-row gap-2">
                  {(['Porter', 'Self Pickup'] as DeliveryMethod[]).map((dm) => (
                    <TouchableOpacity
                      key={dm}
                      onPress={() => setDeliveryMethod(dm)}
                      className={`flex-1 items-center rounded-lg border py-2 ${
                        deliveryMethod === dm
                          ? 'border-[#2454D6] bg-[#EFF4FF]'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <Text className="text-xs font-bold text-[#172554]">
                        {dm}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TextInput
                  value={deliveryAddress}
                  onChangeText={setDeliveryAddress}
                  placeholder="Delivery address"
                  className="mt-2.5 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2 text-xs text-[#172554]"
                />
                <TextInput
                  value={expectedDeliveryDate}
                  onChangeText={setExpectedDeliveryDate}
                  placeholder="Expected delivery YYYY-MM-DD"
                  className="mt-2 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2 text-xs text-[#172554]"
                />

                <Text className="mt-3 text-xs font-bold uppercase text-[#64748B]">
                  Assign Department & Worker
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  className="mt-1.5"
                >
                  {activeDepts.map((d) => (
                    <TouchableOpacity
                      key={d.id}
                      onPress={() => setDepartmentId(d.id)}
                      className={`mr-2 rounded-lg border px-3 py-1.5 ${
                        departmentId === d.id
                          ? 'border-[#2454D6] bg-[#EFF4FF]'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <Text className="text-xs font-semibold text-[#172554]">
                        {d.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  className="mt-2"
                >
                  {activeWorkers.map((w) => (
                    <TouchableOpacity
                      key={w.uid}
                      onPress={() => setWorkerId(w.uid)}
                      className={`mr-2 rounded-lg border px-3 py-1.5 ${
                        workerId === w.uid
                          ? 'border-[#2454D6] bg-[#EFF4FF]'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <Text className="text-xs font-semibold text-[#172554]">
                        {w.displayName}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            {wizardStep === 4 && (
              <View className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                <Text className="text-xs font-bold uppercase text-[#64748B]">
                  Order Summary
                </Text>
                <View className="mt-2.5 gap-1.5 rounded-lg bg-[#F5F7FB] p-3">
                  <View className="flex-row justify-between">
                    <Text className="text-xs text-[#64748B]">Total Qty</Text>
                    <Text className="text-xs font-bold text-[#172554]">
                      {draftTotals.totalQuantity} pcs
                    </Text>
                  </View>
                  <View className="flex-row justify-between">
                    <Text className="text-xs text-[#64748B]">Grand Total</Text>
                    <Text className="text-sm font-bold text-[#2454D6]">
                      {currency}
                      {draftTotals.grandTotal.toLocaleString('en-IN')}
                    </Text>
                  </View>
                </View>

                <Text className="mt-3 text-xs font-bold uppercase text-[#64748B]">
                  Advance Payment ({currency})
                </Text>
                <TextInput
                  value={advancePayment}
                  onChangeText={setAdvancePayment}
                  keyboardType="numeric"
                  className="mt-1 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2 text-sm font-bold text-[#172554]"
                />

                <Text className="mt-3 text-xs font-bold uppercase text-[#64748B]">
                  Payment Method
                </Text>
                <View className="mt-1.5 flex-row flex-wrap gap-2">
                  {PAYMENT_METHODS.map((m) => (
                    <TouchableOpacity
                      key={m}
                      onPress={() => setPaymentMethod(m)}
                      className={`rounded-lg border px-2.5 py-1.5 ${
                        paymentMethod === m
                          ? 'border-[#2454D6] bg-[#EFF4FF]'
                          : 'border-[#E2E8F0] bg-white'
                      }`}
                    >
                      <Text className="text-xs font-semibold text-[#172554]">
                        {m}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Additional order notes (optional)"
                  className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2 text-xs text-[#172554]"
                />
              </View>
            )}
            <View className="h-8" />
          </ScrollView>

          {/* Wizard Footer */}
          <View className="flex-row gap-3 border-t border-[#E2E8F0] bg-white p-4">
            {wizardStep > 1 && (
              <TouchableOpacity
                onPress={() =>
                  setWizardStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))
                }
                className="flex-1 items-center rounded-xl border border-[#E2E8F0] py-3.5"
              >
                <Text className="text-xs font-bold text-[#172554]">Back</Text>
              </TouchableOpacity>
            )}
            {wizardStep < 4 ? (
              <TouchableOpacity
                onPress={() =>
                  setWizardStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))
                }
                className="flex-1 items-center rounded-xl bg-[#2454D6] py-3.5"
              >
                <Text className="text-xs font-bold text-white">Continue</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                disabled={creating}
                onPress={handleSubmitOrder}
                className="flex-1 items-center rounded-xl bg-[#059669] py-3.5"
              >
                <Text className="text-xs font-bold text-white">
                  {creating ? 'Submitting...' : 'Submit Order'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}
