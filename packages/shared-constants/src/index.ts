import type {
  CustomerCategory,
  Department,
  InventoryCategory,
  MattressSizeOption,
  OrderPriority,
  OrderStatus,
  PaymentMethod,
  ProductionStage,
  WorkerPermission,
} from '@mms/shared-types';

export const DEFAULT_DEPARTMENTS: Omit<Department, 'createdAt'>[] = [
  { id: 'dept-cutting', name: 'Cutting', code: 'CUT', stageOrder: 1, isDefault: true, active: true },
  { id: 'dept-stitching', name: 'Stitching', code: 'STI', stageOrder: 2, isDefault: true, active: true },
  { id: 'dept-packing', name: 'Packing', code: 'PCK', stageOrder: 3, isDefault: true, active: true },
  { id: 'dept-qc', name: 'Quality Control', code: 'QC', stageOrder: 4, isDefault: true, active: true },
  { id: 'dept-dispatch', name: 'Dispatch', code: 'DSP', stageOrder: 5, isDefault: true, active: true },
];

export const PRODUCTION_STAGE_SEQUENCE: ProductionStage[] = [
  'Pending Acceptance',
  'Accepted',
  'Cutting',
  'Cutting Completed',
  'Stitching',
  'Stitching Completed',
  'Packing',
  'Packing Completed',
  'Quality Checked',
  'Ready for Dispatch',
  'Dispatched',
];

export const STAGE_ALLOWED_NEXT: Record<ProductionStage, ProductionStage[]> = {
  'Pending Acceptance': ['Accepted'],
  Accepted: ['Cutting'],
  Cutting: ['Cutting Completed'],
  'Cutting Completed': ['Stitching'],
  Stitching: ['Stitching Completed'],
  'Stitching Completed': ['Packing'],
  Packing: ['Packing Completed'],
  'Packing Completed': ['Quality Checked'],
  'Quality Checked': ['Ready for Dispatch'],
  'Ready for Dispatch': ['Dispatched'],
  Dispatched: [],
};

export const STAGE_REQUIRED_DEPARTMENT: Record<ProductionStage, string | null> = {
  'Pending Acceptance': null,
  Accepted: null,
  Cutting: 'Cutting',
  'Cutting Completed': 'Cutting',
  Stitching: 'Stitching',
  'Stitching Completed': 'Stitching',
  Packing: 'Packing',
  'Packing Completed': 'Packing',
  'Quality Checked': 'Quality Control',
  'Ready for Dispatch': 'Dispatch',
  Dispatched: 'Dispatch',
};

export const DEFAULT_WORKER_PERMISSIONS: WorkerPermission[] = [
  'view_assigned_orders',
  'update_production_status',
  'print_packing_slips',
  'view_work_history',
];

export const ALL_WORKER_PERMISSIONS: { key: WorkerPermission; label: string; description: string }[] = [
  { key: 'view_assigned_orders', label: 'View Assigned Orders', description: 'Access orders assigned to worker or department' },
  { key: 'update_production_status', label: 'Update Production Status', description: 'Advance assigned orders through department stages' },
  { key: 'print_packing_slips', label: 'Print Packing Slips', description: 'View and print A5 factory packing slips' },
  { key: 'view_work_history', label: 'View Work History', description: 'Inspect completed production tasks' },
  { key: 'manage_inventory', label: 'Manage Inventory', description: 'Record raw material consumption and stock adjustments' },
  { key: 'assign_orders', label: 'Assign Orders', description: 'Assign or reassign production orders to workers' },
  { key: 'override_production_stage', label: 'Override Production Stage', description: 'Skip or revert production stages when authorized' },
  { key: 'view_operational_reports', label: 'View Operational Reports', description: 'Access non-financial production and output reports' },
];

export const CUSTOMER_CATEGORIES: CustomerCategory[] = [
  'Retailer',
  'Wholesaler',
  'Distributor',
  'Other',
];

export const ORDER_PRIORITIES: OrderPriority[] = ['Normal', 'Semi-Urgent', 'Urgent'];

export const ORDER_STATUSES: OrderStatus[] = [
  'Open',
  'In Production',
  'On Hold',
  'Completed',
  'Dispatched',
  'Cancelled',
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Cheque',
  'Card',
  'Credit',
];

export const INVENTORY_CATEGORIES: InventoryCategory[] = [
  'Foam',
  'Fabric',
  'Accessories',
  'Packaging Material',
  'Other Raw Materials',
];

export const STANDARD_MATTRESS_SIZES: MattressSizeOption[] = [
  { label: 'Single (72x36x6)', length: 72, breadth: 36, height: 6, unit: 'inches' },
  { label: 'Single XL (75x36x6)', length: 75, breadth: 36, height: 6, unit: 'inches' },
  { label: 'Double (72x48x6)', length: 72, breadth: 48, height: 6, unit: 'inches' },
  { label: 'Queen (75x60x6)', length: 75, breadth: 60, height: 6, unit: 'inches' },
  { label: 'Queen 8" (78x60x8)', length: 78, breadth: 60, height: 8, unit: 'inches' },
  { label: 'King (78x72x8)', length: 78, breadth: 72, height: 8, unit: 'inches' },
];

export const DEFAULT_QUALITIES = [
  'Orthopedic',
  'Memory Foam',
  'HR Foam',
  'Bonded Foam',
  'Pocket Spring',
  'Bonnell Spring',
  'Coir + Foam',
  'Natural Latex',
];

export const DEFAULT_COLOURS = [
  'Ivory White',
  'Charcoal Grey',
  'Navy Blue',
  'Maroon',
  'Beige',
  'Quilted Cream',
];

export const DESIGN_TOKENS = {
  colors: {
    background: '#F5F7FB',
    surface: '#FFFFFF',
    surfaceMuted: '#EEF2F8',
    border: '#E2E8F0',
    textPrimary: '#172554',
    textSecondary: '#475569',
    textMuted: '#64748B',
    accent: '#2454D6',
    accentSoft: '#EFF4FF',
    success: '#059669',
    successSoft: '#ECFDF5',
    warning: '#D97706',
    warningSoft: '#FFFBEB',
    danger: '#DC2626',
    dangerSoft: '#FEF2F2',
  },
} as const;
