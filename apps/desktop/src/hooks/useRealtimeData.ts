import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  seedDefaultDepartmentsIfEmpty,
  seedDemoDepartmentWorkers,
  seedStarterCustomersIfMissing,
  seedStarterInventoryIfMissing,
  seedStarterOrdersAndReceiptsIfMissing,
  seedStarterProductsIfMissing,
} from '@mms/shared-firebase';
import type {
  BusinessSettings,
  CatalogueEnquiry,
  Customer,
  Department,
  DocumentReceipt,
  ExpenseRecord,
  InventoryItem,
  InventoryTransaction,
  NotificationItem,
  Order,
  PaymentRecord,
  Product,
  ProductCategory,
  ProductionHistoryEntry,
  Supplier,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';

export interface RealtimeStore {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  categories: ProductCategory[];
  workers: UserProfile[];
  departments: Department[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  inventory: InventoryItem[];
  inventoryTransactions: InventoryTransaction[];
  suppliers: Supplier[];
  productionHistory: ProductionHistoryEntry[];
  receipts: DocumentReceipt[];
  enquiries: CatalogueEnquiry[];
  notifications: NotificationItem[];
  settings: BusinessSettings | null;
  loading: boolean;
}

export function useRealtimeData(profile: UserProfile | null): RealtimeStore {
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [workers, setWorkers] = useState<UserProfile[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [inventoryTransactions, setInventoryTransactions] = useState<InventoryTransaction[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [productionHistory, setProductionHistory] = useState<ProductionHistoryEntry[]>([]);
  const [receipts, setReceipts] = useState<DocumentReceipt[]>([]);
  const [enquiries, setEnquiries] = useState<CatalogueEnquiry[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!db || !profile) {
      setLoading(false);
      return;
    }

    const unsubs: Unsubscribe[] = [];
    const isAdmin = profile.role === 'admin';
    const isAdminOrManager = isAdmin || profile.role === 'manager';

    if (isAdmin) {
      const firestore = db;
      seedDefaultDepartmentsIfEmpty(firestore)
        .then(() => seedDemoDepartmentWorkers(firestore, profile, []))
        .catch(() => undefined);
      seedStarterProductsIfMissing(firestore, profile).catch(() => undefined);
      seedStarterCustomersIfMissing(firestore, profile).catch(() => undefined);
      seedStarterInventoryIfMissing(firestore, profile).catch(() => undefined);
      seedStarterOrdersAndReceiptsIfMissing(firestore, profile).catch(() => undefined);
    }

    // Orders: Admins/Managers see all; Workers see only assigned orders
    const ordersQuery = isAdminOrManager
      ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'orders'),
          where('assignedWorkerIds', 'array-contains', profile.uid),
          orderBy('createdAt', 'desc')
        );

    unsubs.push(
      onSnapshot(ordersQuery, (snap) => {
        setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })));
        setLoading(false);
      })
    );

    unsubs.push(
      onSnapshot(query(collection(db, 'departments'), orderBy('stageOrder', 'asc')), (snap) => {
        setDepartments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Department, 'id'>) })));
      })
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'productionHistory'), orderBy('timestamp', 'desc')),
        (snap) => {
          setProductionHistory(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductionHistoryEntry, 'id'>) }))
          );
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'notifications'),
          where('recipientUid', '==', profile.uid),
          orderBy('createdAt', 'desc')
        ),
        (snap) => {
          setNotifications(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
          );
        }
      )
    );

    if (isAdminOrManager) {
      unsubs.push(
        onSnapshot(query(collection(db, 'customers'), orderBy('name', 'asc')), (snap) => {
          setCustomers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) })));
        })
      );

      unsubs.push(
        onSnapshot(query(collection(db, 'products'), orderBy('name', 'asc')), (snap) => {
          setProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
        })
      );

      unsubs.push(
        onSnapshot(query(collection(db, 'productCategories'), orderBy('sortOrder', 'asc')), (snap) => {
          setCategories(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductCategory, 'id'>) }))
          );
        })
      );

      unsubs.push(
        onSnapshot(query(collection(db, 'users'), orderBy('displayName', 'asc')), (snap) => {
          setWorkers(snap.docs.map((d) => d.data() as UserProfile));
        })
      );

      unsubs.push(
        onSnapshot(doc(db, 'businessSettings', 'default'), (snap) => {
          setSettings(snap.exists() ? (snap.data() as BusinessSettings) : null);
        })
      );
    }

    if (isAdmin) {
      unsubs.push(
        onSnapshot(query(collection(db, 'payments'), orderBy('createdAt', 'desc')), (snap) => {
          setPayments(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))
          );
        })
      );

      unsubs.push(
        onSnapshot(query(collection(db, 'expenses'), orderBy('expenseDate', 'desc')), (snap) => {
          setExpenses(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
          );
        })
      );

      unsubs.push(
        onSnapshot(query(collection(db, 'catalogueEnquiries'), orderBy('createdAt', 'desc')), (snap) => {
          setEnquiries(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CatalogueEnquiry, 'id'>) }))
          );
        })
      );

      unsubs.push(
        onSnapshot(query(collection(db, 'receipts'), orderBy('generatedAt', 'desc')), (snap) => {
          setReceipts(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DocumentReceipt, 'id'>) }))
          );
        })
      );
    }

    if (isAdminOrManager || profile.permissions.includes('manage_inventory')) {
      unsubs.push(
        onSnapshot(query(collection(db, 'inventory'), orderBy('name', 'asc')), (snap) => {
          setInventory(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryItem, 'id'>) }))
          );
        })
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'inventoryTransactions'), orderBy('timestamp', 'desc')),
          (snap) => {
            setInventoryTransactions(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<InventoryTransaction, 'id'>),
              }))
            );
          }
        )
      );

      unsubs.push(
        onSnapshot(query(collection(db, 'suppliers'), orderBy('name', 'asc')), (snap) => {
          setSuppliers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Supplier, 'id'>) })));
        })
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [profile]);

  return {
    orders,
    customers,
    products,
    categories,
    workers,
    departments,
    payments,
    expenses,
    inventory,
    inventoryTransactions,
    suppliers,
    productionHistory,
    receipts,
    enquiries,
    notifications,
    settings,
    loading,
  };
}
