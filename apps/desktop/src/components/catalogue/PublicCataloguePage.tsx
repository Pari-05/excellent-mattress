import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { submitCatalogueEnquiry } from '@mms/shared-firebase';
import { Search, Send } from 'lucide-react';
import type { BusinessSettings, Product, ProductCategory } from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useToast } from '@/contexts/ToastContext';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Modal,
  Select,
} from '@/components/ui/primitives';

export function PublicCatalogueView({
  products,
  categories,
  settings,
  isPreview = false,
}: {
  products: Product[];
  categories: ProductCategory[];
  settings: BusinessSettings | null;
  isPreview?: boolean;
}) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [enquiryProduct, setEnquiryProduct] = useState<Product | null>(null);
  const [form, setForm] = useState({
    customerName: '',
    phone: '',
    email: '',
    preferredSize: '',
    quantity: 1,
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.categoryName !== categoryFilter) return false;
      if (q) {
        return `${p.name} ${p.description} ${p.specifications} ${p.qualities.join(' ')}`
          .toLowerCase()
          .includes(q);
      }
      return true;
    });
  }, [products, search, categoryFilter]);

  const handleSubmitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !enquiryProduct) return;
    setSubmitting(true);
    try {
      await submitCatalogueEnquiry({
        db,
        productId: enquiryProduct.id,
        productName: enquiryProduct.name,
        customerName: form.customerName,
        phone: form.phone,
        email: form.email,
        preferredSize: form.preferredSize,
        quantity: form.quantity,
        message: form.message,
      });
      toast('Enquiry Submitted', 'Our sales team will contact you shortly.', 'success');
      setEnquiryProduct(null);
      setForm({ customerName: '', phone: '', email: '', preferredSize: '', quantity: 1, message: '' });
    } catch (err: unknown) {
      toast('Submission Failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={isPreview ? 'space-y-4' : 'mx-auto max-w-6xl px-4 py-8 space-y-6'}>
      {!isPreview && (
        <div className="border-b border-slate-200 pb-4">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
            EXCELLENT CREATION • Official Product Catalogue
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {settings?.businessName || 'EXCELLENT CREATION'}
          </h1>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            className="pl-9"
            placeholder="Search mattresses by name, quality, or specs..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          className="w-48"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="ALL">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
          No published products match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <Card key={p.id} className="overflow-hidden flex flex-col">
              {p.imageUrls[0] ? (
                <img src={p.imageUrls[0]} alt={p.name} className="h-44 w-full object-cover" />
              ) : (
                <div className="flex h-44 items-center justify-center bg-slate-100 text-xs text-slate-400">
                  Mattress Preview
                </div>
              )}
              <CardContent className="flex flex-1 flex-col justify-between space-y-3 p-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between">
                    <h3 className="text-sm font-bold text-slate-900">{p.name}</h3>
                    <Badge tone="blue">{p.categoryName}</Badge>
                  </div>
                  <p className="text-xs text-slate-600">{p.description}</p>
                  {p.specifications && (
                    <p className="text-[11px] text-slate-500">{p.specifications}</p>
                  )}
                  <div className="flex flex-wrap gap-1">
                    {p.qualities.map((q) => (
                      <Badge key={q} tone="neutral">
                        {q}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Colours: {p.availableColours.join(', ')}
                  </p>
                  {p.availableSizes?.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Sizes: {p.availableSizes.map((s) => s.label).slice(0, 3).join(', ')}
                    </p>
                  )}
                </div>
                <Button className="w-full" size="sm" onClick={() => setEnquiryProduct(p)}>
                  <Send className="h-3.5 w-3.5" />
                  Send Enquiry
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(enquiryProduct)}
        onClose={() => setEnquiryProduct(null)}
        title={`Enquire: ${enquiryProduct?.name || ''}`}
      >
        <form onSubmit={handleSubmitEnquiry} className="space-y-3">
          <div>
            <Label>Your Name *</Label>
            <Input
              required
              value={form.customerName}
              onChange={(e) => setForm({ ...form, customerName: e.target.value })}
            />
          </div>
          <div>
            <Label>Phone Number *</Label>
            <Input
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Preferred Size</Label>
              <Input
                placeholder="e.g. Queen 75x60x6"
                value={form.preferredSize}
                onChange={(e) => setForm({ ...form, preferredSize: e.target.value })}
              />
            </div>
            <div>
              <Label>Quantity</Label>
              <Input
                type="number"
                min={1}
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) || 1 })}
              />
            </div>
          </div>
          <div>
            <Label>Message / Requirements</Label>
            <Input
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEnquiryProduct(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Sending...' : 'Submit Enquiry'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function StandalonePublicCataloguePage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }
    const unsub1 = onSnapshot(
      query(collection(db, 'publicCatalogue'), where('available', '==', true)),
      (snap) => {
        setProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
        setLoading(false);
      }
    );
    const unsub2 = onSnapshot(collection(db, 'productCategories'), (snap) => {
      setCategories(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductCategory, 'id'>) }))
      );
    });
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs text-slate-500">
        Loading public mattress catalogue...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <PublicCatalogueView products={products} categories={categories} settings={null} />
    </div>
  );
}
