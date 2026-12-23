import React, { useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  Share,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { uploadProductImageFreeTier } from '@mms/shared-firebase';
import * as ImagePicker from 'expo-image-picker';
import { addDoc, collection, doc, setDoc } from 'firebase/firestore';
import { DEFAULT_COLOURS, DEFAULT_QUALITIES, STANDARD_MATTRESS_SIZES } from '@mms/shared-constants';
import { productSchema } from '@mms/shared-validation';
import type { BusinessSettings, Product, ProductCategory } from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';

export function ProductsScreen({
  products,
  categories,
  settings,
}: {
  products: Product[];
  categories: ProductCategory[];
  settings: BusinessSettings | null;
}) {
  const { profile } = useAuth();
  const currency = settings?.currencySymbol || '₹';
  const [modalOpen, setModalOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    sku: '',
    name: '',
    categoryId: '',
    description: '',
    specifications: '',
    retailPrice: '',
    wholesalePrice: '',
  });

  const handlePickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.5,
    });
    if (res.canceled || !res.assets[0]) return;
    setUploading(true);
    try {
      const url = await uploadProductImageFreeTier({
        file: {
          uri: res.assets[0].uri,
          name: `product-${Date.now()}.jpg`,
          type: 'image/jpeg',
        },
        cloudName: process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || undefined,
        uploadPreset: process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || undefined,
      });
      setImageUrl(url);
    } catch (err: unknown) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!db || !profile) return;
    const cat = categories.find((c) => c.id === form.categoryId);
    const payload = {
      sku: form.sku,
      name: form.name,
      categoryId: form.categoryId || 'general',
      categoryName: cat?.name || 'General',
      description: form.description,
      specifications: form.specifications,
      qualities: DEFAULT_QUALITIES.slice(0, 3),
      availableColours: DEFAULT_COLOURS.slice(0, 3),
      retailPrice: Number(form.retailPrice) || 0,
      wholesalePrice: Number(form.wholesalePrice) || 0,
      gstRate: settings?.defaultGstRate ?? 18,
      available: true,
      publishedToCatalogue: true,
    };

    const parsed = productSchema.safeParse(payload);
    if (!parsed.success) {
      Alert.alert('Validation Error', parsed.error.issues[0]?.message || 'Check fields');
      return;
    }

    const now = new Date().toISOString();
    const docRef = await addDoc(collection(db, 'products'), {
      ...parsed.data,
      availableSizes: STANDARD_MATTRESS_SIZES,
      imageUrls: imageUrl ? [imageUrl] : [],
      archived: false,
      createdAt: now,
      updatedAt: now,
      createdBy: profile.uid,
    });

    await setDoc(doc(db, 'publicCatalogue', docRef.id), {
      id: docRef.id,
      sku: parsed.data.sku,
      name: parsed.data.name,
      categoryName: parsed.data.categoryName,
      description: parsed.data.description,
      qualities: parsed.data.qualities,
      availableSizes: STANDARD_MATTRESS_SIZES,
      availableColours: parsed.data.availableColours,
      retailPrice: parsed.data.retailPrice,
      imageUrls: imageUrl ? [imageUrl] : [],
      available: true,
      updatedAt: now,
    });

    setModalOpen(false);
    setImageUrl('');
  };

  const handleShareCatalogue = async () => {
    const url = process.env.EXPO_PUBLIC_CATALOGUE_BASE_URL || 'https://catalogue.example.com';
    await Share.share({
      message: `Browse our latest mattress catalogue: ${url}`,
    });
  };

  return (
    <View className="flex-1 bg-[#F5F7FB] px-4 pt-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-bold text-[#172554]">Products ({products.length})</Text>
        <View className="flex-row gap-2">
          <TouchableOpacity
            onPress={handleShareCatalogue}
            className="rounded border border-[#E2E8F0] bg-white px-3 py-2"
          >
            <Text className="text-xs font-semibold text-[#2B302C]">Share Catalogue</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setModalOpen(true)}
            className="rounded bg-[#172554] px-3 py-2"
          >
            <Text className="text-xs font-semibold text-[#FFFFFF]">+ Add</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView className="mt-4 flex-1">
        {products
          .filter((p) => !p.archived)
          .map((p) => (
            <View key={p.id} className="mb-3 rounded-xl border border-slate-200 bg-white p-3.5">
              {p.imageUrls[0] && (
                <Image
                  source={{ uri: p.imageUrls[0] }}
                  className="mb-2.5 h-36 w-full rounded-lg bg-slate-100"
                  resizeMode="cover"
                />
              )}
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-bold text-slate-900">{p.name}</Text>
                <Text className="text-xs font-semibold text-blue-700">
                  {currency}
                  {p.wholesalePrice} (WS)
                </Text>
              </View>
              <Text className="text-xs text-slate-500">
                {p.sku} • {p.categoryName} • MRP {currency}
                {p.retailPrice}
              </Text>
              <Text className="mt-1 text-xs text-slate-600">{p.description}</Text>
            </View>
          ))}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide">
        <ScrollView className="flex-1 bg-white p-5">
          <View className="flex-row justify-between border-b border-slate-200 pb-3">
            <Text className="text-lg font-bold text-slate-900">Add Product</Text>
            <TouchableOpacity onPress={() => setModalOpen(false)}>
              <Text className="text-sm text-slate-500">Cancel</Text>
            </TouchableOpacity>
          </View>
          <View className="mt-4 space-y-3">
            <TextInput
              placeholder="SKU *"
              value={form.sku}
              onChangeText={(v) => setForm({ ...form, sku: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Product Name *"
              value={form.name}
              onChangeText={(v) => setForm({ ...form, name: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Description *"
              value={form.description}
              onChangeText={(v) => setForm({ ...form, description: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Retail Price *"
              keyboardType="numeric"
              value={form.retailPrice}
              onChangeText={(v) => setForm({ ...form, retailPrice: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TextInput
              placeholder="Wholesale Price *"
              keyboardType="numeric"
              value={form.wholesalePrice}
              onChangeText={(v) => setForm({ ...form, wholesalePrice: v })}
              className="rounded border border-slate-300 px-3 py-2.5 text-xs"
            />
            <TouchableOpacity
              onPress={handlePickImage}
              disabled={uploading}
              className="rounded-lg border border-dashed border-slate-300 py-3 items-center"
            >
              <Text className="text-xs font-medium text-blue-700">
                {uploading ? 'Uploading...' : imageUrl ? 'Photo Attached ✓' : 'Pick Product Photo'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSave}
              className="mt-3 rounded-xl bg-blue-700 py-3.5 items-center"
            >
              <Text className="text-sm font-bold text-white">Save Product</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </Modal>
    </View>
  );
}
