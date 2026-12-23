import type {
  ExpenseRecord,
  FinancialSummary,
  Order,
  OrderItem,
  PaymentRecord,
  PaymentStatus,
} from '@mms/shared-types';

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateOrderItemTotals(
  item: Pick<OrderItem, 'quantity' | 'unitPrice' | 'discountAmount' | 'taxRate'>,
  gstEnabled: boolean
): { taxAmount: number; lineTotal: number; taxableValue: number } {
  const gross = roundCurrency(item.quantity * item.unitPrice);
  const clampedDiscount = Math.min(Math.max(item.discountAmount || 0, 0), gross);
  const taxableValue = roundCurrency(gross - clampedDiscount);
  const effectiveRate = gstEnabled ? Math.max(item.taxRate || 0, 0) : 0;
  const taxAmount = roundCurrency((taxableValue * effectiveRate) / 100);
  const lineTotal = roundCurrency(taxableValue + taxAmount);
  return { taxableValue, taxAmount, lineTotal };
}

export function calculateOrderTotals(
  items: OrderItem[],
  gstEnabled: boolean
): {
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
} {
  let totalQuantity = 0;
  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  let grandTotal = 0;

  for (const item of items) {
    const gross = roundCurrency(item.quantity * item.unitPrice);
    const { taxAmount, lineTotal } = calculateOrderItemTotals(item, gstEnabled);
    totalQuantity += item.quantity;
    subtotal = roundCurrency(subtotal + gross);
    discountTotal = roundCurrency(discountTotal + Math.min(Math.max(item.discountAmount || 0, 0), gross));
    taxTotal = roundCurrency(taxTotal + taxAmount);
    grandTotal = roundCurrency(grandTotal + lineTotal);
  }

  return {
    itemCount: items.length,
    totalQuantity,
    subtotal,
    discountTotal,
    taxTotal,
    grandTotal,
  };
}

export function derivePaymentStatus(
  grandTotal: number,
  amountPaid: number,
  refundedTotal: number
): PaymentStatus {
  const netPaid = roundCurrency(amountPaid - refundedTotal);
  if (refundedTotal > 0 && netPaid <= 0) {
    return 'Refunded';
  }
  if (netPaid <= 0) {
    return 'Unpaid';
  }
  if (netPaid + 0.01 < grandTotal) {
    return 'Partial';
  }
  return 'Paid';
}

export function computeFinancialSummary(params: {
  orders: Order[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
}): FinancialSummary {
  const activeOrders = params.orders.filter((o) => o.orderStatus !== 'Cancelled');

  let grossSales = 0;
  let discounts = 0;
  let taxes = 0;
  let netOrderValue = 0;
  let outstandingBalances = 0;
  let hasCostData = false;
  let estimatedCosts = 0;

  for (const order of activeOrders) {
    grossSales = roundCurrency(grossSales + order.subtotal);
    discounts = roundCurrency(discounts + order.discountTotal);
    taxes = roundCurrency(taxes + order.taxTotal);
    netOrderValue = roundCurrency(netOrderValue + order.grandTotal);
    outstandingBalances = roundCurrency(outstandingBalances + Math.max(order.balanceDue, 0));

    for (const item of order.items) {
      if (typeof item.estimatedUnitCost === 'number' && item.estimatedUnitCost >= 0) {
        hasCostData = true;
        estimatedCosts = roundCurrency(estimatedCosts + item.estimatedUnitCost * item.quantity);
      }
    }
  }

  let paymentsCollected = 0;
  let refunds = 0;
  for (const payment of params.payments) {
    if (payment.type === 'refund') {
      refunds = roundCurrency(refunds + payment.amount);
    } else {
      paymentsCollected = roundCurrency(paymentsCollected + payment.amount);
    }
  }

  const netCollectedRevenue = roundCurrency(paymentsCollected - refunds);

  const hasExpenseData = params.expenses.length > 0;
  const actualExpenses = hasExpenseData
    ? roundCurrency(params.expenses.reduce((sum, e) => sum + e.amount, 0))
    : null;

  const resolvedEstimatedCosts = hasCostData ? estimatedCosts : null;

  // Profit is only computed when actual cost or expense records exist
  let profit: number | null = null;
  if (resolvedEstimatedCosts !== null || actualExpenses !== null) {
    profit = roundCurrency(
      netCollectedRevenue - (resolvedEstimatedCosts ?? 0) - (actualExpenses ?? 0)
    );
  }

  return {
    grossSales,
    discounts,
    taxes,
    netOrderValue,
    paymentsCollected,
    refunds,
    netCollectedRevenue,
    outstandingBalances,
    estimatedCosts: resolvedEstimatedCosts,
    actualExpenses,
    profit,
  };
}
