import React, { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  provisionWorkerAccount,
  seedDemoDepartmentWorkers,
  updateWorkerProfileTransaction,
} from '@mms/shared-firebase';
import { DEFAULT_WORKER_PERMISSIONS } from '@mms/shared-constants';
import type { Department, Order, UserProfile } from '@mms/shared-types';
import { db, firebaseConfig } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';

export function WorkersScreen({
  workers,
  departments,
  orders,
}: {
  workers: UserProfile[];
  departments: Department[];
  orders: Order[];
}) {
  const { profile } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    displayName: '',
    email: '',
    password: '',
    departmentId: '',
  });

  const handleCreate = async () => {
    if (!db || !firebaseConfig || !profile) return;
    try {
      await provisionWorkerAccount({
        db,
        firebaseConfig,
        actor: profile,
        input: {
          ...form,
          role: 'worker',
          permissions: DEFAULT_WORKER_PERMISSIONS,
        },
      });
      Alert.alert('Worker Added', `${form.displayName} account created.`);
      setModalOpen(false);
    } catch (err: unknown) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const toggleActive = async (w: UserProfile) => {
    if (!db || !profile) return;
    if (w.isDemo) {
      Alert.alert('Demo Profile', 'Demo profiles cannot log in. Provision a real worker account.');
      return;
    }
    await updateWorkerProfileTransaction({
      db,
      actor: profile,
      uid: w.uid,
      updates: { active: !w.active },
    });
  };

  const handleSeedDemo = async () => {
    if (!db || !profile) return;
    const count = await seedDemoDepartmentWorkers(db, profile, departments);
    Alert.alert('Demo Profiles', count > 0 ? `Added ${count} DEMO workers.` : 'Already seeded.');
  };

  return (
    <View className="flex-1 bg-[#F5F7FB] px-4 pt-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-bold text-[#172554]">Workers ({workers.length})</Text>
        <View className="flex-row gap-2">
          <TouchableOpacity
            onPress={handleSeedDemo}
            className="rounded border border-[#E2E8F0] bg-white px-3 py-2"
          >
            <Text className="text-xs font-semibold text-[#2B302C]">+ Demo</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setModalOpen(true)}
            className="rounded bg-[#172554] px-3.5 py-2"
          >
            <Text className="text-xs font-semibold text-[#FFFFFF]">+ Add Worker</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView className="mt-4 flex-1">
        {workers.map((w, idx) => {
          const workerUid = w.uid || `w-${idx}`;
          const assigned = orders.filter(
            (o) => Array.isArray(o.assignedWorkerIds) && o.assignedWorkerIds.includes(workerUid)
          );
          return (
            <View key={workerUid} className="mb-3 rounded-xl border border-slate-200 bg-white p-4">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-bold text-slate-900">
                  {w.displayName || w.email || 'Worker'} {w.isDemo ? '(DEMO)' : ''}
                </Text>
                <Text
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    w.active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                  }`}
                >
                  {w.active ? 'Active' : 'Inactive'}
                </Text>
              </View>
              <Text className="text-xs text-slate-500">
                {w.email} • {w.departmentName || w.role}
              </Text>
              <View className="mt-2 flex-row items-center justify-between border-t border-slate-100 pt-2">
                <Text className="text-xs text-slate-600">{assigned.length} assigned orders</Text>
                <TouchableOpacity onPress={() => toggleActive(w)}>
                  <Text className="text-xs font-semibold text-blue-700">
                    {w.active ? 'Deactivate' : 'Activate'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide">
        <ScrollView className="flex-1 bg-white p-5">
          <View className="flex-row justify-between border-b border-slate-200 pb-3">
            <Text className="text-lg font-bold text-slate-900">Create Worker Account</Text>
            <TouchableOpacity onPress={() => setModalOpen(false)}>
              <Text className="text-sm text-slate-500">Cancel</Text>
            </TouchableOpacity>
          </View>
          <View className="mt-4 space-y-3">
            <TextInput
              placeholder="Full Name *"
              value={form.displayName}
              onChangeText={(v) => setForm({ ...form, displayName: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Email *"
              autoCapitalize="none"
              value={form.email}
              onChangeText={(v) => setForm({ ...form, email: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Password (min 8 chars) *"
              secureTextEntry
              value={form.password}
              onChangeText={(v) => setForm({ ...form, password: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <Text className="text-xs font-bold text-slate-700">Department</Text>
            <View className="flex-row flex-wrap gap-2">
              {departments
                .filter((d) => d.active)
                .map((d) => (
                <TouchableOpacity
                  key={d.id}
                  onPress={() => setForm({ ...form, departmentId: d.id })}
                  className={`rounded-full px-3 py-1.5 ${
                    form.departmentId === d.id ? 'bg-blue-700' : 'border border-slate-300'
                  }`}
                >
                  <Text
                    className={`text-xs ${
                      form.departmentId === d.id ? 'text-white' : 'text-slate-700'
                    }`}
                  >
                    {d.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              onPress={handleCreate}
              className="mt-4 rounded-xl bg-blue-700 py-3.5 items-center"
            >
              <Text className="text-sm font-bold text-white">Create Worker</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </Modal>
    </View>
  );
}
