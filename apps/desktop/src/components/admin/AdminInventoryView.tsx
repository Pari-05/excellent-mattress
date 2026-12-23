import React, { useMemo, useState } from 'react';
import { recordInventoryMovementTransaction } from '@mms/shared-firebase';
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import { AlertTriangle, Boxes, Download, Edit2, Plus } from 'lucide-react';
import { INVENTORY_CATEGORIES } from '@mms/shared-constants';
import { inventoryItemSchema } from '@mms/shared-validation';
import type {
  BusinessSettings,
  InventoryCategory,
  InventoryItem,
  InventoryTransaction,
  Supplier,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { buildReportRows, downloadExportFile } from '@/lib/exportReports';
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
import { formatCurrency, formatDateTime } from '@/lib/utils';

type InventoryTab =
  | 'overview'
  | 'materials'
  | 'suppliers'
  | 'purchases'
  | 'consumption'
  | 'adjustments';

export function AdminInventoryView({
  inventory,
  transactions,
  suppliers,
  settings,
}: {
  inventory: InventoryItem[];
  transactions: InventoryTransaction[];
  suppliers: Supplier[];
  settings: BusinessSettings | null;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const currency = settings?.currencySymbol || '₹';

  const [tab, setTab] = useState<InventoryTab>('overview');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [itemModal, setItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [supplierModal, setSupplierModal] = useState(false);
  const [moveModal, setMoveModal] = useState<InventoryItem | null>(null);
  const [moveType, setMoveType] = useState<'purchase' | 'consumption' | 'adjustment'>('consumption');
  const [moveQty, setMoveQty] = useState<number>(1);
  const [moveOrderNo, setMoveOrderNo] = useState('');
  const [moveNotes, setMoveNotes] = useState('');
  const [submittingMove, setSubmittingMove] = useState(false);

  const [supplierForm, setSupplierForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
  });

  const [form, setForm] = useState({
    sku: '',
    name: '',
    category: 'Foam' as InventoryCategory,
    unit: 'sheets',
    currentStock: 0,
    minimumStock: 10,
    unitCost: 0,
    supplierId: '',
    location: '',
  });

  const lowStockItems = useMemo(
    () => inventory.filter((i) => i.currentStock <= i.minimumStock),
    [inventory]
  );

  const filtered = useMemo(
    () =>
      inventory.filter((i) => categoryFilter === 'ALL' || i.category === categoryFilter),
    [inventory, categoryFilter]
  );

  const purchases = useMemo(
    () => transactions.filter((t) => t.type === 'purchase'),
    [transactions]
  );
  const consumptions = useMemo(
    () => transactions.filter((t) => t.type === 'consumption'),
    [transactions]
  );
  const adjustments = useMemo(
    () => transactions.filter((t) => t.type === 'adjustment'),
    [transactions]
  );

  const hasCostData = useMemo(
    () => inventory.some((i) => typeof i.unitCost === 'number' && i.unitCost > 0),
    [inventory]
  );
  const totalStockValue = useMemo(
    () => inventory.reduce((s, i) => s + i.currentStock * (i.unitCost || 0), 0),
    [inventory]
  );

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db) return;
    const parsed = inventoryItemSchema.safeParse(form);
    if (!parsed.success) {
      toast('Validation Error', parsed.error.issues[0]?.message, 'error');
      return;
    }
    const sup = suppliers.find((s) => s.id === form.supplierId);
    const now = new Date().toISOString();
    await addDoc(collection(db, 'inventory'), {
      ...parsed.data,
      supplierName: sup?.name || '',
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    toast('Inventory Item Added', form.name, 'success');
    setItemModal(false);
  };

  const handleEditItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !editingItem) return;
    await updateDoc(doc(db, 'inventory', editingItem.id), {
      name: editingItem.name,
      category: editingItem.category,
      unit: editingItem.unit,
      minimumStock: editingItem.minimumStock,
      unitCost: editingItem.unitCost,
      supplierId: editingItem.supplierId || null,
      updatedAt: new Date().toISOString(),
    });
    toast('Inventory Updated', editingItem.name, 'success');
    setEditingItem(null);
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !supplierForm.name.trim() || !supplierForm.phone.trim()) return;
    const now = new Date().toISOString();
    await addDoc(collection(db, 'suppliers'), {
      ...supplierForm,
      categories: ['Foam'],
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    toast('Supplier Added', supplierForm.name, 'success');
    setSupplierModal(false);
    setSupplierForm({ name: '', contactPerson: '', phone: '', email: '', address: '' });
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !profile || !moveModal || submittingMove) return;
    setSubmittingMove(true);
    try {
      const idempotencyKey = `inv-${moveModal.id}-${moveType}-${moveQty}-${moveOrderNo || 'na'}-${Math.floor(Date.now() / 5000)}`;
      const res = await recordInventoryMovementTransaction({
        db,
        actor: profile,
        itemId: moveModal.id,
        type: moveType,
        quantityDelta: moveQty,
        idempotencyKey,
        orderNumber: moveOrderNo || undefined,
        notes: moveNotes || undefined,
      });
      if (res.duplicatePrevented) {
        toast('Duplicate Prevented', 'This stock movement was already recorded.', 'info');
      } else {
        toast('Stock Updated', `${moveModal.name} (${moveType}) recorded.`, 'success');
      }
      setMoveModal(null);
      setMoveQty(1);
      setMoveOrderNo('');
      setMoveNotes('');
    } catch (err: unknown) {
      toast('Movement Error', err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setSubmittingMove(false);
    }
  };

  const handleExportInventory = () => {
    const rows = buildReportRows({
      reportType: 'inventory_reports',
      orders: [],
      customers: [],
      payments: [],
      workers: [],
      inventory,
      productionHistory: [],
    });
    downloadExportFile(rows, `inventory_report_${new Date().toISOString().slice(0, 10)}`, 'xlsx');
    toast('Inventory Exported', `Exported ${rows.length} materials to Excel.`, 'success');
  };

  const renderTxList = (list: InventoryTransaction[], emptyLabel: string) => (
    <Card>
      <CardContent className="divide-y divide-slate-100 p-0 text-xs">
        {list.length === 0 ? (
          <p className="p-8 text-center text-slate-400">{emptyLabel}</p>
        ) : (
          list.map((t) => (
            <div key={t.id} className="flex items-center justify-between px-5 py-3">
              <div>
                <p className="font-semibold text-slate-900">
                  {t.itemName} ({t.quantityDelta > 0 ? `+${t.quantityDelta}` : t.quantityDelta})
                </p>
                <p className="text-slate-500">
                  By {t.performedByName}
                  {t.orderNumber ? ` • Order ${t.orderNumber}` : ''}
                  {t.notes ? ` • ${t.notes}` : ''}
                </p>
              </div>
              <div className="text-right text-slate-500">
                <p>
                  {t.previousStock} → <strong>{t.newStock}</strong>
                </p>
                <p className="text-[11px]">{formatDateTime(t.timestamp)}</p>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Raw Material Inventory</h1>
          <p className="text-xs text-slate-500">
            Track Foam, Fabric, Accessories &amp; Packaging with transaction-safe consumption
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSupplierModal(true)}>
            + Supplier
          </Button>
          <Button variant="outline" onClick={handleExportInventory}>
            <Download className="h-4 w-4" />
            Export Stock
          </Button>
          <Button onClick={() => setItemModal(true)}>
            <Plus className="h-4 w-4" />
            Add Material
          </Button>
        </div>
      </div>

      {/* Compact Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Inventory Items</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{inventory.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Low Stock Alerts</p>
            <p className="mt-1 text-xl font-bold text-red-700">{lowStockItems.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Recent Purchases</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{purchases.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Stock Value</p>
            <p className="mt-1 text-xl font-bold text-slate-900">
              {hasCostData ? formatCurrency(totalStockValue, currency) : 'Cost not recorded'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 6 Inventory Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {(
          [
            ['overview', 'Stock Overview'],
            ['materials', `Raw Materials (${inventory.length})`],
            ['suppliers', `Suppliers (${suppliers.length})`],
            ['purchases', `Purchases (${purchases.length})`],
            ['consumption', `Consumption History (${consumptions.length})`],
            ['adjustments', `Stock Adjustments (${adjustments.length})`],
          ] as [InventoryTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === key
                ? 'bg-[#2454D6] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {lowStockItems.length > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <strong>Low Stock Alert:</strong> {lowStockItems.map((i) => i.name).join(', ')}
          </span>
        </div>
      )}

      {(tab === 'overview' || tab === 'materials') && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Select
              className="w-48"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">All Categories</option>
              {INVENTORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-6 w-6" />}
              title="No inventory items"
              description="Track Foam, Fabric, Accessories, and Packaging Material with low-stock alerts."
              action={<Button onClick={() => setItemModal(true)}>Add Raw Material</Button>}
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Material</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Available Qty</th>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3">Min Stock</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((item) => {
                    const isLow = item.currentStock <= item.minimumStock;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{item.name}</p>
                          <p className="text-[11px] text-slate-500">{item.sku}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{item.category}</td>
                        <td className="px-4 py-3 font-bold text-slate-900">{item.currentStock}</td>
                        <td className="px-4 py-3 text-slate-600">{item.unit}</td>
                        <td className="px-4 py-3 text-slate-600">{item.minimumStock}</td>
                        <td className="px-4 py-3 text-slate-600">{item.supplierName || '-'}</td>
                        <td className="px-4 py-3">
                          <Badge tone={isLow ? 'red' : 'green'}>
                            {isLow ? 'Low Stock' : 'In Stock'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setMoveType('purchase');
                                setMoveModal(item);
                              }}
                            >
                              + Stock
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setMoveType('consumption');
                                setMoveModal(item);
                              }}
                            >
                              Consume
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setEditingItem(item)}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'suppliers' && (
        <Card>
          <CardContent className="divide-y divide-slate-100 p-0 text-xs">
            {suppliers.length === 0 ? (
              <p className="p-8 text-center text-slate-400">No suppliers added yet.</p>
            ) : (
              suppliers.map((s) => (
                <div key={s.id} className="flex items-center justify-between px-5 py-3">
                  <div>
                    <p className="font-semibold text-slate-900">{s.name}</p>
                    <p className="text-slate-500">
                      {s.contactPerson ? `${s.contactPerson} • ` : ''}
                      {s.phone}
                    </p>
                  </div>
                  <Badge tone="blue">{(s.categories || []).join(', ') || 'General'}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'purchases' && renderTxList(purchases, 'No material purchases recorded yet.')}
      {tab === 'consumption' && renderTxList(consumptions, 'No production consumption recorded yet.')}
      {tab === 'adjustments' && renderTxList(adjustments, 'No stock adjustments recorded yet.')}

      {/* Add Material Modal */}
      <Modal open={itemModal} onClose={() => setItemModal(false)} title="Add Inventory Material">
        <form onSubmit={handleAddItem} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <Label>SKU *</Label>
            <Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
          </div>
          <div>
            <Label>Material Name *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label>Category</Label>
            <Select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as InventoryCategory })}
            >
              {INVENTORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Unit (e.g. kg, sheets, meters)</Label>
            <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </div>
          <div>
            <Label>Opening Stock</Label>
            <Input
              type="number"
              value={form.currentStock}
              onChange={(e) => setForm({ ...form, currentStock: Number(e.target.value) || 0 })}
            />
          </div>
          <div>
            <Label>Minimum Alert Level</Label>
            <Input
              type="number"
              value={form.minimumStock}
              onChange={(e) => setForm({ ...form, minimumStock: Number(e.target.value) || 0 })}
            />
          </div>
          <div>
            <Label>Unit Cost ({currency})</Label>
            <Input
              type="number"
              value={form.unitCost}
              onChange={(e) => setForm({ ...form, unitCost: Number(e.target.value) || 0 })}
            />
          </div>
          <div>
            <Label>Supplier</Label>
            <Select
              value={form.supplierId}
              onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
            >
              <option value="">-- Optional --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setItemModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Material</Button>
          </div>
        </form>
      </Modal>

      {/* Edit Material Modal */}
      <Modal
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title={`Edit Material: ${editingItem?.name || ''}`}
      >
        {editingItem && (
          <form onSubmit={handleEditItem} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <Label>Name</Label>
              <Input
                value={editingItem.name}
                onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
              />
            </div>
            <div>
              <Label>Unit</Label>
              <Input
                value={editingItem.unit}
                onChange={(e) => setEditingItem({ ...editingItem, unit: e.target.value })}
              />
            </div>
            <div>
              <Label>Minimum Alert Level</Label>
              <Input
                type="number"
                value={editingItem.minimumStock}
                onChange={(e) =>
                  setEditingItem({ ...editingItem, minimumStock: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div>
              <Label>Unit Cost ({currency})</Label>
              <Input
                type="number"
                value={editingItem.unitCost}
                onChange={(e) =>
                  setEditingItem({ ...editingItem, unitCost: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Add Supplier Modal */}
      <Modal open={supplierModal} onClose={() => setSupplierModal(false)} title="Add Supplier">
        <form onSubmit={handleAddSupplier} className="space-y-3">
          <div>
            <Label>Supplier Name *</Label>
            <Input
              required
              value={supplierForm.name}
              onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
            />
          </div>
          <div>
            <Label>Phone *</Label>
            <Input
              required
              value={supplierForm.phone}
              onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
            />
          </div>
          <div>
            <Label>Contact Person</Label>
            <Input
              value={supplierForm.contactPerson}
              onChange={(e) => setSupplierForm({ ...supplierForm, contactPerson: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSupplierModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Supplier</Button>
          </div>
        </form>
      </Modal>

      {/* Movement Modal */}
      <Modal
        open={Boolean(moveModal)}
        onClose={() => setMoveModal(null)}
        title={`Stock Movement: ${moveModal?.name || ''}`}
      >
        <form onSubmit={handleMovement} className="space-y-3">
          <div>
            <Label>Movement Type</Label>
            <Select
              value={moveType}
              onChange={(e) =>
                setMoveType(e.target.value as 'purchase' | 'consumption' | 'adjustment')
              }
            >
              <option value="consumption">Production Consumption (-)</option>
              <option value="purchase">Material Purchase (+)</option>
              <option value="adjustment">Manual Stock Adjustment (+/-)</option>
            </Select>
          </div>
          <div>
            <Label>Quantity ({moveModal?.unit})</Label>
            <Input
              type="number"
              value={moveQty}
              onChange={(e) => setMoveQty(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <Label>Order ID (Optional)</Label>
            <Input
              value={moveOrderNo}
              onChange={(e) => setMoveOrderNo(e.target.value)}
              placeholder="ORD-00001"
            />
          </div>
          <div>
            <Label>Notes</Label>
            <Input value={moveNotes} onChange={(e) => setMoveNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMoveModal(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submittingMove}>
              {submittingMove ? 'Saving...' : 'Confirm Movement'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
