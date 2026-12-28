import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useErrorMessage } from '../../lib/errors';
import { formatEGP } from '../../lib/format';
import { getCurrentLang } from '../../lib/localized';
import { useUiStore } from '../../stores/ui.store';

interface AdminOrder {
  id: string;
  orderNumber: string;
  user: { name: string; email: string } | null;
  status: string;
  paymentMethod: string;
  total: number;
  customerNote: string | null;
  createdAt: string;
}
interface Proof {
  id: string;
  senderPhone: string;
  referenceNumber: string | null;
  amount: number;
  transferredAt: string;
  order: { orderNumber: string; total: number };
}

const STATUS_AR: Record<string, string> = {
  PENDING_PAYMENT: 'في انتظار الدفع',
  PENDING_PAYMENT_REVIEW: 'مراجعة الدفع',
  CONFIRMED: 'مؤكد',
  PROCESSING: 'قيد التجهيز',
  SHIPPED: 'تم الشحن',
  DELIVERED: 'تم التسليم',
  CANCELLED: 'ملغي',
  EXPIRED: 'منتهي',
  RETURN_REQUESTED: 'طلب إرجاع',
  RETURNED: 'مرتجع',
  REFUNDED: 'تم الاسترداد',
};
const NEXT: Record<string, string[]> = {
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
};

function ProofScreenshot({ proof }: { proof: Proof }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let objectUrl: string | null = null;
    api
      .get(`/orders/${proof.order.orderNumber}/payment-proofs/${proof.id}/screenshot`, { responseType: 'blob' })
      .then((response) => {
        objectUrl = URL.createObjectURL(response.data as Blob);
        setUrl(objectUrl);
      })
      .catch(() => setFailed(true));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [proof.id, proof.order.orderNumber]);
  if (failed) return <p className="text-xs text-muted">تعذر تحميل الإيصال</p>;
  if (!url) return <p className="text-xs text-muted">…</p>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      <img src={url} alt="" className="max-h-48 rounded-lg border border-line" />
    </a>
  );
}

