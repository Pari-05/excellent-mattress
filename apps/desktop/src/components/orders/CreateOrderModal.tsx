import React, { useMemo, useState } from 'react';
import { createOrderTransaction } from '@mms/shared-firebase';
import { addDoc, collection } from 'firebase/firestore';
import { Plus, Trash2 } from 'lucide-react';
import {
  CUSTOMER_CATEGORIES,
  DEFAULT_COLOURS,
  DEFAULT_QUALITIES,
  ORDER_PRIORITIES,
  PAYMENT_METHODS,
  STANDARD_MATTRESS_SIZES,
} from '@mms/shared-constants';
import {
  calculateOrderItemTotals,
  calculateOrderTotals,
  createOrderSchema,
  customerSchema,
} from '@mms/shared-validation';
import type {
  BusinessSettings,
  Customer,
  CustomerCategory,
  DeliveryMethod,
  Department,
  OrderItem,
  OrderPriority,
  PaymentMethod,
  Product,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Button, Input, Label, Modal, Select } from '@/components/ui/primitives';
import { formatCurrency } from '@/lib/utils';

export function CreateOrderModal({
  open,
  onClose,
  customers,
  products,
  departments,
  workers,
  settings,
}: {
  open: boolean;
  onClose: () => void;
  customers: Customer[];
  products: Product[];
  departments: Department[];
  workers: UserProfile[];
  settings: BusinessSettings | null;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const gstEnabled = settings?.gstEnabled ?? true;
  const defaultGstRate = settings?.defaultGstRate ?? 18;
  const currency = settings?.currencySymbol || '₹';

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('existing');
  const [customerId, setCustomerId] = useState('');
  const [newCustomer, setNewCustomer] = useState({
    name: '',
    businessName: '',
    phone: '',
    address: '',
    category: 'Retailer' as CustomerCategory,
    gstin: '',
  });

  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });
  const [priority, setPriority] = useState<OrderPriority>('Normal');
  const [onHold, setOnHold] = useState(false);
  const [holdReason, setHoldReason] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('Porter');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [advancePayment, setAdvancePayment] = useState<number>(0);
  const [assignedDepartmentId, setAssignedDepartmentId] = useState<string>('');
  const [assignedWorkerIds, setAssignedWorkerIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [items, setItems] = useState<OrderItem[]>([
    {
      id: `item-${Date.now()}`,
      productId: '',
      productName: '',
      length: 75,
      breadth: 60,
      height: 6,
      sizeUnit: 'inches',
      quality: DEFAULT_QUALITIES[0],
      colour: DEFAULT_COLOURS[0],
      quantity: 1,
      unitPrice: 0,
      discountAmount: 0,
      taxRate: defaultGstRate,
      taxAmount: 0,
      lineTotal: 0,
      privateLabel: false,
      privateLabelName: '',
      specialInstructions: '',
      additionalSpecs: '',
    },
  ]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId),
    [customers, customerId]
  );

  const computedItems = useMemo(
    () =>
      items.map((item) => {
        const calc = calculateOrderItemTotals(item, gstEnabled);
        return { ...item, taxAmount: calc.taxAmount, lineTotal: calc.lineTotal };
      }),
    [items, gstEnabled]
  );

  const totals = useMemo(
    () => calculateOrderTotals(computedItems, gstEnabled),
    [computedItems, gstEnabled]
  );

  const handleSelectProduct = (index: number, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (!prod) return { ...item, productId };
        const isWholesale =
          (customerMode === 'existing'
            ? selectedCustomer?.category
            : newCustomer.category) !== 'Retailer';
        return {
          ...item,
          productId: prod.id,
          productName: prod.name,
          quality: prod.qualities[0] || item.quality,
          colour: prod.availableColours[0] || item.colour,
          unitPrice: isWholesale ? prod.wholesalePrice : prod.retailPrice,
          estimatedUnitCost: prod.estimatedCostPrice,
          taxRate: prod.gstRate ?? defaultGstRate,
        };
      })
    );
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}-${prev.length}`,
        productId: '',
        productName: '',
        length: 75,
        breadth: 60,
        height: 6,
        sizeUnit: 'inches',
        quality: DEFAULT_QUALITIES[0],
        colour: DEFAULT_COLOURS[0],
        quantity: 1,
        unitPrice: 0,
        discountAmount: 0,
        taxRate: defaultGstRate,
        taxAmount: 0,
        lineTotal: 0,
        privateLabel: false,
        privateLabelName: '',
        specialInstructions: '',
        additionalSpecs: '',
      },
    ]);
  };

  const removeItem = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !profile) {
      toast('Firebase not configured', 'Connect Firebase before creating orders.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      let resolvedCustomerId = customerId;
      let resolvedAddress = deliveryAddress;

      if (customerMode === 'new') {
        const custParsed = customerSchema.safeParse(newCustomer);
        if (!custParsed.success) {
          toast('Invalid Customer', custParsed.error.issues[0]?.message, 'error');
          setSubmitting(false);
          return;
        }
        const now = new Date().toISOString();
        const docRef = await addDoc(collection(db, 'customers'), {
          ...custParsed.data,
          totalOrders: 0,
          totalPurchaseValue: 0,
          totalPaid: 0,
          outstandingBalance: 0,
          active: true,
          createdAt: now,
          updatedAt: now,
          createdBy: profile.uid,
        });
        resolvedCustomerId = docRef.id;
        if (!resolvedAddress) resolvedAddress = newCustomer.address;
      } else if (selectedCustomer && !resolvedAddress) {
        resolvedAddress = selectedCustomer.address;
      }

      const payload = {
        customerId: resolvedCustomerId,
        items: computedItems,
        orderDate,
        expectedDeliveryDate,
        priority,
        onHold,
        holdReason: onHold ? holdReason : undefined,
        deliveryMethod,
        deliveryAddress: resolvedAddress,
        paymentMethod: advancePayment > 0 ? paymentMethod : undefined,
        advancePayment,
        assignedDepartmentId: assignedDepartmentId || undefined,
        assignedWorkerIds,
        notes,
      };

      const parsed = createOrderSchema.safeParse(payload);
      if (!parsed.success) {
        toast('Validation Error', parsed.error.issues[0]?.message, 'error');
        setSubmitting(false);
        return;
      }

      await createOrderTransaction({ db, actor: profile, input: parsed.data });
      toast('Order Created', 'Order saved and assigned workers notified in real time.', 'success');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create order';
      toast('Order Creation Failed', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create New Manufacturing Order"
      subtitle="Supports multiple mattress specifications, dynamic GST totals, and real-time worker assignment"
      maxWidth="max-w-4xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Customer Selection */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              1. Customer Details
            </h3>
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setCustomerMode('existing')}
                className={`rounded px-2.5 py-1 font-medium ${
                  customerMode === 'existing'
                    ? 'bg-blue-700 text-white'
                    : 'bg-white text-slate-600 border border-slate-300'
                }`}
              >
                Existing Customer
              </button>
              <button
                type="button"
                onClick={() => setCustomerMode('new')}
                className={`rounded px-2.5 py-1 font-medium ${
                  customerMode === 'new'
                    ? 'bg-blue-700 text-white'
                    : 'bg-white text-slate-600 border border-slate-300'
                }`}
              >
                + New Customer
              </button>
            </div>
          </div>

          {customerMode === 'existing' ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <Label>Select Customer *</Label>
                <Select
                  value={customerId}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    const found = customers.find((c) => c.id === e.target.value);
                    if (found && !deliveryAddress) setDeliveryAddress(found.address);
                  }}
                >
                  <option value="">-- Choose customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.businessName ? `${c.businessName} (${c.name})` : c.name} - {c.category}
                    </option>
                  ))}
                </Select>
              </div>
              {selectedCustomer && (
                <div className="rounded border border-slate-200 bg-white p-2.5 text-xs text-slate-600">
                  <p className="font-medium text-slate-900">{selectedCustomer.phone}</p>
                  <p>{selectedCustomer.address}</p>
                  <p className="mt-1 text-amber-700">
                    Outstanding Balance: {formatCurrency(selectedCustomer.outstandingBalance, currency)}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <Label>Contact Name *</Label>
                <Input
                  value={newCustomer.name}
                  onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
                />
              </div>
              <div>
                <Label>Business Name</Label>
                <Input
                  value={newCustomer.businessName}
                  onChange={(e) =>
                    setNewCustomer({ ...newCustomer, businessName: e.target.value })
                  }
                />
              </div>
              <div>
                <Label>Phone Number *</Label>
                <Input
                  value={newCustomer.phone}
                  onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
                />
              </div>
              <div>
                <Label>Category</Label>
                <Select
                  value={newCustomer.category}
                  onChange={(e) =>
                    setNewCustomer({
                      ...newCustomer,
                      category: e.target.value as CustomerCategory,
                    })
                  }
                >
                  {CUSTOMER_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="md:col-span-2">
                <Label>Address *</Label>
                <Input
                  value={newCustomer.address}
                  onChange={(e) => {
                    setNewCustomer({ ...newCustomer, address: e.target.value });
                    setDeliveryAddress(e.target.value);
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Mattress Line Items */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              2. Mattress Specifications ({items.length})
            </h3>
            <Button type="button" variant="outline" size="sm" onClick={addItem}>
              <Plus className="h-3.5 w-3.5" />
              Add Mattress Item
            </Button>
          </div>

          {computedItems.map((item, idx) => (
            <div
              key={item.id}
              className="rounded-lg border border-slate-200 bg-white p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Item #{idx + 1}</span>
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <div className="md:col-span-2">
                  <Label>Product *</Label>
                  <Select
                    value={item.productId}
                    onChange={(e) => handleSelectProduct(idx, e.target.value)}
                  >
                    <option value="">-- Select Product --</option>
                    {products
                      .filter((p) => !p.archived && p.available)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku})
                        </option>
                      ))}
                  </Select>
                </div>

                <div>
                  <Label>Size Preset</Label>
                  <Select
                    value=""
                    onChange={(e) => {
                      const preset = STANDARD_MATTRESS_SIZES.find(
                        (s) => s.label === e.target.value
                      );
                      if (!preset) return;
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx
                            ? {
                                ...it,
                                length: preset.length,
                                breadth: preset.breadth,
                                height: preset.height,
                              }
                            : it
                        )
                      );
                    }}
                  >
                    <option value="">Custom dimensions</option>
                    {STANDARD_MATTRESS_SIZES.map((s) => (
                      <option key={s.label} value={s.label}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label>Quantity *</Label>
                  <Input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, quantity: Number(e.target.value) || 1 } : it
                        )
                      )
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                <div>
                  <Label>Length ({item.sizeUnit})</Label>
                  <Input
                    type="number"
                    value={item.length}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, length: Number(e.target.value) || 0 } : it
                        )
                      )
                    }
                  />
                </div>
                <div>
                  <Label>Breadth</Label>
                  <Input
                    type="number"
                    value={item.breadth}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, breadth: Number(e.target.value) || 0 } : it
                        )
                      )
                    }
                  />
                </div>
                <div>
                  <Label>Height</Label>
                  <Input
                    type="number"
                    value={item.height}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, height: Number(e.target.value) || 0 } : it
                        )
                      )
                    }
                  />
                </div>
                <div>
                  <Label>Quality</Label>
                  <Select
                    value={item.quality}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, quality: e.target.value } : it))
                      )
                    }
                  >
                    {DEFAULT_QUALITIES.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Colour</Label>
                  <Select
                    value={item.colour}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, colour: e.target.value } : it))
                      )
                    }
                  >
                    {DEFAULT_COLOURS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Unit Price ({currency})</Label>
                  <Input
                    type="number"
                    min={0}
                    value={item.unitPrice}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, unitPrice: Number(e.target.value) || 0 } : it
                        )
                      )
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="flex items-center gap-2 pt-4">
                  <input
                    id={`pl-${item.id}`}
                    type="checkbox"
                    checked={item.privateLabel}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, privateLabel: e.target.checked } : it
                        )
                      )
                    }
                  />
                  <label htmlFor={`pl-${item.id}`} className="text-xs font-medium text-slate-700">
                    Private Label
                  </label>
                  {item.privateLabel && (
                    <Input
                      placeholder="Label name"
                      value={item.privateLabelName || ''}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, privateLabelName: e.target.value } : it
                          )
                        )
                      }
                    />
                  )}
                </div>
                <div>
                  <Label>Special Instructions</Label>
                  <Input
                    placeholder="Corner rounding, firm edge, etc."
                    value={item.specialInstructions || ''}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, specialInstructions: e.target.value } : it
                        )
                      )
                    }
                  />
                </div>
                <div className="text-right pt-4 text-xs">
                  <span className="text-slate-500">Line Total: </span>
                  <span className="text-sm font-bold text-slate-900">
                    {formatCurrency(item.lineTotal, currency)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Order Schedule, Assignment & Payment */}
        <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-3">
          <div>
            <Label>Order Date</Label>
            <Input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          </div>
          <div>
            <Label>Expected Delivery Date</Label>
            <Input
              type="date"
              value={expectedDeliveryDate}
              onChange={(e) => setExpectedDeliveryDate(e.target.value)}
            />
          </div>
          <div>
            <Label>Priority</Label>
            <Select
              value={priority}
              onChange={(e) => setPriority(e.target.value as OrderPriority)}
            >
              {ORDER_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Delivery Method</Label>
            <Select
              value={deliveryMethod}
              onChange={(e) => setDeliveryMethod(e.target.value as DeliveryMethod)}
            >
              <option value="Porter">Porter</option>
              <option value="Self Pickup">Self Pickup</option>
            </Select>
          </div>
          <div className="md:col-span-2">
            <Label>Delivery Address *</Label>
            <Input
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Factory pickup or full delivery address"
            />
          </div>

          <div>
            <Label>Assign Department</Label>
            <Select
              value={assignedDepartmentId}
              onChange={(e) => setAssignedDepartmentId(e.target.value)}
            >
              <option value="">-- Select Department --</option>
              {departments
                .filter((d) => d.active)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label>Assign Worker</Label>
            <Select
              value={assignedWorkerIds[0] || ''}
              onChange={(e) =>
                setAssignedWorkerIds(e.target.value ? [e.target.value] : [])
              }
            >
              <option value="">-- Unassigned --</option>
              {workers
                .filter((w) => w.active && w.role === 'worker')
                .map((w) => (
                  <option key={w.uid} value={w.uid}>
                    {w.displayName} ({w.departmentName || 'No Dept'})
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label>Advance Payment ({currency})</Label>
            <div className="flex gap-2">
              <Input
                type="number"
                min={0}
                value={advancePayment}
                onChange={(e) => setAdvancePayment(Number(e.target.value) || 0)}
              />
              <Select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="md:col-span-2">
            <Label>Additional Notes</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="order-hold"
              type="checkbox"
              checked={onHold}
              onChange={(e) => setOnHold(e.target.checked)}
            />
            <label htmlFor="order-hold" className="text-xs font-medium text-slate-700">
              Place Order On Hold
            </label>
          </div>
        </div>

        {/* Dynamic Totals Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50 px-5 py-3">
          <div className="flex flex-wrap gap-6 text-xs text-slate-700">
            <span>
              Items: <strong>{totals.itemCount}</strong>
            </span>
            <span>
              Total Qty: <strong>{totals.totalQuantity}</strong>
            </span>
            <span>
              Subtotal: <strong>{formatCurrency(totals.subtotal, currency)}</strong>
            </span>
            <span>
              Tax: <strong>{formatCurrency(totals.taxTotal, currency)}</strong>
            </span>
            <span className="text-sm text-blue-900">
              Grand Total: <strong>{formatCurrency(totals.grandTotal, currency)}</strong>
            </span>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Submitting Order...' : 'SUBMIT ORDER'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
