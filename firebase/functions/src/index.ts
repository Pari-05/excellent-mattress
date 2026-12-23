import * as admin from 'firebase-admin';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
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
import { DEFAULT_WORKER_PERMISSIONS } from '@mms/shared-constants';
import type {
  BusinessSettings,
  Customer,
  DocumentType,
  InventoryItem,
  Order,
  OrderItem,
  ProductionStage,
  UserProfile,
  WorkerPermission,
} from '@mms/shared-types';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const db = admin.firestore();

async function requireActor(auth: { uid: string } | undefined): Promise<UserProfile> {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const snap = await db.collection('users').doc(auth.uid).get();
  if (!snap.exists) {
    throw new HttpsError('permission-denied', 'User profile not found.');
  }
  const profile = snap.data() as UserProfile;
  if (!profile.active) {
    throw new HttpsError('permission-denied', 'Account is deactivated.');
  }
  return profile;
}

async function requireAdmin(auth: { uid: string } | undefined): Promise<UserProfile> {
  const actor = await requireActor(auth);
  if (actor.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Administrator privileges are required.');
  }
  return actor;
}

function formatCounter(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(5, '0')}`;
}

export const createWorkerAccount = onCall(async (request) => {
  const actor = await requireAdmin(request.auth);
  const parsed = workerCreateSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid worker payload');
  }

  const { email, displayName, phone, role, departmentId, employeeCode, password } = parsed.data;
  const permissions: WorkerPermission[] = Array.isArray(request.data?.permissions)
    ? request.data.permissions
    : DEFAULT_WORKER_PERMISSIONS;

  let departmentName: string | undefined;
  if (departmentId) {
    const deptSnap = await db.collection('departments').doc(departmentId).get();
    if (deptSnap.exists) {
      departmentName = (deptSnap.data() as { name: string }).name;
    }
  }

  const userRecord = await admin.auth().createUser({
    email,
    displayName,
    password: password ?? `Mms@${Math.random().toString(36).slice(2, 10)}`,
    disabled: false,
  });

  await admin.auth().setCustomUserClaims(userRecord.uid, { role });

  const now = new Date().toISOString();
  const profile: UserProfile = {
    uid: userRecord.uid,
    email,
    displayName,
    phone,
    role,
    departmentId,
    departmentName,
    permissions,
    active: true,
    employeeCode,
    createdAt: now,
    updatedAt: now,
    createdBy: actor.uid,
  };

  await db.collection('users').doc(userRecord.uid).set(profile);
  await db.collection('activityLogs').add({
    entityType: 'worker',
    entityId: userRecord.uid,
    action: 'CREATE_WORKER',
    description: `Created ${role} account for ${displayName}`,
    performedBy: actor.uid,
    performedByName: actor.displayName,
    performedByRole: actor.role,
    timestamp: now,
  });

  return { uid: userRecord.uid, profile };
});

export const updateWorkerRoleAndPermissions = onCall(async (request) => {
  const actor = await requireAdmin(request.auth);
  const { uid, role, departmentId, permissions, active, displayName, phone } = request.data as Partial<UserProfile> & { uid: string };
  if (!uid) {
    throw new HttpsError('invalid-argument', 'Worker uid is required.');
  }

  const userRef = db.collection('users').doc(uid);
  const snap = await userRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Worker profile not found.');
  }

  let departmentName: string | undefined;
  if (departmentId) {
    const deptSnap = await db.collection('departments').doc(departmentId).get();
    if (deptSnap.exists) {
      departmentName = (deptSnap.data() as { name: string }).name;
    }
  }

  const now = new Date().toISOString();
  const updates: Record<string, unknown> = { updatedAt: now };
  if (role !== undefined) updates.role = role;
  if (departmentId !== undefined) {
    updates.departmentId = departmentId;
    updates.departmentName = departmentName ?? null;
  }
  if (permissions !== undefined) updates.permissions = permissions;
  if (active !== undefined) updates.active = active;
  if (displayName !== undefined) updates.displayName = displayName;
  if (phone !== undefined) updates.phone = phone;

  await userRef.update(updates);
  if (role !== undefined || active !== undefined) {
    if (role !== undefined) {
      await admin.auth().setCustomUserClaims(uid, { role });
    }
    if (active !== undefined) {
      await admin.auth().updateUser(uid, { disabled: !active });
    }
  }

  await db.collection('activityLogs').add({
    entityType: 'worker',
    entityId: uid,
    action: 'UPDATE_WORKER',
    description: `Updated worker profile/permissions for ${uid}`,
    performedBy: actor.uid,
    performedByName: actor.displayName,
    performedByRole: actor.role,
    timestamp: now,
  });

  return { ok: true };
});

export const createOrderWithItems = onCall(async (request) => {
  const actor = await requireAdmin(request.auth);
  const parsed = createOrderSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid order payload');
  }

  const input = parsed.data;
  const settingsSnap = await db.collection('businessSettings').doc('default').get();
  const settings = settingsSnap.exists
    ? (settingsSnap.data() as BusinessSettings)
    : ({
        gstEnabled: true,
        orderPrefix: 'ORD',
        paymentReceiptPrefix: 'RCPT',
      } as BusinessSettings);

  const result = await db.runTransaction(async (tx) => {
    const customerRef = db.collection('customers').doc(input.customerId);
    const customerSnap = await tx.get(customerRef);
    if (!customerSnap.exists) {
      throw new HttpsError('not-found', 'Selected customer does not exist.');
    }
    const customer = customerSnap.data() as Customer;

    const counterRef = db.collection('counters').doc('orders');
    const counterSnap = await tx.get(counterRef);
    const nextSeq = ((counterSnap.data()?.seq as number | undefined) ?? 0) + 1;
    tx.set(counterRef, { seq: nextSeq }, { merge: true });

    const orderNumber = formatCounter(settings.orderPrefix || 'ORD', nextSeq);
    const orderRef = db.collection('orders').doc();
    const now = new Date().toISOString();

    const normalizedItems: OrderItem[] = input.items.map((raw) => {
      const { taxAmount, lineTotal } = calculateOrderItemTotals(raw, settings.gstEnabled);
      return {
        ...raw,
        orderId: orderRef.id,
        taxAmount,
        lineTotal,
      };
    });

    const totals = calculateOrderTotals(normalizedItems, settings.gstEnabled);
    const advance = Math.min(roundCurrency(input.advancePayment || 0), totals.grandTotal);
    const balanceDue = roundCurrency(totals.grandTotal - advance);
    const paymentStatus = derivePaymentStatus(totals.grandTotal, advance, 0);

    let assignedDepartmentName: string | undefined;
    if (input.assignedDepartmentId) {
      const deptSnap = await tx.get(db.collection('departments').doc(input.assignedDepartmentId));
      if (deptSnap.exists) {
        assignedDepartmentName = (deptSnap.data() as { name: string }).name;
      }
    }

    const assignedWorkerNames: string[] = [];
    for (const wId of input.assignedWorkerIds) {
      const wSnap = await tx.get(db.collection('users').doc(wId));
      if (wSnap.exists) {
        assignedWorkerNames.push((wSnap.data() as UserProfile).displayName);
      }
    }

    const orderDoc: Order = {
      id: orderRef.id,
      orderNumber,
      customerId: customer.id,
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
      orderDate: input.orderDate,
      expectedDeliveryDate: input.expectedDeliveryDate,
      priority: input.priority,
      onHold: input.onHold,
      holdReason: input.holdReason,
      orderStatus: input.onHold ? 'On Hold' : 'Open',
      productionStage: 'Pending Acceptance',
      paymentStatus,
      paymentMethod: input.paymentMethod,
      deliveryMethod: input.deliveryMethod,
      deliveryAddress: input.deliveryAddress,
      notes: input.notes,
      assignedDepartmentId: input.assignedDepartmentId,
      assignedDepartmentName,
      assignedWorkerIds: input.assignedWorkerIds,
      assignedWorkerNames,
      createdBy: actor.uid,
      createdByName: actor.displayName,
      createdAt: now,
      updatedAt: now,
    };

    tx.set(orderRef, orderDoc);

    for (const item of normalizedItems) {
      tx.set(db.collection('orderItems').doc(item.id), item);
    }

    tx.update(customerRef, {
      totalOrders: (customer.totalOrders ?? 0) + 1,
      totalPurchaseValue: roundCurrency((customer.totalPurchaseValue ?? 0) + totals.grandTotal),
      totalPaid: roundCurrency((customer.totalPaid ?? 0) + advance),
      outstandingBalance: roundCurrency((customer.outstandingBalance ?? 0) + balanceDue),
      lastOrderDate: input.orderDate,
      updatedAt: now,
    });

    if (advance > 0 && input.paymentMethod) {
      const payCounterRef = db.collection('counters').doc('payments');
      const payCounterSnap = await tx.get(payCounterRef);
      const paySeq = ((payCounterSnap.data()?.seq as number | undefined) ?? 0) + 1;
      tx.set(payCounterRef, { seq: paySeq }, { merge: true });

      const rcptCounterRef = db.collection('counters').doc('paymentReceipts');
      const rcptCounterSnap = await tx.get(rcptCounterRef);
      const rcptSeq = ((rcptCounterSnap.data()?.seq as number | undefined) ?? 0) + 1;
      tx.set(rcptCounterRef, { seq: rcptSeq }, { merge: true });

      const paymentRef = db.collection('payments').doc();
      const receiptRef = db.collection('receipts').doc();
      const receiptNumber = formatCounter(settings.paymentReceiptPrefix || 'RCPT', rcptSeq);

      tx.set(paymentRef, {
        id: paymentRef.id,
        paymentNumber: formatCounter('PAY', paySeq),
        orderId: orderRef.id,
        orderNumber,
        customerId: customer.id,
        customerName: customer.name,
        amount: advance,
        type: 'payment',
        method: input.paymentMethod,
        idempotencyKey: `order-adv-${orderRef.id}`,
        receiptId: receiptRef.id,
        receiptNumber,
        recordedBy: actor.uid,
        recordedByName: actor.displayName,
        paymentDate: input.orderDate,
        createdAt: now,
      });

      tx.set(receiptRef, {
        id: receiptRef.id,
        documentNumber: receiptNumber,
        documentType: 'payment_receipt',
        orderId: orderRef.id,
        orderNumber,
        paymentId: paymentRef.id,
        customerId: customer.id,
        customerName: customer.name,
        amount: advance,
        generatedBy: actor.uid,
        generatedByName: actor.displayName,
        generatedAt: now,
      });
    }

    for (const workerId of input.assignedWorkerIds) {
      const notifRef = db.collection('notifications').doc();
      tx.set(notifRef, {
        id: notifRef.id,
        recipientUid: workerId,
        title: `New ${input.priority} Order Assigned`,
        body: `Order ${orderNumber} (${totals.totalQuantity} units) assigned to you.`,
        type: input.priority === 'Urgent' ? 'urgent_order' : 'order_assigned',
        entityId: orderRef.id,
        read: false,
        createdAt: now,
      });
    }

    const logRef = db.collection('activityLogs').doc();
    tx.set(logRef, {
      id: logRef.id,
      entityType: 'order',
      entityId: orderRef.id,
      action: 'CREATE_ORDER',
      description: `Created order ${orderNumber} for ${customer.name} (Total: ${totals.grandTotal})`,
      performedBy: actor.uid,
      performedByName: actor.displayName,
      performedByRole: actor.role,
      timestamp: now,
    });

    return orderDoc;
  });

  return { order: result };
});

export const recordPaymentAndReceipt = onCall(async (request) => {
  const actor = await requireAdmin(request.auth);
  const parsed = paymentSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message ?? 'Invalid payment payload');
  }
  const idempotencyKey = String(request.data?.idempotencyKey || '');
  if (!idempotencyKey) {
    throw new HttpsError('invalid-argument', 'idempotencyKey is required to prevent duplicate receipts.');
  }

  const existingSnap = await db
    .collection('payments')
    .where('idempotencyKey', '==', idempotencyKey)
    .limit(1)
    .get();
  if (!existingSnap.empty) {
    return { payment: existingSnap.docs[0].data(), duplicatePrevented: true };
  }

  const input = parsed.data;
  const settingsSnap = await db.collection('businessSettings').doc('default').get();
  const receiptPrefix = settingsSnap.exists
    ? (settingsSnap.data() as BusinessSettings).paymentReceiptPrefix || 'RCPT'
    : 'RCPT';

  const result = await db.runTransaction(async (tx) => {
    const orderRef = db.collection('orders').doc(input.orderId);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const order = orderSnap.data() as Order;
    const customerRef = db.collection('customers').doc(order.customerId);
    const customerSnap = await tx.get(customerRef);
    const customer = customerSnap.data() as Customer;

    const payCounterRef = db.collection('counters').doc('payments');
    const payCounterSnap = await tx.get(payCounterRef);
    const paySeq = ((payCounterSnap.data()?.seq as number | undefined) ?? 0) + 1;
    tx.set(payCounterRef, { seq: paySeq }, { merge: true });

    const rcptCounterRef = db.collection('counters').doc('paymentReceipts');
    const rcptCounterSnap = await tx.get(rcptCounterRef);
    const rcptSeq = ((rcptCounterSnap.data()?.seq as number | undefined) ?? 0) + 1;
    tx.set(rcptCounterRef, { seq: rcptSeq }, { merge: true });

    const now = new Date().toISOString();
    const paymentRef = db.collection('payments').doc();
    const receiptRef = db.collection('receipts').doc();
    const receiptNumber = formatCounter(receiptPrefix, rcptSeq);

    const newAmountPaid =
      input.type === 'payment'
        ? roundCurrency(order.amountPaid + input.amount)
        : order.amountPaid;
    const newRefunded =
      input.type === 'refund'
        ? roundCurrency(order.refundedTotal + input.amount)
        : order.refundedTotal;
    const newBalance = roundCurrency(Math.max(0, order.grandTotal - (newAmountPaid - newRefunded)));
    const newStatus = derivePaymentStatus(order.grandTotal, newAmountPaid, newRefunded);

    const paymentDoc = {
      id: paymentRef.id,
      paymentNumber: formatCounter('PAY', paySeq),
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      amount: roundCurrency(input.amount),
      type: input.type,
      method: input.method,
      referenceNumber: input.referenceNumber,
      idempotencyKey,
      receiptId: receiptRef.id,
      receiptNumber,
      notes: input.notes,
      recordedBy: actor.uid,
      recordedByName: actor.displayName,
      paymentDate: input.paymentDate,
      createdAt: now,
    };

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
      amount: roundCurrency(input.amount),
      generatedBy: actor.uid,
      generatedByName: actor.displayName,
      generatedAt: now,
    });

    tx.update(orderRef, {
      amountPaid: newAmountPaid,
      refundedTotal: newRefunded,
      balanceDue: newBalance,
      paymentStatus: newStatus,
      updatedAt: now,
    });

    if (customerSnap.exists) {
      const delta = input.type === 'payment' ? input.amount : -input.amount;
      tx.update(customerRef, {
        totalPaid: roundCurrency((customer.totalPaid ?? 0) + delta),
        outstandingBalance: roundCurrency(Math.max(0, (customer.outstandingBalance ?? 0) - delta)),
        updatedAt: now,
      });
    }

    const logRef = db.collection('activityLogs').doc();
    tx.set(logRef, {
      id: logRef.id,
      entityType: 'payment',
      entityId: paymentRef.id,
      action: input.type === 'payment' ? 'RECORD_PAYMENT' : 'RECORD_REFUND',
      description: `${input.type === 'payment' ? 'Recorded payment' : 'Recorded refund'} of ${input.amount} for ${order.orderNumber} (${receiptNumber})`,
      performedBy: actor.uid,
      performedByName: actor.displayName,
      performedByRole: actor.role,
      timestamp: now,
    });

    return paymentDoc;
  });

  return { payment: result, duplicatePrevented: false };
});

export const generateDocumentRecord = onCall(async (request) => {
  const actor = await requireActor(request.auth);
  const { orderId, documentType } = request.data as {
    orderId: string;
    documentType: DocumentType;
  };

  if (!orderId || !documentType) {
    throw new HttpsError('invalid-argument', 'orderId and documentType are required.');
  }
  if (documentType !== 'packing_slip' && actor.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Only admins can generate financial or order confirmation receipts.');
  }
  if (
    documentType === 'packing_slip' &&
    actor.role === 'worker' &&
    !actor.permissions.includes('print_packing_slips')
  ) {
    throw new HttpsError('permission-denied', 'Worker lacks print_packing_slips permission.');
  }

  const orderSnap = await db.collection('orders').doc(orderId).get();
  if (!orderSnap.exists) {
    throw new HttpsError('not-found', 'Order not found.');
  }
  const order = orderSnap.data() as Order;

  const settingsSnap = await db.collection('businessSettings').doc('default').get();
  const settings = settingsSnap.exists ? (settingsSnap.data() as BusinessSettings) : undefined;
  const prefix =
    documentType === 'packing_slip'
      ? settings?.packingSlipPrefix || 'PSL'
      : documentType === 'order_confirmation'
        ? settings?.orderConfirmationPrefix || 'OCF'
        : settings?.paymentReceiptPrefix || 'RCPT';

  const receiptDoc = await db.runTransaction(async (tx) => {
    const counterId = `doc_${documentType}`;
    const counterRef = db.collection('counters').doc(counterId);
    const counterSnap = await tx.get(counterRef);
    const nextSeq = ((counterSnap.data()?.seq as number | undefined) ?? 0) + 1;
    tx.set(counterRef, { seq: nextSeq }, { merge: true });

    const docRef = db.collection('receipts').doc();
    const now = new Date().toISOString();
    const record = {
      id: docRef.id,
      documentNumber: formatCounter(prefix, nextSeq),
      documentType,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      generatedBy: actor.uid,
      generatedByName: actor.displayName,
      generatedAt: now,
    };
    tx.set(docRef, record);
    return record;
  });

  return { receipt: receiptDoc };
});

export const advanceProductionStage = onCall(async (request) => {
  const actor = await requireActor(request.auth);
  const { orderId, targetStage, overrideRequested, notes } = request.data as {
    orderId: string;
    targetStage: ProductionStage;
    overrideRequested?: boolean;
    notes?: string;
  };

  if (!orderId || !targetStage) {
    throw new HttpsError('invalid-argument', 'orderId and targetStage are required.');
  }

  const result = await db.runTransaction(async (tx) => {
    const orderRef = db.collection('orders').doc(orderId);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const order = orderSnap.data() as Order;

    if (
      actor.role === 'worker' &&
      !order.assignedWorkerIds.includes(actor.uid) &&
      order.assignedDepartmentId !== actor.departmentId
    ) {
      throw new HttpsError('permission-denied', 'You are not assigned to this order.');
    }

    const check = canTransitionProductionStage({
      currentStage: order.productionStage,
      targetStage,
      actor,
      overrideRequested,
    });

    if (!check.allowed) {
      throw new HttpsError('failed-precondition', check.reason ?? 'Stage transition not allowed.');
    }

    const now = new Date().toISOString();
    let newOrderStatus = order.orderStatus;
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

    const historyRef = db.collection('productionHistory').doc();
    tx.set(historyRef, {
      id: historyRef.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      fromStage: order.productionStage,
      toStage: targetStage,
      departmentId: actor.departmentId ?? order.assignedDepartmentId,
      departmentName: actor.departmentName ?? order.assignedDepartmentName,
      performedBy: actor.uid,
      performedByName: actor.displayName,
      performedByRole: actor.role,
      overrideUsed: check.overrideRequired,
      notes,
      timestamp: now,
    });

    const logRef = db.collection('activityLogs').doc();
    tx.set(logRef, {
      id: logRef.id,
      entityType: 'order',
      entityId: order.id,
      action: 'STAGE_TRANSITION',
      description: `Order ${order.orderNumber} moved from "${order.productionStage}" to "${targetStage}"`,
      performedBy: actor.uid,
      performedByName: actor.displayName,
      performedByRole: actor.role,
      timestamp: now,
    });

    return { orderId: order.id, productionStage: targetStage, orderStatus: newOrderStatus };
  });

  return result;
});

export const recordInventoryMovement = onCall(async (request) => {
  const actor = await requireActor(request.auth);
  if (actor.role !== 'admin' && !actor.permissions.includes('manage_inventory')) {
    throw new HttpsError('permission-denied', 'Inventory permission is required.');
  }

  const { itemId, type, quantityDelta, unitCost, orderId, orderNumber, supplierId, supplierName, notes } =
    request.data as {
      itemId: string;
      type: 'purchase' | 'consumption' | 'adjustment';
      quantityDelta: number;
      unitCost?: number;
      orderId?: string;
      orderNumber?: string;
      supplierId?: string;
      supplierName?: string;
      notes?: string;
    };

  if (!itemId || !type || typeof quantityDelta !== 'number' || quantityDelta === 0) {
    throw new HttpsError('invalid-argument', 'Valid itemId, type, and non-zero quantityDelta are required.');
  }

  const result = await db.runTransaction(async (tx) => {
    const itemRef = db.collection('inventory').doc(itemId);
    const itemSnap = await tx.get(itemRef);
    if (!itemSnap.exists) {
      throw new HttpsError('not-found', 'Inventory item not found.');
    }
    const item = itemSnap.data() as InventoryItem;
    const effectiveDelta = type === 'consumption' ? -Math.abs(quantityDelta) : quantityDelta;
    const newStock = roundCurrency(item.currentStock + effectiveDelta);
    if (newStock < 0) {
      throw new HttpsError('failed-precondition', 'Insufficient stock for this movement.');
    }

    const now = new Date().toISOString();
    tx.update(itemRef, {
      currentStock: newStock,
      unitCost: unitCost ?? item.unitCost,
      updatedAt: now,
    });

    const txRef = db.collection('inventoryTransactions').doc();
    const txDoc = {
      id: txRef.id,
      itemId: item.id,
      itemName: item.name,
      type,
      quantityDelta: effectiveDelta,
      previousStock: item.currentStock,
      newStock,
      unitCost: unitCost ?? item.unitCost,
      totalCost: roundCurrency(Math.abs(effectiveDelta) * (unitCost ?? item.unitCost)),
      orderId,
      orderNumber,
      supplierId,
      supplierName,
      notes,
      performedBy: actor.uid,
      performedByName: actor.displayName,
      timestamp: now,
    };
    tx.set(txRef, txDoc);

    return { item: { ...item, currentStock: newStock }, transaction: txDoc };
  });

  return result;
});
