export type UserRole = 'admin' | 'manager' | 'worker';

export type WorkerPermission =
  | 'view_assigned_orders'
  | 'update_production_status'
  | 'print_packing_slips'
  | 'view_work_history'
  | 'manage_inventory'
  | 'assign_orders'
  | 'override_production_stage'
  | 'view_operational_reports';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  role: UserRole;
  departmentId?: string;
  departmentName?: string;
  permissions: WorkerPermission[];
  active: boolean;
  employeeCode?: string;
  isDemo?: boolean;
  mustChangePassword?: boolean;
  joinedAt?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface CatalogueEnquiry {
  id: string;
  productId: string;
  productName: string;
  customerName: string;
  phone: string;
  email?: string;
  message: string;
  preferredSize?: string;
  quantity?: number;
  status: 'New' | 'Contacted' | 'Converted' | 'Closed';
  createdAt: string;
}

export type CustomerCategory = 'Retailer' | 'Wholesaler' | 'Distributor' | 'Other';

export interface Customer {
  id: string;
  name: string;
  businessName?: string;
  phone: string;
  email?: string;
  address: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  category: CustomerCategory;
  totalOrders: number;
  totalPurchaseValue: number;
  totalPaid: number;
  outstandingBalance: number;
  lastOrderDate?: string;
  notes?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ProductCategory {
  id: string;
  name: string;
  description?: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
}

export interface MattressSizeOption {
  label: string;
  length: number;
  breadth: number;
  height: number;
  unit: 'inches' | 'cm';
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  description: string;
  specifications: string;
  qualities: string[];
  availableSizes: MattressSizeOption[];
  availableColours: string[];
  retailPrice: number;
  wholesalePrice: number;
  estimatedCostPrice?: number;
  gstRate: number;
  imageUrls: string[];
  available: boolean;
  archived: boolean;
  publishedToCatalogue: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type OrderPriority = 'Normal' | 'Semi-Urgent' | 'Urgent';

export type OrderStatus =
  | 'Open'
  | 'In Production'
  | 'On Hold'
  | 'Completed'
  | 'Dispatched'
  | 'Cancelled';

export type ProductionStage =
  | 'Pending Acceptance'
  | 'Accepted'
  | 'Cutting'
  | 'Cutting Completed'
  | 'Stitching'
  | 'Stitching Completed'
  | 'Packing'
  | 'Packing Completed'
  | 'Quality Checked'
  | 'Ready for Dispatch'
  | 'Dispatched';

export type PaymentStatus = 'Unpaid' | 'Partial' | 'Paid' | 'Refunded';
export type PaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Card' | 'Credit';
export type DeliveryMethod = 'Porter' | 'Self Pickup';

export interface OrderItem {
  id: string;
  orderId?: string;
  productId: string;
  productName: string;
  length: number;
  breadth: number;
  height: number;
  sizeUnit: 'inches' | 'cm';
  quality: string;
  colour: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  estimatedUnitCost?: number;
  privateLabel: boolean;
  privateLabelName?: string;
  specialInstructions?: string;
  additionalSpecs?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerBusinessName?: string;
  customerPhone: string;
  customerCategory: CustomerCategory;
  customerGstin?: string;
  items: OrderItem[];
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  amountPaid: number;
  refundedTotal: number;
  balanceDue: number;
  orderDate: string;
  expectedDeliveryDate: string;
  priority: OrderPriority;
  onHold: boolean;
  holdReason?: string;
  orderStatus: OrderStatus;
  productionStage: ProductionStage;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod;
  deliveryMethod: DeliveryMethod;
  deliveryAddress: string;
  notes?: string;
  assignedDepartmentId?: string;
  assignedDepartmentName?: string;
  assignedWorkerIds: string[];
  assignedWorkerNames: string[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  dispatchedAt?: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  stageOrder: number;
  isDefault: boolean;
  active: boolean;
  createdAt: string;
}

export interface OrderAssignment {
  id: string;
  orderId: string;
  orderNumber: string;
  departmentId: string;
  departmentName: string;
  workerId: string;
  workerName: string;
  priority: OrderPriority;
  status: 'Assigned' | 'Accepted' | 'In Progress' | 'Completed' | 'Reassigned';
  assignedBy: string;
  assignedByName: string;
  assignedAt: string;
  acceptedAt?: string;
  completedAt?: string;
}

export interface ProductionTask {
  id: string;
  orderId: string;
  orderNumber: string;
  departmentId: string;
  departmentName: string;
  assignedWorkerId: string;
  assignedWorkerName: string;
  stage: ProductionStage;
  priority: OrderPriority;
  expectedDeliveryDate: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface ProductionHistoryEntry {
  id: string;
  orderId: string;
  orderNumber: string;
  fromStage?: ProductionStage;
  toStage: ProductionStage;
  departmentId?: string;
  departmentName?: string;
  performedBy: string;
  performedByName: string;
  performedByRole: UserRole;
  overrideUsed: boolean;
  notes?: string;
  timestamp: string;
}

export interface PaymentRecord {
  id: string;
  paymentNumber: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  amount: number;
  type: 'payment' | 'refund';
  method: PaymentMethod;
  referenceNumber?: string;
  idempotencyKey: string;
  receiptId?: string;
  receiptNumber?: string;
  notes?: string;
  recordedBy: string;
  recordedByName: string;
  paymentDate: string;
  createdAt: string;
}

export type DocumentType = 'payment_receipt' | 'order_confirmation' | 'packing_slip';

export interface DocumentReceipt {
  id: string;
  documentNumber: string;
  documentType: DocumentType;
  orderId: string;
  orderNumber: string;
  paymentId?: string;
  customerId: string;
  customerName: string;
  amount?: number;
  generatedBy: string;
  generatedByName: string;
  generatedAt: string;
  storagePath?: string;
}

export type InventoryCategory =
  | 'Foam'
  | 'Fabric'
  | 'Accessories'
  | 'Packaging Material'
  | 'Packaging Materials'
  | 'Other Raw Materials';

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  currentStock: number;
  minimumStock: number;
  unitCost: number;
  supplierId?: string;
  supplierName?: string;
  location?: string;
  active: boolean;
  updatedAt: string;
  createdAt: string;
}

export type InventoryTransactionType = 'purchase' | 'consumption' | 'adjustment';

export interface InventoryTransaction {
  id: string;
  itemId: string;
  itemName: string;
  type: InventoryTransactionType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  unitCost?: number;
  totalCost?: number;
  idempotencyKey?: string;
  orderId?: string;
  orderNumber?: string;
  supplierId?: string;
  supplierName?: string;
  notes?: string;
  performedBy: string;
  performedByName: string;
  timestamp: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson?: string;
  phone: string;
  email?: string;
  address?: string;
  gstin?: string;
  categories: InventoryCategory[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseRecord {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  itemId: string;
  itemName: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  invoiceNumber?: string;
  purchaseDate: string;
  recordedBy: string;
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  category: string;
  description: string;
  amount: number;
  expenseDate: string;
  orderId?: string;
  recordedBy: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  entityType: 'order' | 'payment' | 'customer' | 'product' | 'worker' | 'inventory' | 'settings';
  entityId: string;
  action: string;
  description: string;
  performedBy: string;
  performedByName: string;
  performedByRole: UserRole;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  title: string;
  body: string;
  type: 'order_assigned' | 'stage_updated' | 'urgent_order' | 'low_stock' | 'payment_received';
  entityId?: string;
  read: boolean;
  createdAt: string;
}

export interface BusinessSettings {
  id: string;
  businessName: string;
  legalName?: string;
  tagline?: string;
  logoUrl?: string;
  address: string;
  phone: string;
  email: string;
  gstin?: string;
  gstEnabled: boolean;
  defaultGstRate: number;
  currencyCode: string;
  currencySymbol: string;
  orderPrefix: string;
  paymentReceiptPrefix: string;
  orderConfirmationPrefix: string;
  packingSlipPrefix: string;
  termsAndConditions?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface FinancialSummary {
  grossSales: number;
  discounts: number;
  taxes: number;
  netOrderValue: number;
  paymentsCollected: number;
  refunds: number;
  netCollectedRevenue: number;
  outstandingBalances: number;
  estimatedCosts: number | null;
  actualExpenses: number | null;
  profit: number | null;
}
