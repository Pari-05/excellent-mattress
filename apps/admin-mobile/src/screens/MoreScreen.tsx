import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Share,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Boxes,
  ChevronRight,
  FileText,
  Globe,
  Package,
  Plus,
  Printer,
  Settings as SettingsIcon,
  Share2,
  Users,
  X,
} from 'lucide-react-native';
import { doc, updateDoc } from 'firebase/firestore';
import {
  generateDocumentTransaction,
  recordInventoryMovementTransaction,
} from '@mms/shared-firebase';
import type {
  BusinessSettings,
  Customer,
  DocumentType,
  ExpenseRecord,
  InventoryItem,
  Order,
  PaymentRecord,
  Product,
  ProductCategory,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { printOrShareDocument } from '@/lib/documents';
import { CustomersScreen } from '@/screens/CustomersScreen';
import { ProductsScreen } from '@/screens/ProductsScreen';
import {
  ReportsScreen,
  SettingsScreen,
} from '@/screens/ReportsSettingsScreen';

type MoreModule =
  | 'menu'
  | 'customers'
  | 'products'
  | 'inventory'
  | 'catalogue'
  | 'analytics'
  | 'documents'
  | 'settings';

export function MoreScreen({
  profile,
  orders,
  customers,
  products,
  categories,
  payments,
  expenses,
  inventory,
  settings,
}: {
  profile: UserProfile;
  orders: Order[];
  customers: Customer[];
  products: Product[];
  categories: ProductCategory[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  inventory: InventoryItem[];
  settings: BusinessSettings | null;
}) {
  const [activeModule, setActiveModule] = useState<MoreModule>('menu');

  // Inventory movement modal
  const [moveItem, setMoveItem] = useState<InventoryItem | null>(null);
  const [moveType, setMoveType] = useState<'purchase' | 'consumption'>(
    'purchase'
  );
  const [moveQty, setMoveQty] = useState('1');
  const [moveNotes, setMoveNotes] = useState('');
  const [moveBusy, setMoveBusy] = useState(false);

  const lowStockCount = useMemo(
    () => inventory.filter((i) => i.currentStock <= i.minimumStock).length,
    [inventory]
  );

  const publishedCount = useMemo(
    () => products.filter((p) => p.publishedToCatalogue).length,
    [products]
  );

  const catalogueUrl =
    process.env.EXPO_PUBLIC_CATALOGUE_BASE_URL ||
    'https://excellent-671a0.web.app/#/catalogue';

  const handleInventoryMove = async () => {
    if (!moveItem || !db) return;
    const qty = Number(moveQty);
    if (!qty || qty <= 0) {
      Alert.alert('Invalid Quantity', 'Enter a positive number.');
      return;
    }
    setMoveBusy(true);
    try {
      await recordInventoryMovementTransaction({
        db,
        actor: profile,
        itemId: moveItem.id,
        type: moveType,
        quantityDelta: moveType === 'purchase' ? qty : -qty,
        notes: moveNotes.trim() || undefined,
        idempotencyKey: `mob_inv_${moveItem.id}_${Date.now()}`,
      });
      setMoveItem(null);
      setMoveQty('1');
      setMoveNotes('');
      Alert.alert('Stock Updated', 'Inventory balance updated in real time.');
    } catch (err: unknown) {
      Alert.alert(
        'Stock Update Failed',
        err instanceof Error ? err.message : 'Could not update inventory.'
      );
    } finally {
      setMoveBusy(false);
    }
  };

  const togglePublish = async (prod: Product) => {
    if (!db) return;
    try {
      await updateDoc(doc(db, 'products', prod.id), {
        publishedToCatalogue: !prod.publishedToCatalogue,
        updatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      Alert.alert(
        'Update Failed',
        err instanceof Error ? err.message : 'Could not update product.'
      );
    }
  };

  const handleShareCatalogue = async () => {
    try {
      await Share.share({
        message: `Browse EXCELLENT CREATION Digital Catalogue: ${catalogueUrl}`,
      });
    } catch {
      Alert.alert('Catalogue Link', catalogueUrl);
    }
  };

  const handleDoc = async (
    order: Order,
    docType: DocumentType,
    share: boolean
  ) => {
    if (!settings || !db) return;
    try {
      const receipt = await generateDocumentTransaction({
        db,
        actor: profile,
        orderId: order.id,
        documentType: docType,
      });
      const pay = payments.find((p) => p.orderId === order.id);
      await printOrShareDocument({
        documentType: docType,
        documentNumber: receipt.documentNumber,
        order,
        payment: pay,
        settings,
        share,
      });
    } catch (err: unknown) {
      Alert.alert(
        'Document Error',
        err instanceof Error ? err.message : 'Could not generate document.'
      );
    }
  };

  const renderBackBar = (title: string) => (
    <View className="flex-row items-center border-b border-[#E2E8F0] bg-white px-4 py-3">
      <TouchableOpacity
        onPress={() => setActiveModule('menu')}
        className="mr-3 flex-row items-center gap-1 rounded-lg bg-[#F5F7FB] px-2.5 py-1.5"
      >
        <ArrowLeft size={16} color="#172554" />
        <Text className="text-xs font-bold text-[#172554]">More</Text>
      </TouchableOpacity>
      <Text className="text-base font-bold text-[#172554]">{title}</Text>
    </View>
  );

  if (activeModule === 'customers') {
    return (
      <View className="flex-1 bg-[#F5F7FB]">
        {renderBackBar('Customers')}
        <CustomersScreen customers={customers} settings={settings} />
      </View>
    );
  }

  if (activeModule === 'products') {
    return (
      <View className="flex-1 bg-[#F5F7FB]">
        {renderBackBar('Products')}
        <ProductsScreen
          products={products}
          categories={categories}
          settings={settings}
        />
      </View>
    );
  }

  if (activeModule === 'analytics') {
    return (
      <View className="flex-1 bg-[#F5F7FB]">
        {renderBackBar('Analytics & Reports')}
        <ReportsScreen
          orders={orders}
          payments={payments}
          expenses={expenses}
          settings={settings}
        />
      </View>
    );
  }

  if (activeModule === 'settings') {
    return (
      <View className="flex-1 bg-[#F5F7FB]">
        {renderBackBar('Settings')}
        <SettingsScreen settings={settings} />
      </View>
    );
  }

  if (activeModule === 'inventory') {
    return (
      <View className="flex-1 bg-[#F5F7FB]">
        {renderBackBar('Inventory Management')}
        <ScrollView className="flex-1 px-4 pt-3">
          {lowStockCount > 0 && (
            <View className="mb-3 flex-row items-center gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3">
              <AlertTriangle size={16} color="#D97706" />
              <Text className="text-xs font-bold text-[#92400E]">
                {lowStockCount} item(s) at or below minimum stock level
              </Text>
            </View>
          )}
          {inventory.length === 0 ? (
            <View className="mt-6 items-center rounded-xl border border-[#E2E8F0] bg-white p-6">
              <Text className="text-sm font-bold text-[#172554]">
                No Inventory Items
              </Text>
            </View>
          ) : (
            inventory.map((item) => {
              const isLow = item.currentStock <= item.minimumStock;
              return (
                <View
                  key={item.id}
                  className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
                >
                  <View className="flex-row items-center justify-between">
                    <Text className="text-sm font-bold text-[#172554]">
                      {item.name}
                    </Text>
                    <View
                      className={`rounded px-2 py-0.5 ${
                        isLow ? 'bg-[#FEF2F2]' : 'bg-[#ECFDF5]'
                      }`}
                    >
                      <Text
                        className={`text-[10px] font-bold ${
                          isLow ? 'text-[#DC2626]' : 'text-[#059669]'
                        }`}
                      >
                        {isLow ? 'Low Stock' : 'In Stock'}
                      </Text>
                    </View>
                  </View>
                  <Text className="mt-0.5 text-xs text-[#64748B]">
                    {item.category} • SKU: {item.sku}
                  </Text>
                  <View className="mt-2.5 flex-row items-center justify-between">
                    <Text className="text-base font-bold text-[#2454D6]">
                      {item.currentStock} {item.unit}
                    </Text>
                    <Text className="text-xs text-[#64748B]">
                      Min: {item.minimumStock} {item.unit}
                    </Text>
                  </View>
                  <View className="mt-3 flex-row gap-2">
                    <TouchableOpacity
                      onPress={() => {
                        setMoveItem(item);
                        setMoveType('purchase');
                        setMoveQty('10');
                      }}
                      className="flex-1 flex-row items-center justify-center gap-1 rounded-lg bg-[#2454D6] py-2"
                    >
                      <Plus size={14} color="#FFFFFF" />
                      <Text className="text-xs font-bold text-white">
                        Add Stock
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        setMoveItem(item);
                        setMoveType('consumption');
                        setMoveQty('1');
                      }}
                      className="flex-1 items-center rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] py-2"
                    >
                      <Text className="text-xs font-bold text-[#172554]">
                        Record Consume
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
          <View className="h-8" />
        </ScrollView>

        <Modal
          visible={Boolean(moveItem)}
          transparent
          animationType="slide"
          onRequestClose={() => setMoveItem(null)}
        >
          <View className="flex-1 justify-end bg-black/40">
            <View className="rounded-t-2xl bg-white p-5">
              <View className="flex-row items-center justify-between border-b border-[#E2E8F0] pb-3">
                <Text className="text-base font-bold text-[#172554]">
                  {moveType === 'purchase' ? 'Add Stock' : 'Record Consumption'} -{' '}
                  {moveItem?.name}
                </Text>
                <TouchableOpacity onPress={() => setMoveItem(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>
              <Text className="mt-3 text-xs font-semibold text-[#64748B]">
                Quantity ({moveItem?.unit})
              </Text>
              <TextInput
                value={moveQty}
                onChangeText={setMoveQty}
                keyboardType="numeric"
                className="mt-1 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2.5 text-sm font-bold text-[#172554]"
              />
              <TextInput
                value={moveNotes}
                onChangeText={setMoveNotes}
                placeholder="Reference / Notes (optional)"
                className="mt-2.5 rounded-lg border border-[#E2E8F0] bg-[#F5F7FB] px-3 py-2.5 text-xs text-[#172554]"
              />
              <TouchableOpacity
                disabled={moveBusy}
                onPress={handleInventoryMove}
                className="mt-4 items-center rounded-xl bg-[#2454D6] py-3.5"
              >
                <Text className="text-sm font-bold text-white">
                  {moveBusy ? 'Saving...' : 'Confirm Movement'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  if (activeModule === 'catalogue') {
    return (
      <View className="flex-1 bg-[#F5F7FB]">
        {renderBackBar('Digital Catalogue')}
        <ScrollView className="flex-1 px-4 pt-3">
          <View className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
            <Text className="text-sm font-bold text-[#172554]">
              Public Catalogue Link
            </Text>
            <Text className="mt-1 text-xs text-[#64748B]">
              {publishedCount} of {products.length} products published publicly
              (internal costs hidden).
            </Text>
            <TouchableOpacity
              onPress={handleShareCatalogue}
              className="mt-3 flex-row items-center justify-center gap-2 rounded-lg bg-[#2454D6] py-2.5"
            >
              <Share2 size={15} color="#FFFFFF" />
              <Text className="text-xs font-bold text-white">
                Share Public Catalogue Link
              </Text>
            </TouchableOpacity>
          </View>

          {products.map((prod) => (
            <View
              key={prod.id}
              className="mb-2.5 flex-row items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-3.5"
            >
              <View className="flex-1 pr-3">
                <Text className="text-sm font-bold text-[#172554]">
                  {prod.name}
                </Text>
                <Text className="text-xs text-[#64748B]">
                  {prod.categoryName} • {prod.qualities.join(', ')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => togglePublish(prod)}
                className={`rounded-lg px-3 py-1.5 ${
                  prod.publishedToCatalogue ? 'bg-[#ECFDF5]' : 'bg-[#F1F5F9]'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    prod.publishedToCatalogue
                      ? 'text-[#059669]'
                      : 'text-[#64748B]'
                  }`}
                >
                  {prod.publishedToCatalogue ? 'Published' : 'Hidden'}
                </Text>
              </TouchableOpacity>
            </View>
          ))}
          <View className="h-8" />
        </ScrollView>
      </View>
    );
  }

  if (activeModule === 'documents') {
    return (
      <View className="flex-1 bg-[#F5F7FB]">
        {renderBackBar('Receipt & Document Centre')}
        <ScrollView className="flex-1 px-4 pt-3">
          {orders.slice(0, 20).map((o) => (
            <View
              key={o.id}
              className="mb-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
            >
              <View className="flex-row justify-between">
                <Text className="text-sm font-bold text-[#2454D6]">
                  {o.orderNumber}
                </Text>
                <Text className="text-xs text-[#64748B]">{o.orderDate}</Text>
              </View>
              <Text className="mt-1 text-sm font-semibold text-[#172554]">
                {o.customerBusinessName || o.customerName}
              </Text>
              <View className="mt-3 flex-row gap-2">
                <TouchableOpacity
                  onPress={() => handleDoc(o, 'order_confirmation', false)}
                  className="flex-1 flex-row items-center justify-center gap-1 rounded-lg border border-[#E2E8F0] py-2"
                >
                  <Printer size={13} color="#172554" />
                  <Text className="text-[11px] font-semibold text-[#172554]">
                    Confirmation
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleDoc(o, 'packing_slip', false)}
                  className="flex-1 flex-row items-center justify-center gap-1 rounded-lg border border-[#E2E8F0] py-2"
                >
                  <Printer size={13} color="#172554" />
                  <Text className="text-[11px] font-semibold text-[#172554]">
                    A5 Slip
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleDoc(o, 'payment_receipt', true)}
                  className="flex-1 flex-row items-center justify-center gap-1 rounded-lg bg-[#2454D6] py-2"
                >
                  <Share2 size={13} color="#FFFFFF" />
                  <Text className="text-[11px] font-bold text-white">
                    Receipt
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
          <View className="h-8" />
        </ScrollView>
      </View>
    );
  }

  const menuItems: {
    key: MoreModule;
    title: string;
    sub: string;
    icon: typeof Users;
    badge?: string;
  }[] = [
    {
      key: 'customers',
      title: 'Customers',
      sub: `${customers.length} retail & wholesale accounts`,
      icon: Users,
    },
    {
      key: 'products',
      title: 'Products',
      sub: `${products.length} mattresses & protectors`,
      icon: Package,
    },
    {
      key: 'inventory',
      title: 'Inventory',
      sub: `${inventory.length} raw materials tracked`,
      icon: Boxes,
      badge: lowStockCount > 0 ? `${lowStockCount} Low` : undefined,
    },
    {
      key: 'catalogue',
      title: 'Digital Catalogue',
      sub: `${publishedCount} published for sharing`,
      icon: Globe,
    },
    {
      key: 'analytics',
      title: 'Analytics & Reports',
      sub: 'Sales, financial & operational metrics',
      icon: BarChart3,
    },
    {
      key: 'documents',
      title: 'Receipt & Document Centre',
      sub: 'Payment receipts, confirmations & A5 slips',
      icon: FileText,
    },
    {
      key: 'settings',
      title: 'Settings',
      sub: 'Business profile, GST & sign out',
      icon: SettingsIcon,
    },
  ];

  return (
    <ScrollView className="flex-1 bg-[#F5F7FB] px-4 pt-3">
      <View className="rounded-xl border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
        {menuItems.map((item) => {
          const Icon = item.icon;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setActiveModule(item.key)}
              className="flex-row items-center justify-between p-4"
            >
              <View className="flex-1 flex-row items-center gap-3">
                <View className="h-10 w-10 items-center justify-center rounded-lg bg-[#EFF4FF]">
                  <Icon size={18} color="#2454D6" />
                </View>
                <View className="flex-1 pr-2">
                  <Text className="text-sm font-bold text-[#172554]">
                    {item.title}
                  </Text>
                  <Text className="text-xs text-[#64748B]" numberOfLines={1}>
                    {item.sub}
                  </Text>
                </View>
              </View>
              <View className="flex-row items-center gap-2">
                {item.badge && (
                  <View className="rounded-full bg-[#FEF2F2] px-2 py-0.5">
                    <Text className="text-[10px] font-bold text-[#DC2626]">
                      {item.badge}
                    </Text>
                  </View>
                )}
                <ChevronRight size={16} color="#94A3B8" />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <View className="h-8" />
    </ScrollView>
  );
}
