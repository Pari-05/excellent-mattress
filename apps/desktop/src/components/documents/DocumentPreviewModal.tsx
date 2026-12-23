import React from 'react';
import { Printer } from 'lucide-react';
import type { BusinessSettings, DocumentType, Order, PaymentRecord } from '@mms/shared-types';
import { Button, Modal } from '@/components/ui/primitives';
import { formatCurrency, formatDate } from '@/lib/utils';

export function DocumentPreviewModal({
  open,
  onClose,
  documentType,
  documentNumber,
  order,
  payment,
  settings,
}: {
  open: boolean;
  onClose: () => void;
  documentType: DocumentType;
  documentNumber: string;
  order: Order | null;
  payment?: PaymentRecord | null;
  settings: BusinessSettings | null;
}) {
  if (!order) return null;

  const businessName = settings?.businessName || 'EXCELLENT CREATION';
  const businessAddress = settings?.address || 'Industrial Estate, Phase II';
  const businessPhone = settings?.phone || '';
  const businessGstin = settings?.gstin;
  const currency = settings?.currencySymbol || '₹';

  const titles: Record<DocumentType, string> = {
    payment_receipt: 'CUSTOMER PAYMENT RECEIPT',
    order_confirmation: 'ORDER CONFIRMATION RECEIPT',
    packing_slip: 'A5 FACTORY PACKING SLIP',
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titles[documentType]}
      subtitle={`Document #${documentNumber}`}
      maxWidth={documentType === 'packing_slip' ? 'max-w-xl' : 'max-w-3xl'}
    >
      <div className="space-y-4">
        <div className="no-print flex items-center justify-end gap-2">
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print / Save as PDF
          </Button>
        </div>

        <div
          className={
            documentType === 'packing_slip'
              ? 'printable-document mx-auto max-w-[148mm] rounded-lg border border-slate-300 bg-white p-5 text-xs'
              : 'printable-document rounded-lg border border-slate-300 bg-white p-6 text-sm'
          }
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div>
              {settings?.logoUrl && (
                <img src={settings.logoUrl} alt={businessName} className="mb-2 h-10 object-contain" />
              )}
              <h1 className="text-lg font-bold text-slate-900">{businessName}</h1>
              <p className="text-xs text-slate-600">{businessAddress}</p>
              {businessPhone && <p className="text-xs text-slate-600">Phone: {businessPhone}</p>}
              {businessGstin && documentType !== 'packing_slip' && (
                <p className="text-xs font-medium text-slate-700">GSTIN: {businessGstin}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                {titles[documentType]}
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900">{documentNumber}</p>
              <p className="text-xs text-slate-500">Order: {order.orderNumber}</p>
              <p className="text-xs text-slate-500">Date: {formatDate(new Date().toISOString())}</p>
            </div>
          </div>

          {/* Customer / Delivery Block */}
          <div className="mt-4 grid grid-cols-2 gap-4 rounded-md bg-slate-50 p-3 text-xs">
            <div>
              <p className="font-semibold uppercase text-slate-500">
                {documentType === 'packing_slip' ? 'Customer / Dispatch To' : 'Billed To'}
              </p>
              <p className="mt-1 font-semibold text-slate-900">
                {order.customerBusinessName || order.customerName}
              </p>
              <p className="text-slate-600">{order.customerName}</p>
              {documentType !== 'packing_slip' && (
                <p className="text-slate-600">Phone: {order.customerPhone}</p>
              )}
              {order.customerGstin && documentType !== 'packing_slip' && (
                <p className="text-slate-600">GSTIN: {order.customerGstin}</p>
              )}
            </div>
            <div className="text-right">
              <p className="font-semibold uppercase text-slate-500">Delivery &amp; Schedule</p>
              <p className="mt-1 text-slate-700">Method: {order.deliveryMethod}</p>
              <p className="text-slate-700">Expected: {formatDate(order.expectedDeliveryDate)}</p>
              <p className="text-slate-700">Priority: {order.priority}</p>
              <p className="mt-1 text-slate-600">{order.deliveryAddress}</p>
            </div>
          </div>

          {/* Payment Receipt Specific Block */}
          {documentType === 'payment_receipt' && payment && (
            <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-emerald-900">Payment Received</p>
                  <p className="text-emerald-800">
                    Method: {payment.method}
                    {payment.referenceNumber ? ` • Ref: ${payment.referenceNumber}` : ''}
                  </p>
                  <p className="text-emerald-800">Payment Date: {formatDate(payment.paymentDate)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-emerald-800">Amount Paid</p>
                  <p className="text-xl font-bold text-emerald-900">
                    {formatCurrency(payment.amount, currency)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Items Table */}
          <table className="mt-4 w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-100 text-left font-semibold text-slate-700">
                <th className="p-2">Product</th>
                <th className="p-2">Dimensions</th>
                <th className="p-2">Quality / Colour</th>
                <th className="p-2 text-right">Qty</th>
                {documentType !== 'packing_slip' && (
                  <>
                    <th className="p-2 text-right">Rate</th>
                    <th className="p-2 text-right">Total</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td className="p-2">
                    <p className="font-medium text-slate-900">{item.productName}</p>
                    {item.privateLabel && (
                      <p className="text-[11px] text-blue-700">
                        Private Label: {item.privateLabelName || 'Yes'}
                      </p>
                    )}
                    {item.specialInstructions && (
                      <p className="text-[11px] text-amber-700">Note: {item.specialInstructions}</p>
                    )}
                  </td>
                  <td className="p-2 font-mono text-slate-700">
                    {item.length} × {item.breadth} × {item.height} {item.sizeUnit}
                  </td>
                  <td className="p-2 text-slate-700">
                    {item.quality} / {item.colour}
                  </td>
                  <td className="p-2 text-right font-semibold">{item.quantity}</td>
                  {documentType !== 'packing_slip' && (
                    <>
                      <td className="p-2 text-right">{formatCurrency(item.unitPrice, currency)}</td>
                      <td className="p-2 text-right font-medium">
                        {formatCurrency(item.lineTotal, currency)}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          {/* Financial Totals for Confirmation / Receipt */}
          {documentType !== 'packing_slip' && (
            <div className="mt-4 flex justify-end">
              <div className="w-64 space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span>{formatCurrency(order.subtotal, currency)}</span>
                </div>
                {order.discountTotal > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Discount:</span>
                    <span>-{formatCurrency(order.discountTotal, currency)}</span>
                  </div>
                )}
                {order.taxTotal > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>GST / Tax:</span>
                    <span>{formatCurrency(order.taxTotal, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-bold text-slate-900">
                  <span>Grand Total:</span>
                  <span>{formatCurrency(order.grandTotal, currency)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Amount Paid:</span>
                  <span>{formatCurrency(order.amountPaid, currency)}</span>
                </div>
                <div className="flex justify-between font-semibold text-red-700">
                  <span>Balance Due:</span>
                  <span>{formatCurrency(order.balanceDue, currency)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Packing Slip Production Details */}
          {documentType === 'packing_slip' && (
            <div className="mt-4 rounded border border-slate-200 p-3 text-xs">
              <p className="font-semibold text-slate-800">Production &amp; Packing Summary</p>
              <p className="mt-1 text-slate-600">
                Total Units: <strong>{order.totalQuantity}</strong> • Current Stage:{' '}
                <strong>{order.productionStage}</strong>
              </p>
              {order.notes && <p className="mt-1 text-slate-600">Order Notes: {order.notes}</p>}
            </div>
          )}

          {/* Signature Footer */}
          <div className="mt-8 flex items-end justify-between border-t border-slate-200 pt-4 text-xs text-slate-500">
            <div>
              <p>{settings?.termsAndConditions || 'Goods once manufactured are subject to factory inspection.'}</p>
            </div>
            <div className="text-center">
              <div className="mb-1 h-8 w-40 border-b border-slate-400" />
              <p className="font-medium text-slate-700">Authorized Signature</p>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
