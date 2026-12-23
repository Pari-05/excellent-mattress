import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { doc, setDoc } from 'firebase/firestore';
import { computeFinancialSummary } from '@mms/shared-validation';
import type { BusinessSettings, ExpenseRecord, Order, PaymentRecord } from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';

export function ReportsScreen({
  orders,
  payments,
  expenses,
  settings,
}: {
  orders: Order[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  settings: BusinessSettings | null;
}) {
  const currency = settings?.currencySymbol || '₹';
  const summary = useMemo(
    () => computeFinancialSummary({ orders, payments, expenses }),
    [orders, payments, expenses]
  );

  const rows = [
    { label: 'Gross Sales', val: `${currency}${summary.grossSales.toFixed(2)}` },
    { label: 'Discounts', val: `${currency}${summary.discounts.toFixed(2)}` },
    { label: 'Taxes (GST)', val: `${currency}${summary.taxes.toFixed(2)}` },
    { label: 'Net Order Value', val: `${currency}${summary.netOrderValue.toFixed(2)}` },
    { label: 'Payments Collected', val: `${currency}${summary.paymentsCollected.toFixed(2)}` },
    { label: 'Refunds', val: `${currency}${summary.refunds.toFixed(2)}` },
    { label: 'Net Collected Revenue', val: `${currency}${summary.netCollectedRevenue.toFixed(2)}` },
    { label: 'Outstanding Balances', val: `${currency}${summary.outstandingBalances.toFixed(2)}` },
    {
      label: 'Profit',
      val:
        summary.profit !== null
          ? `${currency}${summary.profit.toFixed(2)}`
          : 'Cost/expense data not recorded',
    },
  ];

  return (
    <ScrollView className="flex-1 bg-slate-50 px-4 pt-4">
      <Text className="text-xl font-bold text-slate-900">Financial &amp; Sales Reports</Text>
      <Text className="mt-0.5 text-xs text-slate-500">
        Order value, collected revenue, and profit are separated strictly
      </Text>

      <View className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        {rows.map((r) => (
          <View
            key={r.label}
            className="flex-row items-center justify-between border-b border-slate-100 py-3"
          >
            <Text className="text-xs font-medium text-slate-600">{r.label}</Text>
            <Text className="text-sm font-bold text-slate-900">{r.val}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export function SettingsScreen({ settings }: { settings: BusinessSettings | null }) {
  const { profile, logout } = useAuth();
  const [businessName, setBusinessName] = useState(
    settings?.businessName || 'EXCELLENT CREATION'
  );
  const [gstin, setGstin] = useState(settings?.gstin || '');
  const [gstEnabled, setGstEnabled] = useState(settings?.gstEnabled ?? true);
  const [defaultGstRate, setDefaultGstRate] = useState(String(settings?.defaultGstRate ?? 18));

  const handleSave = async () => {
    if (!db || !profile) return;
    await setDoc(
      doc(db, 'businessSettings', 'default'),
      {
        id: 'default',
        businessName,
        gstin,
        gstEnabled,
        defaultGstRate: Number(defaultGstRate) || 0,
        updatedAt: new Date().toISOString(),
        updatedBy: profile.uid,
      },
      { merge: true }
    );
    Alert.alert('Saved', 'Business and GST settings updated.');
  };

  return (
    <ScrollView className="flex-1 bg-slate-50 px-4 pt-4">
      <Text className="text-xl font-bold text-slate-900">Settings</Text>
      <Text className="mt-0.5 text-xs text-slate-500">
        Signed in as {profile?.displayName} ({profile?.role})
      </Text>

      <View className="mt-4 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <Text className="text-xs font-bold text-slate-700">Business Name</Text>
        <TextInput
          value={businessName}
          onChangeText={setBusinessName}
          className="rounded border border-slate-300 px-3 py-2 text-xs"
        />
        <Text className="text-xs font-bold text-slate-700">GSTIN</Text>
        <TextInput
          value={gstin}
          onChangeText={(v) => setGstin(v.toUpperCase())}
          className="rounded border border-slate-300 px-3 py-2 text-xs"
        />
        <View className="flex-row items-center justify-between py-2">
          <Text className="text-xs font-medium text-slate-700">Enable GST Calculation</Text>
          <Switch value={gstEnabled} onValueChange={setGstEnabled} />
        </View>
        <Text className="text-xs font-bold text-slate-700">Default GST Rate (%)</Text>
        <TextInput
          keyboardType="numeric"
          value={defaultGstRate}
          onChangeText={setDefaultGstRate}
          className="rounded border border-slate-300 px-3 py-2 text-xs"
        />
        <TouchableOpacity
          onPress={handleSave}
          className="mt-2 rounded bg-[#172554] py-3 items-center"
        >
          <Text className="text-xs font-bold text-[#FFFFFF]">Save Business Settings</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        onPress={logout}
        className="mt-6 rounded-xl border border-red-300 bg-white py-3.5 items-center"
      >
        <Text className="text-xs font-bold text-red-700">Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
