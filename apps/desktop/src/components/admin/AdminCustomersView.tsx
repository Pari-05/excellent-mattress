import React, { useMemo, useState } from 'react';
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import { Plus, Users } from 'lucide-react';
import { CUSTOMER_CATEGORIES } from '@mms/shared-constants';
import { customerSchema } from '@mms/shared-validation';
import type { BusinessSettings, Customer, CustomerCategory, Order } from '@mms/shared-types';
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
import { formatCurrency, formatDate } from '@/lib/utils';

export function AdminCustomersView({
  customers,
  orders,
  settings,
  globalSearch,
}: {
  customers: Customer[];
  orders: Order[];
  settings: BusinessSettings | null;
  globalSearch: string;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const currency = settings?.currencySymbol || '₹';

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    businessName: '',
    phone: '',
    email: '',
    address: '',
    gstin: '',
    category: 'Retailer' as CustomerCategory,
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.businessName || ''} ${c.phone} ${c.gstin || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [customers, categoryFilter, globalSearch]);

  const customerOrders = useMemo(
    () => (selectedCustomer ? orders.filter((o) => o.customerId === selectedCustomer.id) : []),
    [orders, selectedCustomer]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !profile) return;
    const parsed = customerSchema.safeParse(form);
    if (!parsed.success) {
      toast('Validation Error', parsed.error.issues[0]?.message, 'error');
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
    toast('Customer Added', `${form.name} saved to CRM.`, 'success');
    setModalOpen(false);
    setForm({
      name: '',
      businessName: '',
      phone: '',
      email: '',
      address: '',
      gstin: '',
      category: 'Retailer',
      notes: '',
    });
  };

  const toggleActive = async (c: Customer) => {
    if (!db) return;
    await updateDoc(doc(db, 'customers', c.id), {
      active: !c.active,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Customers &amp; Dealers CRM</h1>
          <p className="text-xs text-slate-500">{filtered.length} customer accounts</p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            className="w-40"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="ALL">All Categories</option>
            {CUSTOMER_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Customer
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No customers found"
          description="Add retailers, wholesalers, or distributors to track orders and outstanding balances."
          action={<Button onClick={() => setModalOpen(true)}>Add First Customer</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-2 lg:col-span-2">
            {filtered.map((c) => (
              <Card
                key={c.id}
                className={`cursor-pointer transition-colors hover:border-blue-300 ${
                  selectedCustomer?.id === c.id ? 'border-blue-600 ring-1 ring-blue-600' : ''
                }`}
              >
                <div onClick={() => setSelectedCustomer(c)} className="p-4 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">
                        {c.businessName || c.name}
                      </p>
                      <Badge tone="blue">{c.category}</Badge>
                      {!c.active && <Badge tone="red">Inactive</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {c.name} • {c.phone} {c.gstin ? `• GSTIN: ${c.gstin}` : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">{c.address}</p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-semibold text-slate-900">
                      {c.totalOrders} orders ({formatCurrency(c.totalPurchaseValue, currency)})
                    </p>
                    <p className={c.outstandingBalance > 0 ? 'text-red-600 font-semibold' : 'text-emerald-700'}>
                      Balance: {formatCurrency(c.outstandingBalance, currency)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Last: {formatDate(c.lastOrderDate)}
                    </p>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Card>
            <CardContent className="space-y-3">
              {!selectedCustomer ? (
                <p className="py-12 text-center text-xs text-slate-400">
                  Select a customer to inspect purchase history and notes.
                </p>
              ) : (
                <>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {selectedCustomer.businessName || selectedCustomer.name}
                      </h3>
                      <p className="text-xs text-slate-500">{selectedCustomer.phone}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => toggleActive(selectedCustomer)}
                    >
                      {selectedCustomer.active ? 'Deactivate' : 'Activate'}
                    </Button>
                  </div>
                  {selectedCustomer.notes && (
                    <p className="rounded bg-slate-50 p-2.5 text-xs text-slate-600">
                      {selectedCustomer.notes}
                    </p>
                  )}
                  <h4 className="text-xs font-semibold uppercase text-slate-500">
                    Order History ({customerOrders.length})
                  </h4>
                  <div className="divide-y divide-slate-100 text-xs max-h-80 overflow-y-auto">
                    {customerOrders.map((o) => (
                      <div key={o.id} className="flex justify-between py-2">
                        <div>
                          <p className="font-medium text-slate-900">{o.orderNumber}</p>
                          <p className="text-slate-500">
                            {formatDate(o.orderDate)} • {o.orderStatus}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">{formatCurrency(o.grandTotal, currency)}</p>
                          <p className="text-[11px] text-slate-500">{o.paymentStatus}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Customer">
        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <Label>Contact Name *</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <Label>Business Name</Label>
            <Input
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
            />
          </div>
          <div>
            <Label>Phone *</Label>
            <Input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div>
            <Label>Category *</Label>
            <Select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as CustomerCategory })}
            >
              {CUSTOMER_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>GSTIN (Optional)</Label>
            <Input
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
            />
          </div>
          <div>
            <Label>Email</Label>
            <Input
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Address *</Label>
            <Input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Notes</Label>
            <Input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Customer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
