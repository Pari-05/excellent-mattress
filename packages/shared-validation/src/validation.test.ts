import { describe, expect, it } from 'vitest';
import {
  calculateOrderTotals,
  canTransitionProductionStage,
  computeFinancialSummary,
  createOrderSchema,
  customerSchema,
  derivePaymentStatus,
} from './index';
import type { Order, OrderItem, PaymentRecord } from '@mms/shared-types';

describe('Validation Schemas', () => {
  it('validates a customer with optional GSTIN', () => {
    const res = customerSchema.safeParse({
      name: 'Rajesh Sharma',
      businessName: 'Sharma Furnishings',
      phone: '9876543210',
      address: '14 MG Road, Bengaluru',
      category: 'Wholesaler',
      gstin: '29ABCDE1234F1Z5',
    });
    expect(res.success).toBe(true);
  });

  it('rejects invalid GSTIN format', () => {
    const res = customerSchema.safeParse({
      name: 'Rajesh Sharma',
      phone: '9876543210',
      address: '14 MG Road',
      category: 'Retailer',
      gstin: 'INVALID',
    });
    expect(res.success).toBe(false);
  });

  it('requires at least one mattress item in an order', () => {
    const res = createOrderSchema.safeParse({
      customerId: 'cust-1',
      items: [],
      orderDate: '2026-12-22',
      expectedDeliveryDate: '2026-12-28',
      priority: 'Normal',
      deliveryMethod: 'Porter',
      deliveryAddress: '14 MG Road',
    });
    expect(res.success).toBe(false);
  });
});

describe('Financial Calculations', () => {
  const sampleItems: OrderItem[] = [
    {
      id: 'item-1',
      productId: 'prod-1',
      productName: 'Ortho Plus',
      length: 75,
      breadth: 60,
      height: 6,
      sizeUnit: 'inches',
      quality: 'Orthopedic',
      colour: 'Ivory White',
      quantity: 2,
      unitPrice: 10000,
      discountAmount: 1000,
      taxRate: 18,
      taxAmount: 3420,
      lineTotal: 22420,
      privateLabel: false,
    },
  ];

  it('calculates order totals with GST enabled and disabled', () => {
    const withGst = calculateOrderTotals(sampleItems, true);
    expect(withGst.subtotal).toBe(20000);
    expect(withGst.discountTotal).toBe(1000);
    expect(withGst.taxTotal).toBe(3420);
    expect(withGst.grandTotal).toBe(22420);

    const withoutGst = calculateOrderTotals(sampleItems, false);
    expect(withoutGst.taxTotal).toBe(0);
    expect(withoutGst.grandTotal).toBe(19000);
  });

  it('derives payment status accurately', () => {
    expect(derivePaymentStatus(10000, 0, 0)).toBe('Unpaid');
    expect(derivePaymentStatus(10000, 4000, 0)).toBe('Partial');
    expect(derivePaymentStatus(10000, 10000, 0)).toBe('Paid');
    expect(derivePaymentStatus(10000, 4000, 4000)).toBe('Refunded');
  });

  it('distinguishes order value from collected revenue and hides profit when no cost/expense data exists', () => {
    const orders: Order[] = [
      {
        id: 'ord-1',
        orderNumber: 'ORD-0001',
        customerId: 'cust-1',
        customerName: 'A',
        customerPhone: '9999999999',
        customerCategory: 'Retailer',
        items: sampleItems,
        itemCount: 1,
        totalQuantity: 2,
        subtotal: 20000,
        discountTotal: 1000,
        taxTotal: 3420,
        grandTotal: 22420,
        amountPaid: 10000,
        refundedTotal: 0,
        balanceDue: 12420,
        orderDate: '2026-12-22',
        expectedDeliveryDate: '2026-12-26',
        priority: 'Normal',
        onHold: false,
        orderStatus: 'In Production',
        productionStage: 'Cutting',
        paymentStatus: 'Partial',
        deliveryMethod: 'Porter',
        deliveryAddress: 'Addr',
        assignedWorkerIds: [],
        assignedWorkerNames: [],
        createdBy: 'admin-1',
        createdByName: 'Admin',
        createdAt: '2026-12-22T00:00:00Z',
        updatedAt: '2026-12-22T00:00:00Z',
      },
    ];
    const payments: PaymentRecord[] = [
      {
        id: 'pay-1',
        paymentNumber: 'PAY-0001',
        orderId: 'ord-1',
        orderNumber: 'ORD-0001',
        customerId: 'cust-1',
        customerName: 'A',
        amount: 10000,
        type: 'payment',
        method: 'UPI',
        idempotencyKey: 'k1',
        recordedBy: 'admin-1',
        recordedByName: 'Admin',
        paymentDate: '2026-12-22',
        createdAt: '2026-12-22T00:00:00Z',
      },
    ];

    const summary = computeFinancialSummary({ orders, payments, expenses: [] });
    expect(summary.netOrderValue).toBe(22420);
    expect(summary.netCollectedRevenue).toBe(10000);
    expect(summary.outstandingBalances).toBe(12420);
    expect(summary.profit).toBeNull();
  });
});

describe('Production Workflow Enforcement', () => {
  it('prevents cutting worker from skipping straight to Packing Completed', () => {
    const check = canTransitionProductionStage({
      currentStage: 'Cutting',
      targetStage: 'Packing Completed',
      actor: {
        role: 'worker',
        departmentName: 'Cutting',
        permissions: ['view_assigned_orders', 'update_production_status'],
      },
    });
    expect(check.allowed).toBe(false);
    expect(check.overrideRequired).toBe(true);
  });

  it('prevents cutting worker from updating a Stitching stage', () => {
    const check = canTransitionProductionStage({
      currentStage: 'Cutting Completed',
      targetStage: 'Stitching',
      actor: {
        role: 'worker',
        departmentName: 'Cutting',
        permissions: ['view_assigned_orders', 'update_production_status'],
      },
    });
    expect(check.allowed).toBe(false);
  });

  it('allows cutting worker to complete cutting', () => {
    const check = canTransitionProductionStage({
      currentStage: 'Cutting',
      targetStage: 'Cutting Completed',
      actor: {
        role: 'worker',
        departmentName: 'Cutting',
        permissions: ['view_assigned_orders', 'update_production_status'],
      },
    });
    expect(check.allowed).toBe(true);
  });

  it('allows manager to override stage sequence', () => {
    const check = canTransitionProductionStage({
      currentStage: 'Cutting',
      targetStage: 'Packing',
      actor: {
        role: 'manager',
        permissions: [],
      },
      overrideRequested: true,
    });
    expect(check.allowed).toBe(true);
    expect(check.overrideRequired).toBe(true);
  });
});
