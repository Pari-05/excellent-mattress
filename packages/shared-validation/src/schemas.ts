import { z } from 'zod';

export const customerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required'),
  businessName: z.string().trim().optional(),
  phone: z
    .string()
    .trim()
    .min(7, 'Valid phone number is required')
    .max(20, 'Phone number is too long'),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  address: z.string().trim().min(3, 'Address is required'),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  pincode: z.string().trim().optional(),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .optional()
    .or(z.literal('')),
  category: z.enum(['Retailer', 'Wholesaler', 'Distributor', 'Other']),
  notes: z.string().trim().optional(),
});

export const orderItemSchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1, 'Product is required'),
  productName: z.string().trim().min(1, 'Product name is required'),
  length: z.number().positive('Length must be > 0'),
  breadth: z.number().positive('Breadth must be > 0'),
  height: z.number().positive('Height must be > 0'),
  sizeUnit: z.enum(['inches', 'cm']).default('inches'),
  quality: z.string().trim().min(1, 'Quality is required'),
  colour: z.string().trim().min(1, 'Colour is required'),
  quantity: z.number().int().positive('Quantity must be at least 1'),
  unitPrice: z.number().nonnegative('Unit price cannot be negative'),
  discountAmount: z.number().nonnegative('Discount cannot be negative').default(0),
  taxRate: z.number().min(0).max(100).default(0),
  estimatedUnitCost: z.number().nonnegative().optional(),
  privateLabel: z.boolean().default(false),
  privateLabelName: z.string().trim().optional(),
  specialInstructions: z.string().trim().optional(),
  additionalSpecs: z.string().trim().optional(),
});

export const createOrderSchema = z.object({
  customerId: z.string().min(1, 'Customer is required'),
  items: z.array(orderItemSchema).min(1, 'At least one mattress item is required'),
  orderDate: z.string().min(1, 'Order date is required'),
  expectedDeliveryDate: z.string().min(1, 'Expected delivery date is required'),
  priority: z.enum(['Normal', 'Semi-Urgent', 'Urgent']),
  onHold: z.boolean().default(false),
  holdReason: z.string().trim().optional(),
  deliveryMethod: z.enum(['Porter', 'Self Pickup']),
  deliveryAddress: z.string().trim().min(3, 'Delivery address is required'),
  paymentMethod: z.enum(['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Credit']).optional(),
  advancePayment: z.number().nonnegative().default(0),
  assignedDepartmentId: z.string().optional(),
  assignedWorkerIds: z.array(z.string()).default([]),
  notes: z.string().trim().optional(),
});

export const productSchema = z.object({
  sku: z.string().trim().min(2, 'SKU is required'),
  name: z.string().trim().min(2, 'Product name is required'),
  categoryId: z.string().min(1, 'Category is required'),
  categoryName: z.string().min(1),
  description: z.string().trim().min(3, 'Description is required'),
  specifications: z.string().trim().default(''),
  qualities: z.array(z.string().trim().min(1)).min(1, 'Select at least one quality'),
  availableColours: z.array(z.string().trim().min(1)).min(1, 'Select at least one colour'),
  retailPrice: z.number().nonnegative('Retail price must be >= 0'),
  wholesalePrice: z.number().nonnegative('Wholesale price must be >= 0'),
  estimatedCostPrice: z.number().nonnegative().optional(),
  gstRate: z.number().min(0).max(100).default(18),
  available: z.boolean().default(true),
  publishedToCatalogue: z.boolean().default(true),
});

export const paymentSchema = z.object({
  orderId: z.string().min(1, 'Order is required'),
  amount: z.number().positive('Payment amount must be greater than zero'),
  type: z.enum(['payment', 'refund']).default('payment'),
  method: z.enum(['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Credit']),
  referenceNumber: z.string().trim().optional(),
  paymentDate: z.string().min(1, 'Payment date is required'),
  notes: z.string().trim().optional(),
});

export const inventoryItemSchema = z.object({
  sku: z.string().trim().min(2, 'SKU is required'),
  name: z.string().trim().min(2, 'Item name is required'),
  category: z.enum(['Foam', 'Fabric', 'Accessories', 'Packaging Material', 'Other Raw Materials']),
  unit: z.string().trim().min(1, 'Unit is required'),
  currentStock: z.number().nonnegative('Stock cannot be negative'),
  minimumStock: z.number().nonnegative('Minimum stock cannot be negative'),
  unitCost: z.number().nonnegative('Unit cost cannot be negative'),
  supplierId: z.string().optional(),
  location: z.string().trim().optional(),
});

export const workerCreateSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  displayName: z.string().trim().min(2, 'Full name is required'),
  phone: z.string().trim().optional(),
  role: z.enum(['admin', 'manager', 'worker']),
  departmentId: z.string().optional(),
  employeeCode: z.string().trim().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').optional(),
});
