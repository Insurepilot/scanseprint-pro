import { OrderStatus, PaymentStatus } from '@/lib/types';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const styles: Record<OrderStatus, string> = {
    queued: 'bg-amber-50 text-amber-700 border-amber-200',
    printing: 'bg-blue-50 text-blue-700 border-blue-200',
    printed: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    collected: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  const labels: Record<OrderStatus, string> = {
    queued: 'Queued',
    printing: 'Printing…',
    printed: 'Ready',
    collected: 'Collected',
    cancelled: 'Cancelled',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const styles: Record<PaymentStatus, string> = {
    pending: 'bg-slate-100 text-slate-600 border-slate-200',
    awaiting_verify: 'bg-orange-50 text-orange-700 border-orange-200',
    paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    failed: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  const labels: Record<PaymentStatus, string> = {
    pending: 'Unpaid',
    awaiting_verify: 'Verify UTR',
    paid: 'Paid',
    failed: 'Failed',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}
