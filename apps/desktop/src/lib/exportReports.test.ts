import { describe, expect, it } from 'vitest';
import { buildReportRows } from './exportReports';
import type { Customer, InventoryItem, Order, UserProfile } from '@mms/shared-types';

describe('Desktop Report Exports', () => {
  const sampleOrders: Order[] = [
    {
      id: 'ord-1',
      orderNumber: 'ORD-00001',
      customerId: 'c1',
      customerName: 'Ramesh',
      customerPhone: '9876543210',
      customerCategory: 'Wholesaler',
      items: [
        {
          id: 'i1',
          productId: 'p1',
          productName: 'Ortho Plus',
          length: 75,
          breadth: 60,
          height: 6,
          sizeUnit: 'inches',
          quality: 'Orthopedic',
          colour: 'Ivory White',
          quantity: 4,
          unitPrice: 8000,
          discountAmount: 0,
          taxRate: 18,
          taxAmount: 5760,
          lineTotal: 37760,
          privateLabel: false,
        },
      ],
      itemCount: 1,
      totalQuantity: 4,
      subtotal: 32000,
      discountTotal: 0,
      taxTotal: 5760,
      grandTotal: 37760,
      amountPaid: 10000,
      refundedTotal: 0,
      balanceDue: 27760,
      orderDate: '2026-12-22',
      expectedDeliveryDate: '2026-12-27',
      priority: 'Urgent',
      orderStatus: 'In Production',
      onHold: false,
      productionStage: 'Cutting',
      paymentStatus: 'Partial',
      deliveryMethod: 'Porter',
      deliveryAddress: 'Bengaluru',
      assignedWorkerIds: ['w1'],
      assignedWorkerNames: ['Suresh'],
      createdBy: 'a1',
      createdByName: 'Admin',
      createdAt: '2026-12-22T00:00:00Z',
      updatedAt: '2026-12-22T00:00:00Z',
    },
  ];

  const sampleCustomers: Customer[] = [
    {
      id: 'c1',
      name: 'Ramesh',
      phone: '9876543210',
      address: 'Bengaluru',
      category: 'Wholesaler',
      totalOrders: 1,
      totalPurchaseValue: 37760,
      totalPaid: 10000,
      outstandingBalance: 27760,
      active: true,
      createdAt: '2026-12-22T00:00:00Z',
      updatedAt: '2026-12-22T00:00:00Z',
      createdBy: 'a1',
    },
  ];

  const sampleWorkers: UserProfile[] = [
    {
      uid: 'w1',
      email: 'suresh@factory.com',
      displayName: 'Suresh',
      role: 'worker',
      departmentName: 'Cutting',
      permissions: ['view_assigned_orders'],
      active: true,
      createdAt: '2026-12-22T00:00:00Z',
      updatedAt: '2026-12-22T00:00:00Z',
    },
  ];

  const sampleInventory: InventoryItem[] = [
    {
      id: 'inv-1',
      sku: 'FM-40D',
      name: '40D HR Foam Block',
      category: 'Foam',
      unit: 'sheets',
      currentStock: 5,
      minimumStock: 10,
      unitCost: 1200,
      active: true,
      createdAt: '2026-12-22T00:00:00Z',
      updatedAt: '2026-12-22T00:00:00Z',
    },
  ];

  it('builds all_orders, pending_payments, inventory_reports, and worker_performance rows', () => {
    const allOrders = buildReportRows({
      reportType: 'all_orders',
      orders: sampleOrders,
      customers: sampleCustomers,
      payments: [],
      workers: sampleWorkers,
      inventory: sampleInventory,
      productionHistory: [],
    });
    expect(allOrders).toHaveLength(1);
    expect(allOrders[0]['Order ID']).toBe('ORD-00001');

    const pending = buildReportRows({
      reportType: 'pending_payments',
      orders: sampleOrders,
      customers: sampleCustomers,
      payments: [],
      workers: sampleWorkers,
      inventory: sampleInventory,
      productionHistory: [],
    });
    expect(pending[0]['Balance Due']).toBe(27760);

    const inv = buildReportRows({
      reportType: 'inventory_reports',
      orders: sampleOrders,
      customers: sampleCustomers,
      payments: [],
      workers: sampleWorkers,
      inventory: sampleInventory,
      productionHistory: [],
    });
    expect(inv[0]['Stock Status']).toBe('LOW STOCK');

    const perf = buildReportRows({
      reportType: 'worker_performance',
      orders: sampleOrders,
      customers: sampleCustomers,
      payments: [],
      workers: sampleWorkers,
      inventory: sampleInventory,
      productionHistory: [],
    });
    expect(perf[0]['Pending Workload']).toBe(1);
  });
});
