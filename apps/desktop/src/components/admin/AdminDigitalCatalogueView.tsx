import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import { uploadProductImageFreeTier } from '@mms/shared-firebase';
import {
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  MessageSquare,
  Plus,
  Share2,
} from 'lucide-react';
import type {
  BusinessSettings,
  CatalogueEnquiry,
  Product,
  ProductCategory,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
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
import { formatDateTime } from '@/lib/utils';
import { PublicCatalogueView } from '@/components/catalogue/PublicCataloguePage';

type CatalogueTab = 'manage' | 'preview' | 'enquiries';

export function AdminDigitalCatalogueView({
  products,
  categories,
  enquiries,
  settings,
  globalSearch,
}: {
  products: Product[];
  categories: ProductCategory[];
  enquiries: CatalogueEnquiry[];
  settings: BusinessSettings | null;
  globalSearch: string;
}) {
  const { toast } = useToast();
  const [tab, setTab] = useState<CatalogueTab>('manage');
  const [selectModalOpen, setSelectModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editForm, setEditForm] = useState({
    description: '',
    specifications: '',
    qualities: '',
    availableColours: '',
    imageUrls: [] as string[],
  });
  const [uploading, setUploading] = useState(false);

  const publishedProducts = useMemo(
    () => products.filter((p) => p.publishedToCatalogue && !p.archived),
    [products]
  );

  const unpublishedProducts = useMemo(
    () => products.filter((p) => !p.publishedToCatalogue && !p.archived),
    [products]
  );

  const shareUrl = useMemo(() => {
    const base = import.meta.env.VITE_CATALOGUE_BASE_URL;
    if (base && !base.includes('your-project')) {
      return base;
    }
    return `${window.location.origin}/?catalogue=1`;
  }, []);

  const copyShareLink = () => {
    navigator.clipboard?.writeText(shareUrl);
    toast('Public Catalogue Link Copied', shareUrl, 'success');
  };

  const publishProductToCatalogue = async (p: Product) => {
    if (!db) return;
    const now = new Date().toISOString();
    await updateDoc(doc(db, 'products', p.id), {
      publishedToCatalogue: true,
      updatedAt: now,
    });
    await setDoc(doc(db, 'publicCatalogue', p.id), {
      id: p.id,
      sku: p.sku,
      name: p.name,
      categoryName: p.categoryName,
      description: p.description,
      specifications: p.specifications,
      qualities: p.qualities,
      availableSizes: p.availableSizes,
      availableColours: p.availableColours,
      retailPrice: p.retailPrice,
      imageUrls: p.imageUrls,
      available: p.available,
      updatedAt: now,
    });
    toast('Published to Catalogue', `${p.name} is now visible in the public catalogue.`, 'success');
  };

  const unpublishProduct = async (p: Product) => {
    if (!db) return;
    const now = new Date().toISOString();
    await updateDoc(doc(db, 'products', p.id), {
      publishedToCatalogue: false,
      updatedAt: now,
    });
    await deleteDoc(doc(db, 'publicCatalogue', p.id)).catch(() => undefined);
    toast('Unpublished', `${p.name} removed from public catalogue.`, 'info');
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setEditForm({
      description: p.description,
      specifications: p.specifications,
      qualities: p.qualities.join(', '),
      availableColours: p.availableColours.join(', '),
      imageUrls: p.imageUrls,
    });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadProductImageFreeTier({
        file,
        cloudName: import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || undefined,
        uploadPreset: import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || undefined,
      });
      setEditForm((prev) => ({ ...prev, imageUrls: [...prev.imageUrls, url] }));
      toast('Photo Attached', 'Ready to save.', 'success');
    } catch (err: unknown) {
      toast('Upload Failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setUploading(false);
    }
  };

  const saveCatalogueEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !editingProduct) return;
    const now = new Date().toISOString();
    const qualities = editForm.qualities
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const availableColours = editForm.availableColours
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    await updateDoc(doc(db, 'products', editingProduct.id), {
      description: editForm.description,
      specifications: editForm.specifications,
      qualities,
      availableColours,
      imageUrls: editForm.imageUrls,
      publishedToCatalogue: true,
      updatedAt: now,
    });

    await setDoc(doc(db, 'publicCatalogue', editingProduct.id), {
      id: editingProduct.id,
      sku: editingProduct.sku,
      name: editingProduct.name,
      categoryName: editingProduct.categoryName,
      description: editForm.description,
      specifications: editForm.specifications,
      qualities,
      availableSizes: editingProduct.availableSizes,
      availableColours,
      retailPrice: editingProduct.retailPrice,
      imageUrls: editForm.imageUrls,
      available: editingProduct.available,
      updatedAt: now,
    });

    toast('Catalogue Updated', `${editingProduct.name} updated and published.`, 'success');
    setEditingProduct(null);
  };

  const updateEnquiryStatus = async (id: string, status: CatalogueEnquiry['status']) => {
    if (!db) return;
    await updateDoc(doc(db, 'catalogueEnquiries', id), { status });
    toast('Enquiry Updated', `Status set to ${status}.`, 'info');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Digital Catalogue</h1>
          <p className="text-xs text-slate-500">
            Publish selected products to a customer-safe public catalogue (internal costs &amp; dealer margins hidden)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={copyShareLink}>
            <Share2 className="h-4 w-4" />
            Copy Share Link
          </Button>
          <Button onClick={() => setSelectModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Products to Catalogue
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setTab('manage')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'manage'
              ? 'bg-[#2454D6] text-white'
              : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Manage Published ({publishedProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('preview')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'preview'
              ? 'bg-[#2454D6] text-white'
              : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Public Preview
        </button>
        <button
          type="button"
          onClick={() => setTab('enquiries')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'enquiries'
              ? 'bg-[#2454D6] text-white'
              : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Customer Enquiries ({enquiries.length})
        </button>
      </div>

      {tab === 'manage' && (
        <>
          {publishedProducts.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-6 w-6" />}
              title="No products published yet"
              description="Add products from your existing product catalogue to start building your public mattress catalogue."
              action={
                <Button onClick={() => setSelectModalOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Add Products to Catalogue
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {publishedProducts
                .filter(
                  (p) =>
                    !globalSearch ||
                    `${p.name} ${p.sku} ${p.categoryName}`
                      .toLowerCase()
                      .includes(globalSearch.toLowerCase())
                )
                .map((p) => (
                  <Card key={p.id}>
                    {p.imageUrls[0] ? (
                      <img
                        src={p.imageUrls[0]}
                        alt={p.name}
                        className="h-40 w-full rounded-t-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-40 items-center justify-center rounded-t-lg bg-slate-100 text-xs text-slate-400">
                        No Photo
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
                        <Badge tone="green">
                          <Eye className="mr-1 h-3 w-3" /> Published
                        </Badge>
                      </div>
                      <p className="line-clamp-2 text-xs text-slate-600">{p.description}</p>
                      <div className="flex justify-between gap-2 border-t border-slate-100 pt-2">
                        <Button size="sm" variant="outline" onClick={() => openEditModal(p)}>
                          Edit Details
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => unpublishProduct(p)}>
                          <EyeOff className="h-3.5 w-3.5" />
                          Unpublish
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
            </div>
          )}
        </>
      )}

      {tab === 'preview' && (
        <PublicCatalogueView
          products={publishedProducts}
          categories={categories}
          settings={settings}
          isPreview
        />
      )}

      {tab === 'enquiries' && (
        <Card>
          <CardContent className="divide-y divide-slate-100 p-0">
            {enquiries.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">
                No public catalogue enquiries received yet.
              </p>
            ) : (
              enquiries.map((eq) => (
                <div
                  key={eq.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {eq.customerName} ({eq.phone}) - {eq.productName}
                    </p>
                    <p className="text-slate-600">
                      Qty: {eq.quantity || 1} {eq.preferredSize ? `• Size: ${eq.preferredSize}` : ''}
                      {eq.message ? ` • "${eq.message}"` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">{formatDateTime(eq.createdAt)}</p>
                  </div>
                  <Select
                    className="w-36"
                    value={eq.status}
                    onChange={(e) =>
                      updateEnquiryStatus(eq.id, e.target.value as CatalogueEnquiry['status'])
                    }
                  >
                    <option value="New">New</option>
                    <option value="Contacted">Contacted</option>
                    <option value="Converted">Converted</option>
                    <option value="Closed">Closed</option>
                  </Select>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Select Existing Products Modal */}
      <Modal
        open={selectModalOpen}
        onClose={() => setSelectModalOpen(false)}
        title="Add Existing Products to Digital Catalogue"
        subtitle="Select from your Products inventory without duplicating records"
      >
        <div className="space-y-3">
          {unpublishedProducts.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              All active products are already published, or create a product in the Products module first.
            </p>
          ) : (
            unpublishedProducts.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">{p.name}</p>
                  <p className="text-slate-500">
                    {p.sku} • {p.categoryName}
                  </p>
                </div>
                <Button size="sm" onClick={() => publishProductToCatalogue(p)}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Publish
                </Button>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Edit Catalogue Product Modal */}
      <Modal
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title={`Edit Catalogue Entry: ${editingProduct?.name || ''}`}
      >
        <form onSubmit={saveCatalogueEdits} className="space-y-3">
          <div>
            <Label>Public Description</Label>
            <Input
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </div>
          <div>
            <Label>Public Specifications</Label>
            <Input
              value={editForm.specifications}
              onChange={(e) => setEditForm({ ...editForm, specifications: e.target.value })}
            />
          </div>
          <div>
            <Label>Qualities (comma-separated)</Label>
            <Input
              value={editForm.qualities}
              onChange={(e) => setEditForm({ ...editForm, qualities: e.target.value })}
            />
          </div>
          <div>
            <Label>Available Colours (comma-separated)</Label>
            <Input
              value={editForm.availableColours}
              onChange={(e) => setEditForm({ ...editForm, availableColours: e.target.value })}
            />
          </div>
          <div>
            <Label>Upload Additional Photo</Label>
            <Input type="file" accept="image/*" onChange={handlePhotoUpload} disabled={uploading} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingProduct(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={uploading}>
              Save &amp; Publish
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
