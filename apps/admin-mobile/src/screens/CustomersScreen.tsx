import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { addDoc, collection } from 'firebase/firestore';
import { CUSTOMER_CATEGORIES } from '@mms/shared-constants';
import { customerSchema } from '@mms/shared-validation';
import type { BusinessSettings, Customer, CustomerCategory } from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';

export function CustomersScreen({
  customers,
  settings,
}: {
  customers: Customer[];
  settings: BusinessSettings | null;
}) {
  const { profile } = useAuth();
  const currency = settings?.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    businessName: '',
    phone: '',
    address: '',
    gstin: '',
    category: 'Retailer' as CustomerCategory,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (catFilter !== 'ALL' && c.category !== catFilter) return false;
      if (q) {
        return `${c.name} ${c.businessName || ''} ${c.phone}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [customers, search, catFilter]);

  const handleSave = async () => {
    if (!db || !profile) return;
    const parsed = customerSchema.safeParse(form);
    if (!parsed.success) {
      Alert.alert('Validation Error', parsed.error.issues[0]?.message || 'Check fields');
      return;
    }
    const now = new Date().toISOString();
    await addDoc(collection(db, 'customers'), {
      ...parsed.data,
      totalOrders: 0,
      totalPurchaseValue: 0,
      totalPaid: 0,
      outstandingBalance: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: profile.uid,
    });
    setModalOpen(false);
    setForm({ name: '', businessName: '', phone: '', address: '', gstin: '', category: 'Retailer' });
  };

  return (
    <View className="flex-1 bg-[#F5F7FB] px-4 pt-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-bold text-[#172554]">Customers ({filtered.length})</Text>
        <TouchableOpacity
          onPress={() => setModalOpen(true)}
          className="rounded bg-[#172554] px-3.5 py-2"
        >
          <Text className="text-xs font-semibold text-[#FFFFFF]">+ Add</Text>
        </TouchableOpacity>
      </View>

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search name, business, or phone..."
        className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3 max-h-9">
        {['ALL', ...CUSTOMER_CATEGORIES].map((cat) => (
          <TouchableOpacity
            key={cat}
            onPress={() => setCatFilter(cat)}
            className={`mr-2 rounded-full px-3 py-1.5 ${
              catFilter === cat ? 'bg-blue-700' : 'bg-white border border-slate-200'
            }`}
          >
            <Text className={`text-xs ${catFilter === cat ? 'text-white' : 'text-slate-700'}`}>
              {cat}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView className="mt-3 flex-1">
        {filtered.map((c) => (
          <View key={c.id} className="mb-3 rounded-xl border border-slate-200 bg-white p-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-bold text-slate-900">
                {c.businessName || c.name}
              </Text>
              <Text className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                {c.category}
              </Text>
            </View>
            <Text className="mt-0.5 text-xs text-slate-500">
              {c.name} • {c.phone}
            </Text>
            <View className="mt-2 flex-row justify-between border-t border-slate-100 pt-2">
              <Text className="text-xs text-slate-500">{c.totalOrders} orders</Text>
              <Text className="text-xs font-bold text-red-700">
                Balance: {currency}
                {c.outstandingBalance.toFixed(0)}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide">
        <ScrollView className="flex-1 bg-white p-5">
          <View className="flex-row justify-between border-b border-slate-200 pb-3">
            <Text className="text-lg font-bold text-slate-900">Add Customer</Text>
            <TouchableOpacity onPress={() => setModalOpen(false)}>
              <Text className="text-sm text-slate-500">Cancel</Text>
            </TouchableOpacity>
          </View>
          <View className="mt-4 space-y-3">
            <TextInput
              placeholder="Contact Name *"
              value={form.name}
              onChangeText={(v) => setForm({ ...form, name: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Business Name"
              value={form.businessName}
              onChangeText={(v) => setForm({ ...form, businessName: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Phone *"
              value={form.phone}
              onChangeText={(v) => setForm({ ...form, phone: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Address *"
              value={form.address}
              onChangeText={(v) => setForm({ ...form, address: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="GSTIN (Optional)"
              value={form.gstin}
              onChangeText={(v) => setForm({ ...form, gstin: v.toUpperCase() })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <View className="flex-row flex-wrap gap-2">
              {CUSTOMER_CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setForm({ ...form, category: cat })}
                  className={`rounded-full px-3 py-1.5 ${
                    form.category === cat ? 'bg-blue-700' : 'border border-slate-300'
                  }`}
                >
                  <Text className={`text-xs ${form.category === cat ? 'text-white' : 'text-slate-700'}`}>
                    {cat}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              onPress={handleSave}
              className="mt-4 rounded-xl bg-blue-700 py-3.5 items-center"
            >
              <Text className="text-sm font-bold text-white">Save Customer</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </Modal>
    </View>
  );
}
