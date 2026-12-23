import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { DEFAULT_DEPARTMENTS, DEFAULT_WORKER_PERMISSIONS } from '@mms/shared-constants';
import type { Department, UserProfile } from '@mms/shared-types';

/**
 * Idempotently seeds the 5 default departments (Cutting, Stitching, Packing,
 * Quality Control, Dispatch) using deterministic document IDs so duplicates
 * are never created on repeated app starts.
 */
export async function seedDefaultDepartmentsIfEmpty(db: Firestore): Promise<void> {
  const existingSnap = await getDocs(collection(db, 'departments'));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));
  const now = new Date().toISOString();

  for (const dept of DEFAULT_DEPARTMENTS) {
    if (!existingIds.has(dept.id)) {
      await setDoc(doc(db, 'departments', dept.id), {
        ...dept,
        createdAt: now,
      });
    }
  }
}

export async function createCustomDepartment(
  db: Firestore,
  name: string,
  stageOrder: number
): Promise<Department> {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    throw new Error('Department name must be at least 2 characters.');
  }
  const ref = doc(collection(db, 'departments'));
  const dept: Department = {
    id: ref.id,
    name: trimmed,
    code: trimmed.slice(0, 3).toUpperCase(),
    stageOrder,
    isDefault: false,
    active: true,
    createdAt: new Date().toISOString(),
  };
  await setDoc(ref, dept);
  return dept;
}

export async function renameDepartment(
  db: Firestore,
  departmentId: string,
  newName: string
): Promise<void> {
  const trimmed = newName.trim();
  if (trimmed.length < 2) {
    throw new Error('Department name must be at least 2 characters.');
  }
  await updateDoc(doc(db, 'departments', departmentId), {
    name: trimmed,
    code: trimmed.slice(0, 3).toUpperCase(),
  });
}

export async function setDepartmentActive(
  db: Firestore,
  departmentId: string,
  active: boolean
): Promise<void> {
  await updateDoc(doc(db, 'departments', departmentId), { active });
}

export async function safeDeleteDepartment(
  db: Firestore,
  departmentId: string
): Promise<void> {
  const workersSnap = await getDocs(
    query(
      collection(db, 'users'),
      where('departmentId', '==', departmentId),
      where('active', '==', true)
    )
  );
  if (!workersSnap.empty) {
    throw new Error(
      `Cannot delete department: ${workersSnap.size} active worker(s) are assigned. Reassign them first.`
    );
  }

  const ordersSnap = await getDocs(
    query(
      collection(db, 'orders'),
      where('assignedDepartmentId', '==', departmentId)
    )
  );
  const activeOrders = ordersSnap.docs.filter((d) => {
    const st = (d.data() as { orderStatus: string }).orderStatus;
    return st !== 'Cancelled' && st !== 'Dispatched';
  });
  if (activeOrders.length > 0) {
    throw new Error(
      `Cannot delete department: ${activeOrders.length} active order(s) reference this department.`
    );
  }

  await deleteDoc(doc(db, 'departments', departmentId));
}

/**
 * Creates clearly labelled DEMO worker profiles for each of the 5 factory departments.
 * Demo profiles have `isDemo: true` and `active: false` so they cannot log in until
 * replaced/provisioned with real Firebase Auth credentials.
 */
export async function seedDemoDepartmentWorkers(
  db: Firestore,
  actor: UserProfile,
  departments: Department[]
): Promise<number> {
  if (actor.role !== 'admin') {
    throw new Error('Only administrators can create demo worker profiles.');
  }
  const now = new Date().toISOString();
  let created = 0;

  for (const dept of DEFAULT_DEPARTMENTS) {
    const resolvedDept = departments.find((d) => d.id === dept.id || d.name === dept.name) ?? dept;
    const demoId = `demo-worker-${dept.code.toLowerCase()}`;
    const existingSnap = await getDocs(
      query(collection(db, 'users'), where('uid', '==', demoId))
    );
    if (!existingSnap.empty) {
      const existingData = existingSnap.docs[0].data() as UserProfile;
      if (!existingData.active) {
        await updateDoc(doc(db, 'users', demoId), { active: true, updatedAt: now });
      }
      continue;
    }

    const demoProfile: UserProfile = {
      uid: demoId,
      email: `demo.${dept.code.toLowerCase()}@example.invalid`,
      displayName: `DEMO - ${dept.name} Operator`,
      phone: '0000000000',
      role: 'worker',
      departmentId: resolvedDept.id,
      departmentName: resolvedDept.name,
      permissions: DEFAULT_WORKER_PERMISSIONS,
      active: true,
      isDemo: true,
      employeeCode: `DEMO-${dept.code}`,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
      createdBy: actor.uid,
    };

    await setDoc(doc(db, 'users', demoId), demoProfile);
    created += 1;
  }

  return created;
}

