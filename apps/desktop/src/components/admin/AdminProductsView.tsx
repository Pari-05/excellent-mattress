import React, { useMemo, useState } from 'react';
import { uploadProductImageFreeTier } from '@mms/shared-firebase';
import { addDoc, collection, doc, setDoc, updateDoc } from 'firebase/firestore';
import { ExternalLink, Package, Plus, Share2 } from 'lucide-react';
import { DEFAULT_COLOURS, DEFAULT_QUALITIES, STANDARD_MATTRESS_SIZES } from '@mms/shared-constants';
import { productSchema } from '@mms/shared-validation';
import type { BusinessSettings, Product, ProductCategory } from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  Modal,
  Select,
} from '@/components/ui/primitives';
import { formatCurrency } from '@/lib/utils';

export function AdminProductsView({
  products,
  categories,
  settings,
  globalSearch,
  catalogueOnly = false,
}: {
  products: Product[];
  categories: ProductCategory[];
  settings: BusinessSettings | null;
  globalSearch: string;
  catalogueOnly?: boolean;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const currency = settings?.currencySymbol || '₹';

  const [modalOpen, setModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [form, setForm] = useState({
    sku: '',
    name: '',
    categoryId: '',
    description: '',
    specifications: '',
    retailPrice: 0,
    wholesalePrice: 0,
    estimatedCostPrice: 0,
    gstRate: 18,
    available: true,
    publishedToCatalogue: true,
  });

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (catalogueOnly && (!p.publishedToCatalogue || p.archived || !p.available)) return false;
      if (!catalogueOnly && p.archived) return false;
      if (q) {
        return `${p.name} ${p.sku} ${p.categoryName} ${p.description}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [products, catalogueOnly, globalSearch]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadProductImageFreeTier({
        file,
        cloudName: import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || undefined,
        uploadPreset: import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || undefined,
      });
      setImageUrls((prev) => [...prev, url]);
      toast('Image Attached', 'Product photo processed via free-tier hosting.', 'success');
    } catch (err: unknown) {
      toast('Upload Failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleAddCategory = async () => {
    if (!db || !catName.trim()) return;
    await addDoc(collection(db, 'productCategories'), {
      name: catName.trim(),
      sortOrder: categories.length + 1,
      active: true,
      createdAt: new Date().toISOString(),
    });
    setCatName('');
    toast('Category Added', 'Product category created.', 'success');
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !profile) return;
    const selectedCat = categories.find((c) => c.id === form.categoryId);
    const payload = {
      ...form,
      categoryName: selectedCat?.name || 'General',
      qualities: DEFAULT_QUALITIES.slice(0, 4),
      availableColours: DEFAULT_COLOURS.slice(0, 4),
    };
    const parsed = productSchema.safeParse(payload);
    if (!parsed.success) {
      toast('Validation Error', parsed.error.issues[0]?.message, 'error');
      return;
    }

    const now = new Date().toISOString();
    const docRef = await addDoc(collection(db, 'products'), {
      ...parsed.data,
      availableSizes: STANDARD_MATTRESS_SIZES,
      imageUrls,
      archived: false,
      createdAt: now,
      updatedAt: now,
      createdBy: profile.uid,
    });

    // Public-safe projection excluding internal costs & wholesale dealer margins
    if (parsed.data.publishedToCatalogue) {
      await setDoc(doc(db, 'publicCatalogue', docRef.id), {
        id: docRef.id,
        sku: parsed.data.sku,
        name: parsed.data.name,
        categoryName: parsed.data.categoryName,
        description: parsed.data.description,
        specifications: parsed.data.specifications,
        qualities: parsed.data.qualities,
        availableSizes: STANDARD_MATTRESS_SIZES,
        availableColours: parsed.data.availableColours,
        retailPrice: parsed.data.retailPrice,
        imageUrls,
        available: parsed.data.available,
        updatedAt: now,
      });
    }

    toast('Product Saved', `${form.name} added to catalogue.`, 'success');
    setModalOpen(false);
    setImageUrls([]);
  };

  const toggleArchive = async (p: Product) => {
    if (!db) return;
    await updateDoc(doc(db, 'products', p.id), {
      archived: true,
      publishedToCatalogue: false,
      updatedAt: new Date().toISOString(),
    });
    toast('Product Archived', p.name, 'info');
  };

  const copyCatalogueLink = () => {
    const url = import.meta.env.VITE_CATALOGUE_BASE_URL || window.location.origin;
    navigator.clipboard?.writeText(url);
    toast('Catalogue Link Copied', url, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {catalogueOnly ? 'Public Digital Catalogue Preview' : 'Product Catalogue Management'}
          </h1>
          <p className="text-xs text-slate-500">
            {catalogueOnly
              ? 'Public-safe view (internal manufacturing costs and dealer margins are hidden)'
              : `${filtered.length} active mattress products`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={copyCatalogueLink}>
            <Share2 className="h-4 w-4" />
            Copy Share Link
          </Button>
          {!catalogueOnly && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Product
            </Button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title="No products in catalogue"
          description="Add mattress models, sizes, qualities, and photos to build your wholesale & retail catalogue."
          action={!catalogueOnly ? <Button onClick={() => setModalOpen(true)}>Add Product</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <Card key={p.id} className="overflow-hidden">
              {p.imageUrls[0] ? (
                <img src={p.imageUrls[0]} alt={p.name} className="h-40 w-full object-cover" />
              ) : (
                <div className="flex h-40 items-center justify-center bg-slate-100 text-xs text-slate-400">
                  No Product Photo
                </div>
              )}
              <CardContent className="space-y-2 p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{p.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {p.sku} • {p.categoryName}
                    </p>
                  </div>
                  <Badge tone={p.available ? 'green' : 'red'}>
                    {p.available ? 'Available' : 'Unavailable'}
                  </Badge>
                </div>
                <p className="line-clamp-2 text-xs text-slate-600">{p.description}</p>
                <div className="flex flex-wrap gap-1">
                  {p.qualities.slice(0, 3).map((q) => (
                    <Badge key={q} tone="neutral">
                      {q}
                    </Badge>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                  <div>
                    <span className="text-slate-500">MRP: </span>
                    <strong className="text-slate-900">{formatCurrency(p.retailPrice, currency)}</strong>
                    {!catalogueOnly && (
                      <p className="text-[11px] text-blue-700">
                        Wholesale: {formatCurrency(p.wholesalePrice, currency)}
                      </p>
                    )}
                  </div>
                  {catalogueOnly ? (
                    <Button size="sm" variant="outline">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Enquire
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => toggleArchive(p)}>
                      Archive
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Mattress Product">
        <form onSubmit={handleCreateProduct} className="space-y-4">
          <div className="flex items-end gap-2 rounded bg-slate-50 p-3">
            <div className="flex-1">
              <Label>Quick Add Category</Label>
              <Input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Orthopedic Series"
              />
            </div>
            <Button type="button" variant="outline" onClick={handleAddCategory}>
              Add Category
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <Label>SKU *</Label>
              <Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            </div>
            <div>
              <Label>Product Name *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label>Category *</Label>
              <Select
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
              >
                <option value="">-- Select --</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>GST Rate (%)</Label>
              <Input
                type="number"
                value={form.gstRate}
                onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) || 0 })}
              />
            </div>
            <div>
              <Label>Retail Price ({currency}) *</Label>
              <Input
                type="number"
                value={form.retailPrice}
                onChange={(e) => setForm({ ...form, retailPrice: Number(e.target.value) || 0 })}
              />
            </div>
            <div>
              <Label>Wholesale Price ({currency}) *</Label>
              <Input
                type="number"
                value={form.wholesalePrice}
                onChange={(e) => setForm({ ...form, wholesalePrice: Number(e.target.value) || 0 })}
              />
            </div>
            <div>
              <Label>Estimated Cost ({currency})</Label>
              <Input
                type="number"
                value={form.estimatedCostPrice}
                onChange={(e) =>
                  setForm({ ...form, estimatedCostPrice: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div>
              <Label>Product Image</Label>
              <Input type="file" accept="image/*" onChange={handleImageUpload} disabled={uploading} />
            </div>
            <div className="md:col-span-2">
              <Label>Description *</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <Label>Specifications</Label>
              <Input
                value={form.specifications}
                onChange={(e) => setForm({ ...form, specifications: e.target.value })}
                placeholder="High-density 40D PU foam + knitted Belgian fabric"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={uploading}>
              Save Product
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