export default function OrdersPage() {
  const { lang } = useParams<{ lang: string }>();
  const currentLang = getCurrentLang(lang);
  const isAr = currentLang === 'ar';
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const addToast = useUiStore((s) => s.addToast);
  const getErrorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-proofs'] });
  };
  const onError = (e: unknown) => addToast(getErrorMessage(e), 'error');

  const orders = useQuery({
    queryKey: ['admin-orders', status, page],
    queryFn: async () =>
      (await api.get<{ data: { orders: AdminOrder[]; pagination: { totalPages: number } } }>('/admin/orders', {
        params: { status: status || undefined, page, pageSize: 20 },
      })).data.data,
  });
  const proofs = useQuery({
    queryKey: ['admin-proofs'],
    queryFn: async () =>
      (await api.get<{ data: { proofs: Proof[] } }>('/admin/payment-proofs', { params: { status: 'SUBMITTED' } })).data.data.proofs,
    refetchInterval: 30_000,
  });

  const approve = useMutation({
    mutationFn: (id: string) => api.post(`/admin/payment-proofs/${id}/approve`),
    onSuccess: () => addToast(tr('تم قبول الدفع', 'Payment approved'), 'success'),
    onError,
    onSettled: refresh,
  });
  const reject = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post(`/admin/payment-proofs/${id}/reject`, { reason }),
    onSuccess: () => addToast(tr('تم رفض الإيصال', 'Proof rejected'), 'success'),
    onError,
    onSettled: refresh,
  });
  const move = useMutation({
    mutationFn: ({ id, to }: { id: string; to: string }) => api.patch(`/admin/orders/${id}/status`, { status: to }),
    onSuccess: () => addToast(tr('تم تحديث الطلب', 'Order updated'), 'success'),
    onError,
    onSettled: refresh,
  });

  const label = (s: string) => (isAr ? STATUS_AR[s] ?? s : s);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-xl font-bold">
          {tr('إيصالات دفع تنتظر المراجعة', 'Payment proofs awaiting review')} ({proofs.data?.length ?? '…'})
        </h2>
        {proofs.data?.length === 0 ? <p className="text-sm text-muted">{tr('لا يوجد شيء للمراجعة', 'Nothing to review')}</p> : null}
        {proofs.data?.map((proof) => (
          <div key={proof.id} className="card flex flex-wrap items-start gap-4 p-4">
            <ProofScreenshot proof={proof} />
            <div className="min-w-[12rem] flex-1 space-y-1 text-sm">
              <p className="font-semibold" dir="ltr">{proof.order.orderNumber}</p>
              <p>{tr('المبلغ المحوّل', 'Transferred')}: <b>{formatEGP(proof.amount, currentLang)}</b></p>
              <p className="text-muted">{tr('إجمالي الطلب', 'Order total')}: {formatEGP(proof.order.total, currentLang)}</p>
              <p className="text-muted" dir="ltr">{proof.senderPhone}{proof.referenceNumber ? ` · ${proof.referenceNumber}` : ''}</p>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn-primary" disabled={approve.isPending} onClick={() => approve.mutate(proof.id)}>
                {tr('قبول', 'Approve')}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={reject.isPending}
                onClick={() => {
                  const reason = window.prompt(tr('سبب الرفض؟', 'Reason for rejection?'));
                  if (reason?.trim()) reject.mutate({ id: proof.id, reason: reason.trim() });
                }}
              >
                {tr('رفض', 'Reject')}
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{tr('كل الطلبات', 'All orders')}</h2>
          <select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">{tr('كل الحالات', 'All statuses')}</option>
            {Object.keys(STATUS_AR).map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </select>
        </div>
        {orders.data?.orders.length === 0 ? <p className="text-sm text-muted">{tr('لا توجد طلبات بعد', 'No orders yet')}</p> : null}
        {orders.data?.orders.map((order) => (
          <div key={order.id} className="card flex flex-wrap items-center gap-3 p-4 text-sm">
            <div className="min-w-[10rem] flex-1">
              <p className="font-semibold" dir="ltr">{order.orderNumber}</p>
              <p className="text-muted">{order.user?.name} · <span dir="ltr">{order.user?.email}</span></p>
              <p className="text-xs text-muted">{new Date(order.createdAt).toLocaleString(currentLang)}</p>
            </div>
            <span className="rounded-full border border-line px-3 py-1 text-xs">{label(order.status)}</span>
            <b>{formatEGP(order.total, currentLang)}</b>
            <div className="flex gap-2">
              {(NEXT[order.status] ?? []).map((to) => (
                <button
                  key={to}
                  type="button"
                  className={to === 'CANCELLED' ? 'btn-secondary' : 'btn-primary'}
                  disabled={move.isPending}
                  onClick={() => {
                    if (to !== 'CANCELLED' || window.confirm(tr('إلغاء الطلب؟', 'Cancel this order?'))) move.mutate({ id: order.id, to });
                  }}
                >
                  {label(to)}
                </button>
              ))}
            </div>
            {order.customerNote ? (
              <p className="w-full whitespace-pre-wrap break-words rounded-lg border border-line bg-surface/30 p-3" dir="auto">
                <b>{tr('ملاحظات العميل: ', 'Customer note: ')}</b>{order.customerNote}
              </p>
            ) : null}
          </div>
        ))}
        {(orders.data?.pagination.totalPages ?? 1) > 1 ? (
          <div className="flex items-center justify-center gap-3 text-sm text-muted">
            <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr('السابق', 'Previous')}</button>
            <span>{page} / {orders.data?.pagination.totalPages}</span>
            <button type="button" className="btn-secondary" disabled={page >= (orders.data?.pagination.totalPages ?? 1)} onClick={() => setPage(page + 1)}>{tr('التالي', 'Next')}</button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