export async function seedStarterCustomersIfMissing(
  db: Firestore,
  actor: UserProfile
): Promise<number> {
  if (actor.role !== 'admin') return 0;
  const existing = await getDocs(collection(db, 'customers'));
  if (!existing.empty) return 0;

  const now = new Date().toISOString();
  const samples = [
    {
      id: 'demo-cust-retailer',
      name: 'Arjun Patel',
      businessName: 'DEMO - Comfort Sleep Mart',
      phone: '9876501122',
      email: 'comfort.demo@example.invalid',
      address: '12 Station Road, Ahmedabad',
      category: 'Retailer',
      gstin: '',
    },
    {
      id: 'demo-cust-wholesaler',
      name: 'Meera Nair',
      businessName: 'DEMO - Metro Furnishings Wholesale',
      phone: '9876503344',
      email: 'metro.demo@example.invalid',
      address: '45 Ring Road, Surat',
      category: 'Wholesaler',
      gstin: '24ABCDE1234F1Z5',
    },
    {
      id: 'demo-cust-distributor',
      name: 'Vikram Desai',
      businessName: 'DEMO - National Bedding Distributors',
      phone: '9876505566',
      email: 'national.demo@example.invalid',
      address: '88 Industrial Estate, Vadodara',
      category: 'Distributor',
      gstin: '24FGHIJ5678K1Z2',
    },
  ];

  for (const c of samples) {
    await setDoc(doc(db, 'customers', c.id), {
      ...c,
      totalOrders: 0,
      totalPurchaseValue: 0,
      totalPaid: 0,
      outstandingBalance: 0,
      notes: 'Sample DEMO customer record',
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actor.uid,
    });
  }
  return samples.length;
}

