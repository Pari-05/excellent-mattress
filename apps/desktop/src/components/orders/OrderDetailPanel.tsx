import React, { useMemo, useState } from 'react';
import {
  advanceProductionStageTransaction,
  generateDocumentTransaction,
  recordPaymentTransaction,
} from '@mms/shared-firebase';
import { doc, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Printer,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  PRODUCTION_STAGE_SEQUENCE,
  STAGE_ALLOWED_NEXT,
} from '@mms/shared-constants';
import { canTransitionProductionStage } from '@mms/shared-validation';
import type {
  BusinessSettings,
  Department,
  DocumentType,
  Order,
  PaymentMethod,
  PaymentRecord,
  ProductionHistoryEntry,
  ProductionStage,
  UserProfile,
} from '@mms/shared-types';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Badge, Button, Card, CardContent, CardHeader, Input, Label, Select } from '@/components/ui/primitives';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import { DocumentPreviewModal } from '@/components/documents/DocumentPreviewModal';

export function OrderDetailPanel({
  order,
  history,
  payments,
  departments,
  workers,
  settings,
  onClose,
}: {
  order: Order;
  history: ProductionHistoryEntry[];
  payments: PaymentRecord[];
  departments: Department[];
  workers: UserProfile[];
  settings: BusinessSettings | null;
  onClose: () => void;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const isAdmin = profile?.role === 'admin';
  const isAdminOrManager = isAdmin || profile?.role === 'manager';
  const currency = settings?.currencySymbol || '₹';

  const [busyStage, setBusyStage] = useState(false);
  const [overrideStage, setOverrideStage] = useState<ProductionStage | ''>('');
  const [overrideReason, setOverrideReason] = useState('');
  const [payAmount, setPayAmount] = useState<number>(order.balanceDue);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payRef, setPayRef] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{
    type: DocumentType;
    number: string;
    payment?: PaymentRecord;
  } | null>(null);

  const orderHistory = useMemo(
    () => history.filter((h) => h.orderId === order.id),
    [history, order.id]
  );

  const orderPayments = useMemo(
    () => payments.filter((p) => p.orderId === order.id),
    [payments, order.id]
  );

  const activeDepartments = useMemo(() => departments.filter((d) => d.active), [departments]);

  const sequentialNextStages = useMemo(() => {
    if (!profile) return [];
    const candidates = STAGE_ALLOWED_NEXT[order.productionStage] ?? [];
    const completedSet = new Set(orderHistory.map((h) => h.toStage));

    return candidates.filter((target) => {
      if (completedSet.has(target)) return false;
      if (isAdminOrManager) return true;
      const assignedToWorker =
        order.assignedWorkerIds.includes(profile.uid) ||
        (profile.departmentId && order.assignedDepartmentId === profile.departmentId);
      if (!assignedToWorker) return false;
      return canTransitionProductionStage({
        currentStage: order.productionStage,
        targetStage: target,
        actor: profile,
        overrideRequested: false,
      }).allowed;
    });
  }, [order, orderHistory, profile, isAdminOrManager]);

  const currentStageIndex = PRODUCTION_STAGE_SEQUENCE.indexOf(order.productionStage);

  const formatStageActionLabel = (stage: ProductionStage): string => {
    switch (stage) {
      case 'Accepted':
        return 'Accept Task';
      case 'Cutting':
        return 'Start Cutting';
      case 'Cutting Completed':
        return 'Complete Cutting';
      case 'Stitching':
        return 'Start Stitching';
      case 'Stitching Completed':
        return 'Complete Stitching';
      case 'Packing':
        return 'Start Packing';
      case 'Packing Completed':
        return 'Complete Packing';
      case 'Quality Checked':
        return 'Quality Checked';
      case 'Ready for Dispatch':
        return 'Ready for Dispatch';
      case 'Dispatched':
        return 'Mark Dispatched';
      default:
        return stage;
    }
  };

  const handleAdvanceStage = async (
    targetStage: ProductionStage,
    overrideRequested = false,
    notes?: string
  ) => {
    if (!db || !profile) return;
    if (overrideRequested && (!notes || notes.trim().length < 3)) {
      toast('Reason Required', 'Enter a mandatory reason for manager override.', 'error');
      return;
    }
    setBusyStage(true);
    try {
      await advanceProductionStageTransaction({
        db,
        actor: profile,
        orderId: order.id,
        targetStage,
        overrideRequested,
        notes,
      });
      toast('Stage Updated', `Order ${order.orderNumber} moved to ${targetStage}`, 'success');
      if (overrideRequested) {
        setOverrideStage('');
        setOverrideReason('');
      }
    } catch (err: unknown) {
      toast('Stage Update Blocked', err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusyStage(false);
    }
  };

  const handleAssignWorker = async (workerUid: string, deptId: string) => {
    if (!db) return;
    const worker = workers.find((w) => w.uid === workerUid);
    const dept = departments.find((d) => d.id === deptId);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        assignedDepartmentId: deptId || null,
        assignedDepartmentName: dept?.name || null,
        assignedWorkerIds: workerUid ? [workerUid] : [],
        assignedWorkerNames: worker ? [worker.displayName] : [],
        updatedAt: new Date().toISOString(),
      });
      toast('Assignment Updated', 'Worker assignment synced in real time.', 'success');
    } catch (err: unknown) {
      toast('Assignment Failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !profile || payAmount <= 0) return;
    setRecordingPay(true);
    try {
      const res = await recordPaymentTransaction({
        db,
        actor: profile,
        input: {
          orderId: order.id,
          amount: payAmount,
          type: 'payment',
          method: payMethod,
          referenceNumber: payRef || undefined,
          paymentDate: new Date().toISOString().slice(0, 10),
          idempotencyKey: `pay-${order.id}-${Date.now()}`,
        },
      });
      toast(
        'Payment Recorded',
        `Receipt ${res.payment.receiptNumber || ''} generated.`,
        'success'
      );
      setPayRef('');
    } catch (err: unknown) {
      toast('Payment Error', err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setRecordingPay(false);
    }
  };

  const handleOpenDocument = async (type: DocumentType, payment?: PaymentRecord) => {
    if (type === 'payment_receipt' && payment?.receiptNumber) {
      setPreviewDoc({ type, number: payment.receiptNumber, payment });
      return;
    }
    if (!db || !profile) return;
    try {
      const receipt = await generateDocumentTransaction({
        db,
        actor: profile,
        orderId: order.id,
        documentType: type,
      });
      setPreviewDoc({ type, number: receipt.documentNumber });
    } catch (err: unknown) {
      toast('Document Error', err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Order Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900">{order.orderNumber}</h2>
            <Badge
              tone={
                order.priority === 'Urgent'
                  ? 'red'
                  : order.priority === 'Semi-Urgent'
                    ? 'amber'
                    : 'neutral'
              }
            >
              {order.priority}
            </Badge>
            <Badge tone="blue">{order.productionStage}</Badge>
            <Badge tone={order.orderStatus === 'Completed' ? 'green' : 'neutral'}>
              {order.orderStatus}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Order Date: {formatDate(order.orderDate)} • Expected Delivery:{' '}
            <strong>{formatDate(order.expectedDeliveryDate)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(isAdmin || profile?.permissions.includes('print_packing_slips')) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleOpenDocument('packing_slip')}
            >
              <Printer className="h-3.5 w-3.5" />
              Packing Slip
            </Button>
          )}
          {isAdmin && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleOpenDocument('order_confirmation')}
            >
              <FileText className="h-3.5 w-3.5" />
              Confirmation
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>

      {/* TWO-COLUMN STRUCTURED LAYOUT */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN (Items, Payments, Production Timeline, Activity History) */}
        <div className="space-y-4 lg:col-span-7">
          {/* 1 & 2. Order Items & Mattress Specifications */}
          <Card>
            <CardHeader className="py-2.5 px-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Order Items &amp; Mattress Specifications ({order.totalQuantity} units)
              </h3>
            </CardHeader>
            <CardContent className="divide-y divide-slate-100 p-0">
              {order.items.map((item, idx) => (
                <div key={item.id} className="flex items-start justify-between gap-3 px-4 py-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-slate-900">
                      #{idx + 1} {item.productName} × {item.quantity}
                    </p>
                    <p className="text-slate-600">
                      Size:{' '}
                      <strong>
                        {item.length} × {item.breadth} × {item.height} {item.sizeUnit}
                      </strong>{' '}
                      • {item.quality} • {item.colour}
                    </p>
                    {item.privateLabel && (
                      <p className="text-blue-700">
                        Private Label: {item.privateLabelName || 'Yes'}
                      </p>
                    )}
                    {item.specialInstructions && (
                      <p className="text-amber-700">Note: {item.specialInstructions}</p>
                    )}
                  </div>
                  {isAdmin && (
                    <div className="text-right shrink-0">
                      <p className="text-slate-500">{formatCurrency(item.unitPrice, currency)}/ea</p>
                      <p className="font-bold text-slate-900">
                        {formatCurrency(item.lineTotal, currency)}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {/* 3 & 4. Payment Summary & Transactions (Admin Only) */}
          {isAdmin && (
            <Card>
              <CardHeader className="py-2.5 px-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Payment Summary &amp; Transactions
                </h3>
              </CardHeader>
              <CardContent className="space-y-3 p-4">
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs">
                  <div>
                    <p className="text-slate-500">Order Value</p>
                    <p className="text-sm font-bold text-slate-900">
                      {formatCurrency(order.grandTotal, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Collected</p>
                    <p className="text-sm font-bold text-emerald-700">
                      {formatCurrency(order.amountPaid, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Balance Due</p>
                    <p className="text-sm font-bold text-red-700">
                      {formatCurrency(order.balanceDue, currency)}
                    </p>
                  </div>
                </div>

                {order.balanceDue > 0 && (
                  <form
                    onSubmit={handleRecordPayment}
                    className="grid grid-cols-1 gap-2 rounded-md border border-slate-200 p-2.5 sm:grid-cols-4"
                  >
                    <Input
                      type="number"
                      min={1}
                      max={order.balanceDue}
                      value={payAmount}
                      onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                      placeholder="Amount"
                    />
                    <Select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </Select>
                    <Input
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="Ref / UTR"
                    />
                    <Button type="submit" size="sm" disabled={recordingPay}>
                      <CreditCard className="h-3.5 w-3.5" />
                      {recordingPay ? 'Saving...' : 'Record'}
                    </Button>
                  </form>
                )}

                <div className="divide-y divide-slate-100 text-xs">
                  {orderPayments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-medium text-slate-900">
                          {p.paymentNumber} • {p.method} ({formatDate(p.paymentDate)})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {p.receiptNumber || 'No receipt'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-emerald-700">
                          {formatCurrency(p.amount, currency)}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenDocument('payment_receipt', p)}
                        >
                          <Printer className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                  {orderPayments.length === 0 && (
                    <p className="py-2 text-center text-slate-400">No payments recorded yet.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* 5. Production Timeline & Next Action */}
          <Card>
            <CardHeader className="py-2.5 px-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Production Timeline
              </h3>
            </CardHeader>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap gap-1.5">
                {PRODUCTION_STAGE_SEQUENCE.map((st, idx) => {
                  const isCompleted = idx < currentStageIndex;
                  const isCurrent = idx === currentStageIndex;
                  return (
                    <span
                      key={st}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium border ${
                        isCurrent
                          ? 'bg-[#2454D6] text-white border-[#2454D6]'
                          : isCompleted
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-50 text-slate-400 border-slate-200'
                      }`}
                    >
                      {isCompleted ? '✓ ' : ''}
                      {st}
                    </span>
                  );
                })}
              </div>

              {sequentialNextStages.length > 0 && (
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {sequentialNextStages.map((stage) => (
                    <Button
                      key={stage}
                      size="md"
                      disabled={busyStage}
                      onClick={() => handleAdvanceStage(stage, false)}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {formatStageActionLabel(stage)}
                    </Button>
                  ))}
                </div>
              )}

              {isAdminOrManager && (
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                    Manager Override (Audited)
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <Select
                      value={overrideStage}
                      onChange={(e) => setOverrideStage(e.target.value as ProductionStage)}
                    >
                      <option value="">-- Jump stage --</option>
                      {PRODUCTION_STAGE_SEQUENCE.filter((s) => s !== order.productionStage).map(
                        (s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        )
                      )}
                    </Select>
                    <Input
                      placeholder="Mandatory reason *"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!overrideStage || overrideReason.trim().length < 3 || busyStage}
                      onClick={() =>
                        overrideStage && handleAdvanceStage(overrideStage, true, overrideReason)
                      }
                    >
                      Apply Override
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 6. Activity History */}
          <Card>
            <CardHeader className="py-2.5 px-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Activity History ({orderHistory.length})
              </h3>
            </CardHeader>
            <CardContent className="space-y-2 p-4 text-xs">
              {orderHistory.length === 0 ? (
                <p className="text-slate-400">No stage transitions recorded yet.</p>
              ) : (
                orderHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-b-0"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        {h.toStage}
                        {h.fromStage ? ` (from ${h.fromStage})` : ''} -{' '}
                        <UserCheck className="inline h-3 w-3" /> {h.performedByName}
                      </p>
                      {h.notes && <p className="text-[11px] text-amber-700">Reason: {h.notes}</p>}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(h.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN (Customer, Contact, Delivery, Assignment, Notes, Quick Actions) */}
        <div className="space-y-4 lg:col-span-5">
          {/* 1 & 2. Customer & Contact Information */}
          <Card>
            <CardHeader className="py-2.5 px-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Customer &amp; Contact
              </h3>
            </CardHeader>
            <CardContent className="space-y-1.5 p-4 text-xs">
              <p className="text-sm font-bold text-slate-900">
                {order.customerBusinessName || order.customerName}
              </p>
              <p className="text-slate-600">Contact: {order.customerName}</p>
              {isAdmin && <p className="text-slate-600">Phone: {order.customerPhone}</p>}
              <p className="text-slate-600">Category: {order.customerCategory}</p>
              {isAdmin && order.customerGstin && (
                <p className="text-slate-600">GSTIN: {order.customerGstin}</p>
              )}
            </CardContent>
          </Card>

          {/* 3. Delivery Information */}
          <Card>
            <CardHeader className="py-2.5 px-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Delivery Information
              </h3>
            </CardHeader>
            <CardContent className="space-y-1.5 p-4 text-xs">
              <p className="text-slate-700">
                Method: <strong>{order.deliveryMethod}</strong>
              </p>
              <p className="text-slate-700">
                Expected: <strong>{formatDate(order.expectedDeliveryDate)}</strong>
              </p>
              <p className="text-slate-600">{order.deliveryAddress}</p>
            </CardContent>
          </Card>

          {/* 4 & 5. Assigned Department & Worker */}
          {(isAdminOrManager || profile?.permissions.includes('assign_orders')) && (
            <Card>
              <CardHeader className="py-2.5 px-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Department &amp; Worker Assignment
                </h3>
              </CardHeader>
              <CardContent className="space-y-3 p-4">
                <div>
                  <Label>Assigned Department</Label>
                  <Select
                    value={order.assignedDepartmentId || ''}
                    onChange={(e) =>
                      handleAssignWorker(order.assignedWorkerIds[0] || '', e.target.value)
                    }
                  >
                    <option value="">-- Select Department --</option>
                    {activeDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Assigned Worker</Label>
                  <Select
                    value={order.assignedWorkerIds[0] || ''}
                    onChange={(e) =>
                      handleAssignWorker(e.target.value, order.assignedDepartmentId || '')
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
              </CardContent>
            </Card>
          )}

          {/* 6. Order Notes */}
          <Card>
            <CardHeader className="py-2.5 px-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Order Notes
              </h3>
            </CardHeader>
            <CardContent className="p-4 text-xs text-slate-600">
              {order.notes || 'No additional notes for this order.'}
            </CardContent>
          </Card>

          {/* 7. Quick Actions */}
          <Card>
            <CardHeader className="py-2.5 px-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Quick Actions
              </h3>
            </CardHeader>
            <CardContent className="space-y-2 p-4">
              {(isAdmin || profile?.permissions.includes('print_packing_slips')) && (
                <Button
                  className="w-full"
                  variant="outline"
                  size="sm"
                  onClick={() => handleOpenDocument('packing_slip')}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Generate A5 Packing Slip
                </Button>
              )}
              {isAdmin && (
                <>
                  <Button
                    className="w-full"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenDocument('order_confirmation')}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Generate Order Confirmation
                  </Button>
                  <Button
                    className="w-full"
                    variant="outline"
                    size="sm"
                    disabled={orderPayments.length === 0}
                    onClick={() =>
                      orderPayments[0] && handleOpenDocument('payment_receipt', orderPayments[0])
                    }
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {orderPayments.length > 0 ? 'Print Payment Receipt' : 'No Payment Recorded'}
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {previewDoc && (
        <DocumentPreviewModal
          open={Boolean(previewDoc)}
          onClose={() => setPreviewDoc(null)}
          documentType={previewDoc.type}
          documentNumber={previewDoc.number}
          order={order}
          payment={previewDoc.payment}
          settings={settings}
        />
      )}
    </div>
  );
}
