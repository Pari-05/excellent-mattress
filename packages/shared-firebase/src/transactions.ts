import { createUserWithEmailAndPassword } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import type { FirebaseOptions } from 'firebase/app';
import { DEFAULT_WORKER_PERMISSIONS } from '@mms/shared-constants';
import {
  calculateOrderItemTotals,
  calculateOrderTotals,
  canTransitionProductionStage,
  createOrderSchema,
  derivePaymentStatus,
  paymentSchema,
  roundCurrency,
  workerCreateSchema,
} from '@mms/shared-validation';
import type {
  BusinessSettings,
  Customer,
  DocumentReceipt,
  DocumentType,
  InventoryItem,
  InventoryTransactionType,
  Order,
  OrderItem,
  PaymentMethod,
  PaymentRecord,
  ProductionStage,
  UserProfile,
  UserRole,
  WorkerPermission,
} from '@mms/shared-types';
import { withSecondaryAuth } from './firebase.config';

function formatCounter(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(5, '0')}`;
}

/**
 * Recursively strips `undefined` values so Firestore setDoc/updateDoc never throw
 * "Unsupported field value: undefined".
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function provisionWorkerAccount(params: {
  db: Firestore;
  firebaseConfig: FirebaseOptions;
  actor: UserProfile;
  input: {
    email: string;
    displayName: string;
    phone?: string;
    role: UserRole;
    departmentId?: string;
    employeeCode?: string;
    password?: string;
    permissions?: WorkerPermission[];
  };
}): Promise<{ uid: string; profile: UserProfile }> {
  const { db, firebaseConfig, actor, input } = params;
  if (actor.role !== 'admin') {
    throw new Error('Only administrators can create worker or staff accounts.');
  }

  const parsed = workerCreateSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid worker payload.');
  }

  let departmentName: string | undefined;
  if (parsed.data.departmentId) {
    const deptSnap = await getDoc(doc(db, 'departments', parsed.data.departmentId));
    if (deptSnap.exists()) {
      departmentName = (deptSnap.data() as { name: string }).name;
    }
  }

  const password = parsed.data.password || `Mms@${Math.random().toString(36).slice(2, 10)}`;
  const uid = await withSecondaryAuth(firebaseConfig, async (secondaryAuth) => {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      parsed.data.email,
      password
    );
    return cred.user.uid;
  });

  const now = new Date().toISOString();
  const profile: UserProfile = stripUndefined({
    uid,
    email: parsed.data.email,
    displayName: parsed.data.displayName,
    phone: parsed.data.phone,
    role: parsed.data.role,
    departmentId: parsed.data.departmentId,
    departmentName,
    permissions: input.permissions ?? DEFAULT_WORKER_PERMISSIONS,
    active: true,
    isDemo: false,
    mustChangePassword: true,
    employeeCode: parsed.data.employeeCode,
    joinedAt: now,
    createdAt: now,
    updatedAt: now,
    createdBy: actor.uid,
  });

  await setDoc(doc(db, 'users', uid), profile);
  await setDoc(doc(collection(db, 'activityLogs')), {
    entityType: 'worker',
    entityId: uid,
    action: 'CREATE_WORKER',
    description: `Created ${profile.role} account for ${profile.displayName}`,
    performedBy: actor.uid,
    performedByName: actor.displayName || 'Admin',
    performedByRole: actor.role,
    timestamp: now,
  });

  return { uid, profile };
}

export async function updateWorkerProfileTransaction(params: {
  db: Firestore;
  actor: UserProfile;
  uid: string;
  updates: Partial<Pick<UserProfile, 'role' | 'departmentId' | 'permissions' | 'active' | 'displayName' | 'phone'>>;
}): Promise<void> {
  const { db, actor, uid, updates } = params;
  if (actor.role !== 'admin') {
    throw new Error('Only administrators can update worker roles or status.');
  }

  let departmentName: string | undefined;
  if (updates.departmentId) {
    const deptSnap = await getDoc(doc(db, 'departments', updates.departmentId));
    if (deptSnap.exists()) {
      departmentName = (deptSnap.data() as { name: string }).name;
    }
  }

  const now = new Date().toISOString();
  const payload = stripUndefined({
    ...updates,
    updatedAt: now,
    ...(updates.departmentId !== undefined ? { departmentName: departmentName ?? null } : {}),
  });

  await updateDoc(doc(db, 'users', uid), payload);
  await setDoc(doc(collection(db, 'activityLogs')), {
    entityType: 'worker',
    entityId: uid,
    action: 'UPDATE_WORKER',
    description: `Updated worker profile/permissions for ${uid}`,
    performedBy: actor.uid,
    performedByName: actor.displayName || 'Admin',
    performedByRole: actor.role,
    timestamp: now,
  });
}

export async function createOrderTransaction(params: {
  db: Firestore;
  actor: UserProfile;
  input: unknown;
}): Promise<Order> {
  const { db, actor, input } = params;
  if (actor.role !== 'admin') {
    throw new Error('Only administrators can create orders.');
  }

  const parsed = createOrderSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid order payload.');
  }
  const data = parsed.data;

  const settingsSnap = await getDoc(doc(db, 'businessSettings', 'default'));
  const settings = settingsSnap.exists()
    ? (settingsSnap.data() as BusinessSettings)
    : ({
        gstEnabled: true,
        orderPrefix: 'ORD',
        paymentReceiptPrefix: 'RCPT',
      } as BusinessSettings);

  return runTransaction(db, async (tx) => {
    // 1. ALL READS FIRST (Firestore requirement)
    const customerRef = doc(db, 'customers', data.customerId);
    const counterRef = doc(db, 'counters', 'orders');
    const payCounterRef = doc(db, 'counters', 'payments');
    const rcptCounterRef = doc(db, 'counters', 'paymentReceipts');

    const customerSnap = await tx.get(customerRef);
    if (!customerSnap.exists()) {
      throw new Error('Selected customer does not exist.');
    }
    const customer = customerSnap.data() as Customer;

    const counterSnap = await tx.get(counterRef);
    const deptSnap = data.assignedDepartmentId
      ? await tx.get(doc(db, 'departments', data.assignedDepartmentId))
      : null;

    const workerSnaps = await Promise.all(
      data.assignedWorkerIds.map((wId) => tx.get(doc(db, 'users', wId)))
    );

    const payCounterSnap = await tx.get(payCounterRef);
    const rcptCounterSnap = await tx.get(rcptCounterRef);

    // 2. COMPUTATIONS
    const nextSeq = ((counterSnap.data()?.seq as number | undefined) ?? 0) + 1;
    const orderNumber = formatCounter(settings.orderPrefix || 'ORD', nextSeq);
    const orderRef = doc(collection(db, 'orders'));
    const now = new Date().toISOString();

    const normalizedItems: OrderItem[] = data.items.map((raw) => {
      const { taxAmount, lineTotal } = calculateOrderItemTotals(raw, settings.gstEnabled);
      return stripUndefined({
        ...raw,
        orderId: orderRef.id,
        taxAmount,
        lineTotal,
      });
    });

    const totals = calculateOrderTotals(normalizedItems, settings.gstEnabled);
    const advance = Math.min(roundCurrency(data.advancePayment || 0), totals.grandTotal);
    const balanceDue = roundCurrency(totals.grandTotal - advance);
    const paymentStatus = derivePaymentStatus(totals.grandTotal, advance, 0);

    const assignedDepartmentName =
      deptSnap && deptSnap.exists() ? (deptSnap.data() as { name: string }).name : undefined;

    const assignedWorkerNames: string[] = [];
    for (const wSnap of workerSnaps) {
      if (wSnap.exists()) {
        assignedWorkerNames.push((wSnap.data() as UserProfile).displayName);
      }
    }

    const orderDoc: Order = stripUndefined({
      id: orderRef.id,
      orderNumber,
      customerId: data.customerId,
      customerName: customer.name,
      customerBusinessName: customer.businessName,
      customerPhone: customer.phone,
      customerCategory: customer.category,
      customerGstin: customer.gstin,
      items: normalizedItems,
      itemCount: totals.itemCount,
      totalQuantity: totals.totalQuantity,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      amountPaid: advance,
      refundedTotal: 0,
      balanceDue,
      orderDate: data.orderDate,
      expectedDeliveryDate: data.expectedDeliveryDate,
      priority: data.priority,
      onHold: data.onHold,
      holdReason: data.holdReason,
      orderStatus: data.onHold ? 'On Hold' : 'Open',
      productionStage: 'Pending Acceptance',
      paymentStatus,
      paymentMethod: data.paymentMethod,
      deliveryMethod: data.deliveryMethod,
      deliveryAddress: data.deliveryAddress,
      notes: data.notes,
      assignedDepartmentId: data.assignedDepartmentId,
      assignedDepartmentName,
      assignedWorkerIds: data.assignedWorkerIds,
      assignedWorkerNames,
      createdBy: actor.uid,
      createdByName: actor.displayName || 'Admin',
      createdAt: now,
      updatedAt: now,
    });

    // 3. ALL WRITES AFTER READS
    tx.set(counterRef, { seq: nextSeq }, { merge: true });
    tx.set(orderRef, orderDoc);

    for (const item of normalizedItems) {
      tx.set(doc(db, 'orderItems', item.id), item);
    }

    tx.update(customerRef, {
      totalOrders: (customer.totalOrders ?? 0) + 1,
      totalPurchaseValue: roundCurrency((customer.totalPurchaseValue ?? 0) + totals.grandTotal),
      totalPaid: roundCurrency((customer.totalPaid ?? 0) + advance),
      outstandingBalance: roundCurrency((customer.outstandingBalance ?? 0) + balanceDue),
      lastOrderDate: data.orderDate,
      updatedAt: now,
    });

    if (advance > 0 && data.paymentMethod) {
      const paySeq = ((payCounterSnap.data()?.seq as number | undefined) ?? 0) + 1;
      const rcptSeq = ((rcptCounterSnap.data()?.seq as number | undefined) ?? 0) + 1;
      tx.set(payCounterRef, { seq: paySeq }, { merge: true });
      tx.set(rcptCounterRef, { seq: rcptSeq }, { merge: true });

      const paymentRef = doc(collection(db, 'payments'));
      const receiptRef = doc(collection(db, 'receipts'));
      const receiptNumber = formatCounter(settings.paymentReceiptPrefix || 'RCPT', rcptSeq);

      tx.set(paymentRef, {
        id: paymentRef.id,
        paymentNumber: formatCounter('PAY', paySeq),
        orderId: orderRef.id,
        orderNumber,
        customerId: data.customerId,
        customerName: customer.name,
        amount: advance,
        type: 'payment',
        method: data.paymentMethod,
        idempotencyKey: `order-adv-${orderRef.id}`,
        receiptId: receiptRef.id,
        receiptNumber,
        recordedBy: actor.uid,
        recordedByName: actor.displayName || 'Admin',
        paymentDate: data.orderDate,
        createdAt: now,
      });

      tx.set(receiptRef, {
        id: receiptRef.id,
        documentNumber: receiptNumber,
        documentType: 'payment_receipt',
        orderId: orderRef.id,
        orderNumber,
        paymentId: paymentRef.id,
        customerId: data.customerId,
        customerName: customer.name,
        amount: advance,
        generatedBy: actor.uid,
        generatedByName: actor.displayName || 'Admin',
        generatedAt: now,
      });
    }

    for (const workerId of data.assignedWorkerIds) {
      const notifRef = doc(collection(db, 'notifications'));
      tx.set(notifRef, {
        id: notifRef.id,
        recipientUid: workerId,
        title: `New ${data.priority} Order Assigned`,
        body: `Order ${orderNumber} (${totals.totalQuantity} units) assigned to you.`,
        type: data.priority === 'Urgent' ? 'urgent_order' : 'order_assigned',
        entityId: orderRef.id,
        read: false,
        createdAt: now,
      });
    }

    const logRef = doc(collection(db, 'activityLogs'));
    tx.set(logRef, {
      id: logRef.id,
      entityType: 'order',
      entityId: orderRef.id,
      action: 'CREATE_ORDER',
      description: `Created order ${orderNumber} for ${customer.name} (Total: ${totals.grandTotal})`,
      performedBy: actor.uid,
      performedByName: actor.displayName || 'Admin',
      performedByRole: actor.role,
      timestamp: now,
    });

    return orderDoc;
  });
}

export async function recordPaymentTransaction(params: {
  db: Firestore;
  actor: UserProfile;
  input: {
    orderId: string;
    amount: number;
    type?: 'payment' | 'refund';
    method: PaymentMethod;
    referenceNumber?: string;
    paymentDate: string;
    notes?: string;
    idempotencyKey: string;
  };
}): Promise<{ payment: PaymentRecord; duplicatePrevented: boolean }> {
  const { db, actor, input } = params;
  if (actor.role !== 'admin') {
    throw new Error('Only administrators can record payments or refunds.');
  }

  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid payment payload.');
  }
  if (!input.idempotencyKey) {
    throw new Error('idempotencyKey is required to prevent duplicate receipts.');
  }

  const existingSnap = await getDocs(
    query(collection(db, 'payments'), where('idempotencyKey', '==', input.idempotencyKey), limit(1))
  );
  if (!existingSnap.empty) {
    return { payment: existingSnap.docs[0].data() as PaymentRecord, duplicatePrevented: true };
  }

  const settingsSnap = await getDoc(doc(db, 'businessSettings', 'default'));
  const receiptPrefix = settingsSnap.exists()
    ? (settingsSnap.data() as BusinessSettings).paymentReceiptPrefix || 'RCPT'
    : 'RCPT';

  const payment = await runTransaction(db, async (tx) => {
    // 1. ALL READS FIRST
    const orderRef = doc(db, 'orders', parsed.data.orderId);
    const payCounterRef = doc(db, 'counters', 'payments');
    const rcptCounterRef = doc(db, 'counters', 'paymentReceipts');

    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) {
      throw new Error('Order not found.');
    }
    const order = orderSnap.data() as Order;

    const customerRef = doc(db, 'customers', order.customerId);
    const customerSnap = await tx.get(customerRef);
    const customer = customerSnap.data() as Customer | undefined;

    const payCounterSnap = await tx.get(payCounterRef);
    const rcptCounterSnap = await tx.get(rcptCounterRef);

    // 2. COMPUTATIONS
    const paySeq = ((payCounterSnap.data()?.seq as number | undefined) ?? 0) + 1;
    const rcptSeq = ((rcptCounterSnap.data()?.seq as number | undefined) ?? 0) + 1;
    const now = new Date().toISOString();
    const paymentRef = doc(collection(db, 'payments'));
    const receiptRef = doc(collection(db, 'receipts'));
    const receiptNumber = formatCounter(receiptPrefix, rcptSeq);

    const newAmountPaid =
      parsed.data.type === 'payment'
        ? roundCurrency(order.amountPaid + parsed.data.amount)
        : order.amountPaid;
    const newRefunded =
      parsed.data.type === 'refund'
        ? roundCurrency(order.refundedTotal + parsed.data.amount)
        : order.refundedTotal;
    const newBalance = roundCurrency(Math.max(0, order.grandTotal - (newAmountPaid - newRefunded)));
    const newStatus = derivePaymentStatus(order.grandTotal, newAmountPaid, newRefunded);

    const paymentDoc: PaymentRecord = stripUndefined({
      id: paymentRef.id,
      paymentNumber: formatCounter('PAY', paySeq),
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      amount: roundCurrency(parsed.data.amount),
      type: parsed.data.type,
      method: parsed.data.method,
      referenceNumber: parsed.data.referenceNumber,
      idempotencyKey: input.idempotencyKey,
      receiptId: receiptRef.id,
      receiptNumber,
      notes: parsed.data.notes,
      recordedBy: actor.uid,
      recordedByName: actor.displayName || 'Admin',
      paymentDate: parsed.data.paymentDate,
      createdAt: now,
    });

    // 3. ALL WRITES AFTER READS
    tx.set(payCounterRef, { seq: paySeq }, { merge: true });
    tx.set(rcptCounterRef, { seq: rcptSeq }, { merge: true });
    tx.set(paymentRef, paymentDoc);
    tx.set(receiptRef, {
      id: receiptRef.id,
      documentNumber: receiptNumber,
      documentType: 'payment_receipt',
      orderId: order.id,
      orderNumber: order.orderNumber,
      paymentId: paymentRef.id,
      customerId: order.customerId,
      customerName: order.customerName,
      amount: roundCurrency(parsed.data.amount),
      generatedBy: actor.uid,
      generatedByName: actor.displayName || 'Admin',
      generatedAt: now,
    });

    tx.update(orderRef, {
      amountPaid: newAmountPaid,
      refundedTotal: newRefunded,
      balanceDue: newBalance,
      paymentStatus: newStatus,
      updatedAt: now,
    });

    if (customerSnap.exists() && customer) {
      const delta = parsed.data.type === 'payment' ? parsed.data.amount : -parsed.data.amount;
      tx.update(customerRef, {
        totalPaid: roundCurrency((customer.totalPaid ?? 0) + delta),
        outstandingBalance: roundCurrency(Math.max(0, (customer.outstandingBalance ?? 0) - delta)),
        updatedAt: now,
      });
    }

    const logRef = doc(collection(db, 'activityLogs'));
    tx.set(logRef, {
      id: logRef.id,
      entityType: 'payment',
      entityId: paymentRef.id,
      action: parsed.data.type === 'payment' ? 'RECORD_PAYMENT' : 'RECORD_REFUND',
      description: `${parsed.data.type === 'payment' ? 'Recorded payment' : 'Recorded refund'} of ${parsed.data.amount} for ${order.orderNumber} (${receiptNumber})`,
      performedBy: actor.uid,
      performedByName: actor.displayName || 'Admin',
      performedByRole: actor.role,
      timestamp: now,
    });

    return paymentDoc;
  });

  return { payment, duplicatePrevented: false };
}

export async function generateDocumentTransaction(params: {
  db: Firestore;
  actor: UserProfile;
  orderId: string;
  documentType: DocumentType;
}): Promise<DocumentReceipt> {
  const { db, actor, orderId, documentType } = params;
  if (documentType !== 'packing_slip' && actor.role !== 'admin') {
    throw new Error('Only administrators can generate financial or order confirmation receipts.');
  }
  if (
    documentType === 'packing_slip' &&
    actor.role === 'worker' &&
    !actor.permissions.includes('print_packing_slips')
  ) {
    throw new Error('Worker lacks print_packing_slips permission.');
  }

  const orderSnap = await getDoc(doc(db, 'orders', orderId));
  if (!orderSnap.exists()) {
    throw new Error('Order not found.');
  }
  const order = orderSnap.data() as Order;

  let prefix = documentType === 'packing_slip' ? 'PSL' : documentType === 'order_confirmation' ? 'OCF' : 'RCPT';
  if (actor.role === 'admin') {
    const settingsSnap = await getDoc(doc(db, 'businessSettings', 'default'));
    if (settingsSnap.exists()) {
      const settings = settingsSnap.data() as BusinessSettings;
      prefix =
        documentType === 'packing_slip'
          ? settings.packingSlipPrefix || 'PSL'
          : documentType === 'order_confirmation'
            ? settings.orderConfirmationPrefix || 'OCF'
            : settings.paymentReceiptPrefix || 'RCPT';
    }
  }

  return runTransaction(db, async (tx) => {
    const counterRef = doc(db, 'counters', `doc_${documentType}`);
    const counterSnap = await tx.get(counterRef);
    const nextSeq = ((counterSnap.data()?.seq as number | undefined) ?? 0) + 1;
    tx.set(counterRef, { seq: nextSeq }, { merge: true });

    const docRef = doc(collection(db, 'receipts'));
    const now = new Date().toISOString();
    const record: DocumentReceipt = {
      id: docRef.id,
      documentNumber: formatCounter(prefix, nextSeq),
      documentType,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      generatedBy: actor.uid,
      generatedByName: actor.displayName || 'User',
      generatedAt: now,
    };
    tx.set(docRef, record);
    return record;
  });
}

export async function advanceProductionStageTransaction(params: {
  db: Firestore;
  actor: UserProfile;
  orderId: string;
  targetStage: ProductionStage;
  overrideRequested?: boolean;
  notes?: string;
}): Promise<{ orderId: string; productionStage: ProductionStage; orderStatus: Order['orderStatus'] }> {
  const { db, actor, orderId, targetStage, overrideRequested = false, notes } = params;

  return runTransaction(db, async (tx) => {
    const orderRef = doc(db, 'orders', orderId);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) {
      throw new Error('Order not found.');
    }
    const order = orderSnap.data() as Order;

    if (
      actor.role === 'worker' &&
      !order.assignedWorkerIds.includes(actor.uid) &&
      order.assignedDepartmentId !== actor.departmentId
    ) {
      throw new Error('You are not assigned to this order.');
    }

    const check = canTransitionProductionStage({
      currentStage: order.productionStage,
      targetStage,
      actor,
      overrideRequested,
    });
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Stage transition not allowed.');
    }

    const now = new Date().toISOString();
    let newOrderStatus: Order['orderStatus'] = order.orderStatus;
    if (targetStage === 'Dispatched') {
      newOrderStatus = 'Dispatched';
    } else if (targetStage === 'Ready for Dispatch' || targetStage === 'Quality Checked') {
      newOrderStatus = 'Completed';
    } else if (targetStage !== 'Pending Acceptance') {
      newOrderStatus = 'In Production';
    }

    const orderUpdates: Record<string, unknown> = {
      productionStage: targetStage,
      orderStatus: newOrderStatus,
      updatedAt: now,
    };
    if (newOrderStatus === 'Completed' && !order.completedAt) {
      orderUpdates.completedAt = now;
    }
    if (newOrderStatus === 'Dispatched') {
      orderUpdates.dispatchedAt = now;
    }

    tx.update(orderRef, orderUpdates);

    const historyRef = doc(collection(db, 'productionHistory'));
    tx.set(
      historyRef,
      stripUndefined({
        id: historyRef.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        fromStage: order.productionStage,
        toStage: targetStage,
        departmentId: actor.departmentId ?? order.assignedDepartmentId ?? null,
        departmentName: actor.departmentName ?? order.assignedDepartmentName ?? null,
        performedBy: actor.uid,
        performedByName: actor.displayName || 'Worker',
        performedByRole: actor.role,
        overrideUsed: check.overrideRequired,
        notes: notes ?? null,
        timestamp: now,
      })
    );

    const logRef = doc(collection(db, 'activityLogs'));
    tx.set(logRef, {
      id: logRef.id,
      entityType: 'order',
      entityId: order.id,
      action: 'STAGE_TRANSITION',
      description: `Order ${order.orderNumber} moved from "${order.productionStage}" to "${targetStage}"`,
      performedBy: actor.uid,
      performedByName: actor.displayName || 'Worker',
      performedByRole: actor.role,
      timestamp: now,
    });

    return { orderId: order.id, productionStage: targetStage, orderStatus: newOrderStatus };
  });
}

export async function recordInventoryMovementTransaction(params: {
  db: Firestore;
  actor: UserProfile;
  itemId: string;
  type: InventoryTransactionType;
  quantityDelta: number;
  unitCost?: number;
  idempotencyKey?: string;
  orderId?: string;
  orderNumber?: string;
  supplierId?: string;
  supplierName?: string;
  notes?: string;
}): Promise<{ newStock: number; duplicatePrevented?: boolean }> {
  const {
    db,
    actor,
    itemId,
    type,
    quantityDelta,
    unitCost,
    idempotencyKey,
    orderId,
    orderNumber,
    supplierId,
    supplierName,
    notes,
  } = params;

  if (actor.role !== 'admin' && !actor.permissions.includes('manage_inventory')) {
    throw new Error('Inventory permission is required.');
  }
  if (!itemId || !quantityDelta) {
    throw new Error('Valid itemId and non-zero quantityDelta are required.');
  }

  if (idempotencyKey) {
    const dupSnap = await getDocs(
      query(
        collection(db, 'inventoryTransactions'),
        where('idempotencyKey', '==', idempotencyKey),
        limit(1)
      )
    );
    if (!dupSnap.empty) {
      const existing = dupSnap.docs[0].data() as { newStock: number };
      return { newStock: existing.newStock, duplicatePrevented: true };
    }
  }

  return runTransaction(db, async (tx) => {
    const itemRef = doc(db, 'inventory', itemId);
    const itemSnap = await tx.get(itemRef);
    if (!itemSnap.exists()) {
      throw new Error('Inventory item not found.');
    }
    const item = itemSnap.data() as InventoryItem;
    const effectiveDelta = type === 'consumption' ? -Math.abs(quantityDelta) : quantityDelta;
    const newStock = roundCurrency(item.currentStock + effectiveDelta);
    if (newStock < 0) {
      throw new Error('Insufficient stock for this movement.');
    }

    const now = new Date().toISOString();
    tx.update(itemRef, {
      currentStock: newStock,
      unitCost: unitCost ?? item.unitCost,
      updatedAt: now,
    });

    const txRef = doc(collection(db, 'inventoryTransactions'));
    tx.set(
      txRef,
      stripUndefined({
        id: txRef.id,
        itemId: item.id,
        itemName: item.name,
        type,
        quantityDelta: effectiveDelta,
        previousStock: item.currentStock,
        newStock,
        unitCost: unitCost ?? item.unitCost,
        totalCost: roundCurrency(Math.abs(effectiveDelta) * (unitCost ?? item.unitCost)),
        idempotencyKey: idempotencyKey ?? null,
        orderId: orderId ?? null,
        orderNumber: orderNumber ?? null,
        supplierId: supplierId ?? null,
        supplierName: supplierName ?? null,
        notes: notes ?? null,
        performedBy: actor.uid,
        performedByName: actor.displayName || 'User',
        timestamp: now,
      })
    );

    return { newStock, duplicatePrevented: false };
  });
}

export async function submitCatalogueEnquiry(params: {
  db: Firestore;
  productId: string;
  productName: string;
  customerName: string;
  phone: string;
  email?: string;
  message: string;
  preferredSize?: string;
  quantity?: number;
}): Promise<string> {
  const { db, productId, productName, customerName, phone, email, message, preferredSize, quantity } =
    params;
  if (customerName.trim().length < 2 || phone.trim().length < 7) {
    throw new Error('Please enter a valid name and phone number.');
  }
  const ref = doc(collection(db, 'catalogueEnquiries'));
  await setDoc(ref, {
    id: ref.id,
    productId,
    productName,
    customerName: customerName.trim(),
    phone: phone.trim(),
    email: email?.trim() || null,
    message: message.trim(),
    preferredSize: preferredSize?.trim() || null,
    quantity: quantity ?? 1,
    status: 'New',
    createdAt: new Date().toISOString(),
  });
  return ref.id;
}