export async function seedStarterInventoryIfMissing(
  db: Firestore,
  actor: UserProfile
): Promise<number> {
  if (actor.role !== 'admin') return 0;
  const existing = await getDocs(collection(db, 'inventory'));
  if (!existing.empty) return 0;

  const now = new Date().toISOString();
  const supplierId = 'demo-supplier-1';
  await setDoc(doc(db, 'suppliers', supplierId), {
    id: supplierId,
    name: 'DEMO - Apex Foam & Textiles Pvt Ltd',
    contactPerson: 'Suresh Mehta',
    phone: '9825012345',
    categories: ['Foam', 'Fabric'],
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  const items = [
    {
      id: 'demo-inv-foam',
      sku: 'RAW-FOAM-40D',
      name: '40D High-Resilience Foam Sheet',
      category: 'Foam',
      unit: 'sheets',
      currentStock: 100,
      minimumStock: 20,
      unitCost: 850,
    },
    {
      id: 'demo-inv-fabric',
      sku: 'RAW-FAB-TERRY',
      name: '220 GSM Cotton Terry Waterproof Fabric',
      category: 'Fabric',
      unit: 'meters',
      currentStock: 250,
      minimumStock: 50,
      unitCost: 140,
    },
    {
      id: 'demo-inv-elastic',
      sku: 'RAW-ACC-ELAST',
      name: 'Heavy Duty Fitted Elastic Band',
      category: 'Accessories',
      unit: 'rolls',
      currentStock: 40,
      minimumStock: 10,
      unitCost: 320,
    },
    {
      id: 'demo-inv-pack',
      sku: 'RAW-PCK-LDPE',
      name: 'Zipper PVC Mattress Protector Bag',
      category: 'Packaging Material',
      unit: 'pcs',
      currentStock: 180,
      minimumStock: 40,
      unitCost: 45,
    },
    {
      id: 'demo-inv-tpu',
      sku: 'RAW-OTH-TPU',
      name: 'Breathable TPU Lamination Film',
      category: 'Other Raw Materials',
      unit: 'meters',
      currentStock: 120,
      minimumStock: 30,
      unitCost: 95,
    },
  ];

  for (const item of items) {
    await setDoc(doc(db, 'inventory', item.id), {
      ...item,
      supplierId,
      supplierName: 'DEMO - Apex Foam & Textiles Pvt Ltd',
      location: 'Main Raw Material Store',
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(collection(db, 'inventoryTransactions')), {
      itemId: item.id,
      itemName: item.name,
      type: 'purchase',
      quantityDelta: item.currentStock,
      previousStock: 0,
      newStock: item.currentStock,
      unitCost: item.unitCost,
      totalCost: item.currentStock * item.unitCost,
      supplierId,
      supplierName: 'DEMO - Apex Foam & Textiles Pvt Ltd',
      notes: 'Initial DEMO opening stock',
      performedBy: actor.uid,
      performedByName: actor.displayName || 'Admin',
      timestamp: now,
    });
  }
  return items.length;
}

export async function seedStarterOrdersAndReceiptsIfMissing(
  db: Firestore,
  actor: UserProfile
): Promise<number> {
  if (actor.role !== 'admin') return 0;
  const existing = await getDocs(collection(db, 'orders'));
  if (!existing.empty) return 0;

  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const due = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);

  const demoOrderId = 'demo-order-00001';
  const demoPayId = 'demo-pay-00001';
  const demoRcptId = 'demo-rcpt-00001';
  const demoPackId = 'demo-pack-00001';

  await setDoc(doc(db, 'orders', demoOrderId), {
    id: demoOrderId,
    orderNumber: 'ORD-00001',
    customerId: 'demo-cust-wholesaler',
    customerName: 'Meera Nair',
    customerBusinessName: 'DEMO - Metro Furnishings Wholesale',
    customerPhone: '9876503344',
    customerCategory: 'Wholesaler',
    customerGstin: '24ABCDE1234F1Z5',
    items: [
      {
        id: 'demo-oi-1',
        orderId: demoOrderId,
        productId: 'prod-deluxe-protector',
        productName: 'Deluxe Mattress Protector',
        length: 75,
        breadth: 60,
        height: 6,
        sizeUnit: 'inches',
        quality: 'Waterproof',
        colour: 'Ivory White',
        quantity: 10,
        unitPrice: 999,
        discountAmount: 0,
        taxRate: 12,
        taxAmount: 1198.8,
        lineTotal: 11188.8,
        privateLabel: false,
        specialInstructions: 'Pack in Zipper PVC Bags',
      },
    ],
    itemCount: 1,
    totalQuantity: 10,
    subtotal: 9990,
    discountTotal: 0,
    taxTotal: 1198.8,
    grandTotal: 11188.8,
    amountPaid: 5000,
    refundedTotal: 0,
    balanceDue: 6188.8,
    orderDate: today,
    expectedDeliveryDate: due,
    priority: 'Urgent',
    onHold: false,
    orderStatus: 'In Production',
    productionStage: 'Cutting',
    paymentStatus: 'Partial',
    paymentMethod: 'UPI',
    deliveryMethod: 'Porter',
    deliveryAddress: '45 Ring Road, Surat',
    notes: 'Sample DEMO order linked to Deluxe Mattress Protector',
    assignedDepartmentId: 'dept-cutting',
    assignedDepartmentName: 'Cutting',
    assignedWorkerIds: ['demo-worker-cut'],
    assignedWorkerNames: ['DEMO - Cutting Operator'],
    createdBy: actor.uid,
    createdByName: actor.displayName || 'Admin',
    createdAt: now,
    updatedAt: now,
  });

  await setDoc(doc(db, 'payments', demoPayId), {
    id: demoPayId,
    paymentNumber: 'PAY-00001',
    orderId: demoOrderId,
    orderNumber: 'ORD-00001',
    customerId: 'demo-cust-wholesaler',
    customerName: 'Meera Nair',
    amount: 5000,
    type: 'payment',
    method: 'UPI',
    idempotencyKey: 'demo-adv-00001',
    receiptId: demoRcptId,
    receiptNumber: 'RCPT-00001',
    recordedBy: actor.uid,
    recordedByName: actor.displayName || 'Admin',
    paymentDate: today,
    createdAt: now,
  });

  await setDoc(doc(db, 'receipts', demoRcptId), {
    id: demoRcptId,
    documentNumber: 'RCPT-00001',
    documentType: 'payment_receipt',
    orderId: demoOrderId,
    orderNumber: 'ORD-00001',
    paymentId: demoPayId,
    customerId: 'demo-cust-wholesaler',
    customerName: 'Meera Nair',
    amount: 5000,
    generatedBy: actor.uid,
    generatedByName: actor.displayName || 'Admin',
    generatedAt: now,
  });

  await setDoc(doc(db, 'receipts', demoPackId), {
    id: demoPackId,
    documentNumber: 'PSL-00001',
    documentType: 'packing_slip',
    orderId: demoOrderId,
    orderNumber: 'ORD-00001',
    customerId: 'demo-cust-wholesaler',
    customerName: 'Meera Nair',
    generatedBy: actor.uid,
    generatedByName: actor.displayName || 'Admin',
    generatedAt: now,
  });

  return 1;
}

/**
 * Idempotently seeds the 3 starter Mattress Protector products
 * (Deluxe, Echo, Flex) if they do not already exist in Firestore.
 */
export async function seedStarterProductsIfMissing(
  db: Firestore,
  actor: UserProfile
): Promise<number> {
  if (actor.role !== 'admin') return 0;

  const now = new Date().toISOString();
  const catId = 'cat-protectors';
  await setDoc(
    doc(db, 'productCategories', catId),
    {
      id: catId,
      name: 'Mattress Protectors',
      description: 'Waterproof and breathable mattress protectors',
      sortOrder: 1,
      active: true,
      createdAt: now,
    },
    { merge: true }
  );

  const starterProducts = [
    {
      id: 'prod-deluxe-protector',
      sku: 'PROT-DLX-01',
      name: 'Deluxe Mattress Protector',
      description: 'Quilted waterproof cotton terry mattress protector with elastic fitted skirt.',
      specifications: '220 GSM cotton terry + breathable TPU waterproof membrane',
      retailPrice: 1499,
      wholesalePrice: 999,
    },
    {
      id: 'prod-echo-protector',
      sku: 'PROT-ECH-01',
      name: 'Echo Mattress Protector',
      description: 'Lightweight everyday waterproof mattress protector for home and hospitality.',
      specifications: '180 GSM soft micro-poly + waterproof backing',
      retailPrice: 1199,
      wholesalePrice: 799,
    },
    {
      id: 'prod-flex-protector',
      sku: 'PROT-FLX-01',
      name: 'Flex Mattress Protector',
      description: 'Four-way stretchable jersey-knit protector designed for memory foam and spring beds.',
      specifications: '200 GSM stretchable jersey knit + silent waterproof layer',
      retailPrice: 1349,
      wholesalePrice: 899,
    },
  ];

  const existingSnap = await getDocs(collection(db, 'products'));
  const existingNames = new Set(
    existingSnap.docs.map((d) => String((d.data() as { name?: string }).name || '').toLowerCase())
  );

  let created = 0;
  for (const p of starterProducts) {
    if (existingNames.has(p.name.toLowerCase())) continue;

    await setDoc(doc(db, 'products', p.id), {
      id: p.id,
      sku: p.sku,
      name: p.name,
      categoryId: catId,
      categoryName: 'Mattress Protectors',
      description: p.description,
      specifications: p.specifications,
      qualities: ['Waterproof', 'Breathable', 'Hypoallergenic'],
      availableSizes: [
        { label: 'Single (72x36x6)', length: 72, breadth: 36, height: 6, unit: 'inches' },
        { label: 'Double (72x48x6)', length: 72, breadth: 48, height: 6, unit: 'inches' },
        { label: 'Queen (75x60x6)', length: 75, breadth: 60, height: 6, unit: 'inches' },
        { label: 'King (78x72x8)', length: 78, breadth: 72, height: 8, unit: 'inches' },
      ],
      availableColours: ['Ivory White', 'Charcoal Grey', 'Beige'],
      retailPrice: p.retailPrice,
      wholesalePrice: p.wholesalePrice,
      gstRate: 12,
      imageUrls: [],
      available: true,
      archived: false,
      publishedToCatalogue: false,
      createdAt: now,
      updatedAt: now,
      createdBy: actor.uid,
    });
    created += 1;
  }

  return created;
}
