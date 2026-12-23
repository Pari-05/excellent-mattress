import * as XLSX from 'xlsx';
import type {
  Customer,
  InventoryItem,
  Order,
  PaymentRecord,
  ProductionHistoryEntry,
  UserProfile,
} from '@mms/shared-types';

export type ExportReportType =
  | 'all_orders'
  | 'date_wise_sales'
  | 'customer_wise_sales'
  | 'product_wise_sales'
  | 'worker_performance'
  | 'production_reports'
  | 'inventory_reports'
  | 'pending_payments'
  | 'completed_orders';

export type ExportFormat = 'xlsx' | 'csv';

function filterByDateRange<T extends { orderDate?: string; createdAt?: string; timestamp?: string; paymentDate?: string }>(
  rows: T[],
  startDate?: string,
  endDate?: string
): T[] {
  if (!startDate && !endDate) return rows;
  return rows.filter((row) => {
    const raw = row.orderDate || row.paymentDate || row.timestamp || row.createdAt || '';
    const datePart = raw.slice(0, 10);
    if (!datePart) return true;
    if (startDate && datePart < startDate) return false;
    if (endDate && datePart > endDate) return false;
    return true;
  });
}

export function buildReportRows(params: {
  reportType: ExportReportType;
  orders: Order[];
  customers: Customer[];
  payments: PaymentRecord[];
  workers: UserProfile[];
  inventory: InventoryItem[];
  productionHistory: ProductionHistoryEntry[];
  startDate?: string;
  endDate?: string;
}): Record<string, string | number>[] {
  const { reportType, orders, customers, workers, inventory, productionHistory, startDate, endDate } = params;
  const filteredOrders = filterByDateRange(orders, startDate, endDate);

  switch (reportType) {
    case 'all_orders':
      return filteredOrders.map((o) => ({
        'Order ID': o.orderNumber,
        'Order Date': o.orderDate,
        'Party Name': o.customerBusinessName || o.customerName,
        'Customer Category': o.customerCategory,
        'Items Count': o.itemCount,
        'Total Qty': o.totalQuantity,
        Priority: o.priority,
        'Department': o.assignedDepartmentName || 'Unassigned',
        'Assigned Workers': o.assignedWorkerNames.join(', ') || 'Unassigned',
        'Production Stage': o.productionStage,
        'Order Status': o.orderStatus,
        'Payment Status': o.paymentStatus,
        Subtotal: o.subtotal,
        Discount: o.discountTotal,
        Tax: o.taxTotal,
        'Grand Total': o.grandTotal,
        'Amount Paid': o.amountPaid,
        'Balance Due': o.balanceDue,
        'Expected Delivery': o.expectedDeliveryDate,
      }));

    case 'date_wise_sales': {
      const byDate = new Map<string, { orders: number; qty: number; gross: number; tax: number; total: number; collected: number }>();
      for (const o of filteredOrders.filter((x) => x.orderStatus !== 'Cancelled')) {
        const entry = byDate.get(o.orderDate) ?? { orders: 0, qty: 0, gross: 0, tax: 0, total: 0, collected: 0 };
        entry.orders += 1;
        entry.qty += o.totalQuantity;
        entry.gross += o.subtotal - o.discountTotal;
        entry.tax += o.taxTotal;
        entry.total += o.grandTotal;
        entry.collected += o.amountPaid;
        byDate.set(o.orderDate, entry);
      }
      return Array.from(byDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, v]) => ({
          Date: date,
          'Orders Count': v.orders,
          'Total Units': v.qty,
          'Taxable Sales': v.gross,
          'Tax Amount': v.tax,
          'Gross Order Value': v.total,
          'Collected Amount': v.collected,
        }));
    }

    case 'customer_wise_sales':
      return customers.map((c) => {
        const custOrders = filteredOrders.filter((o) => o.customerId === c.id && o.orderStatus !== 'Cancelled');
        const value = custOrders.reduce((s, o) => s + o.grandTotal, 0);
        const paid = custOrders.reduce((s, o) => s + o.amountPaid, 0);
        return {
          'Customer Name': c.name,
          'Business Name': c.businessName || '-',
          Category: c.category,
          Phone: c.phone,
          GSTIN: c.gstin || '-',
          'Orders (Period)': custOrders.length,
          'Order Value (Period)': value,
          'Paid (Period)': paid,
          'Total Lifetime Balance Due': c.outstandingBalance,
        };
      });

    case 'product_wise_sales': {
      const byProduct = new Map<string, { qty: number; revenue: number; orders: number }>();
      for (const o of filteredOrders.filter((x) => x.orderStatus !== 'Cancelled')) {
        for (const item of o.items) {
          const cur = byProduct.get(item.productName) ?? { qty: 0, revenue: 0, orders: 0 };
          cur.qty += item.quantity;
          cur.revenue += item.lineTotal;
          cur.orders += 1;
          byProduct.set(item.productName, cur);
        }
      }
      return Array.from(byProduct.entries()).map(([name, v]) => ({
        'Product Name': name,
        'Line Items': v.orders,
        'Units Sold': v.qty,
        'Total Sales Value': v.revenue,
      }));
    }

    case 'worker_performance':
      return workers
        .filter((w) => w.role === 'worker')
        .map((w) => {
          const assigned = filteredOrders.filter((o) => o.assignedWorkerIds.includes(w.uid));
          const completed = assigned.filter((o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched');
          const pending = assigned.filter((o) => o.orderStatus === 'Open' || o.orderStatus === 'In Production');
          return {
            'Worker Name': w.displayName,
            Department: w.departmentName || 'Unassigned',
            Status: w.active ? 'Active' : 'Inactive',
            'Assigned Orders': assigned.length,
            'Completed Orders': completed.length,
            'Pending Workload': pending.length,
          };
        });

    case 'production_reports':
      return filterByDateRange(productionHistory, startDate, endDate).map((h) => ({
        Timestamp: h.timestamp,
        'Order ID': h.orderNumber,
        'From Stage': h.fromStage || '-',
        'To Stage': h.toStage,
        Department: h.departmentName || '-',
        'Performed By': h.performedByName,
        'Override Used': h.overrideUsed ? 'Yes' : 'No',
        Notes: h.notes || '',
      }));

    case 'inventory_reports':
      return inventory.map((item) => ({
        SKU: item.sku,
        'Item Name': item.name,
        Category: item.category,
        Unit: item.unit,
        'Current Stock': item.currentStock,
        'Minimum Stock': item.minimumStock,
        'Stock Status': item.currentStock <= item.minimumStock ? 'LOW STOCK' : 'OK',
        'Unit Cost': item.unitCost,
        'Stock Value': item.currentStock * item.unitCost,
        Supplier: item.supplierName || '-',
      }));

    case 'pending_payments':
      return filteredOrders
        .filter((o) => o.balanceDue > 0 && o.orderStatus !== 'Cancelled')
        .map((o) => ({
          'Order ID': o.orderNumber,
          'Order Date': o.orderDate,
          'Party Name': o.customerBusinessName || o.customerName,
          Phone: o.customerPhone,
          'Grand Total': o.grandTotal,
          'Amount Paid': o.amountPaid,
          'Balance Due': o.balanceDue,
          'Payment Status': o.paymentStatus,
        }));

    case 'completed_orders':
      return filteredOrders
        .filter((o) => o.orderStatus === 'Completed' || o.orderStatus === 'Dispatched')
        .map((o) => ({
          'Order ID': o.orderNumber,
          'Order Date': o.orderDate,
          'Party Name': o.customerBusinessName || o.customerName,
          'Total Qty': o.totalQuantity,
          'Production Stage': o.productionStage,
          'Order Status': o.orderStatus,
          'Grand Total': o.grandTotal,
          'Completed At': o.completedAt || o.updatedAt,
        }));
  }
}

export function downloadExportFile(
  rows: Record<string, string | number>[],
  fileNameBase: string,
  format: ExportFormat
): void {
  const worksheet = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Message: 'No records found' }]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');
  if (format === 'csv') {
    XLSX.writeFile(workbook, `${fileNameBase}.csv`, { bookType: 'csv' });
  } else {
    XLSX.writeFile(workbook, `${fileNameBase}.xlsx`, { bookType: 'xlsx' });
  }
}
