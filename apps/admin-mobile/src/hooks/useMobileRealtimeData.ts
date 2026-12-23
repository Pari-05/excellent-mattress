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
  Customer,
  Department,
  ExpenseRecord,
  InventoryItem,
  InventoryTransaction,
  Order,
  PaymentRecord,
  Product,
  ProductCategory,
  ProductionHistoryEntry,
  Supplier,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';

export function useMobileRealtimeData(profile: UserProfile | null) {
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
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db || !profile) {
      setLoading(false);
      return;
    }

    const isAdminOrManager = profile.role === 'admin' || profile.role === 'manager';

    if (profile.role === 'admin') {
      const firestore = db;
      seedDefaultDepartmentsIfEmpty(firestore)
        .then(() => seedDemoDepartmentWorkers(firestore, profile, []))
        .catch(() => undefined);
      seedStarterProductsIfMissing(firestore, profile).catch(() => undefined);
      seedStarterCustomersIfMissing(firestore, profile).catch(() => undefined);
      seedStarterInventoryIfMissing(firestore, profile).catch(() => undefined);
      seedStarterOrdersAndReceiptsIfMissing(firestore, profile).catch(() => undefined);
    }

    const ordersQuery = isAdminOrManager
      ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'orders'),
          where('assignedWorkerIds', 'array-contains', profile.uid),
          orderBy('createdAt', 'desc')
        );

    const unsubs: Unsubscribe[] = [
      onSnapshot(ordersQuery, (s) => {
        setOrders(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })));
        setLoading(false);
      }),
      onSnapshot(query(collection(db, 'departments'), orderBy('stageOrder', 'asc')), (s) => {
        setDepartments(
          s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Department, 'id'>) }))
        );
      }),
      onSnapshot(query(collection(db, 'productionHistory'), orderBy('timestamp', 'desc')), (s) => {
        setProductionHistory(
          s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductionHistoryEntry, 'id'>) }))
        );
      }),
    ];

    if (isAdminOrManager) {
      unsubs.push(
        onSnapshot(query(collection(db, 'customers'), orderBy('name', 'asc')), (s) => {
          setCustomers(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) })));
        }),
        onSnapshot(query(collection(db, 'products'), orderBy('name', 'asc')), (s) => {
          setProducts(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
        }),
        onSnapshot(query(collection(db, 'productCategories'), orderBy('sortOrder', 'asc')), (s) => {
          setCategories(
            s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductCategory, 'id'>) }))
          );
        }),
        onSnapshot(query(collection(db, 'users'), orderBy('displayName', 'asc')), (s) => {
          setWorkers(s.docs.map((d) => d.data() as UserProfile));
        }),
        onSnapshot(query(collection(db, 'payments'), orderBy('createdAt', 'desc')), (s) => {
          setPayments(
            s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))
          );
        }),
        onSnapshot(query(collection(db, 'expenses'), orderBy('expenseDate', 'desc')), (s) => {
          setExpenses(
            s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
          );
        }),
        onSnapshot(query(collection(db, 'inventory'), orderBy('name', 'asc')), (s) => {
          setInventory(
            s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryItem, 'id'>) }))
          );
        }),
        onSnapshot(
          query(collection(db, 'inventoryTransactions'), orderBy('timestamp', 'desc')),
          (s) => {
            setInventoryTransactions(
              s.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<InventoryTransaction, 'id'>),
              }))
            );
          }
        ),
        onSnapshot(query(collection(db, 'suppliers'), orderBy('name', 'asc')), (s) => {
          setSuppliers(
            s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Supplier, 'id'>) }))
          );
        }),
        onSnapshot(doc(db, 'businessSettings', 'default'), (s) => {
          setSettings(s.exists() ? (s.data() as BusinessSettings) : null);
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
    settings,
    loading,
  };
}
