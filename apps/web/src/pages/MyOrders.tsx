import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Clock, AlertCircle, RefreshCw } from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';
import { formatEGP } from '../lib/format';
import { getCurrentLang } from '../lib/localized';
import { getMyOrders } from '../lib/orderApi';
import SeoHead from '../components/SeoHead';

const STATUS_LABEL: Record<string, { ar: string; en: string }> = {
  PENDING_PAYMENT: { ar: 'في انتظار الدفع', en: 'Awaiting payment' },
  PENDING_PAYMENT_REVIEW: { ar: 'قيد المراجعة', en: 'Under review' },
  CONFIRMED: { ar: 'مؤكد', en: 'Confirmed' },
  PROCESSING: { ar: 'قيد المعالجة', en: 'Processing' },
  SHIPPED: { ar: 'تم الشحن', en: 'Shipped' },
  DELIVERED: { ar: 'تم التوصيل', en: 'Delivered' },
  CANCELLED: { ar: 'ملغى', en: 'Cancelled' },
  EXPIRED: { ar: 'منتهي الصلاحية', en: 'Expired' },
  RETURN_REQUESTED: { ar: 'طلب إرجاع', en: 'Return requested' },
  RETURNED: { ar: 'تم الإرجاع', en: 'Returned' },
  REFUNDED: { ar: 'تم الاسترداد', en: 'Refunded' },
};

const STATUS_HINT: Record<string, { ar: string; en: string }> = {
  PENDING_PAYMENT: { ar: 'ارفع إيصال الدفع علشان نبدأ نجهز طلبك', en: 'Upload your payment proof so we can start' },
  PENDING_PAYMENT_REVIEW: { ar: 'بنراجع الدفع دلوقتي', en: 'We are reviewing your payment' },
  CONFIRMED: { ar: 'تمت الموافقة على الطلب', en: 'Order approved' },
  PROCESSING: { ar: 'بنجهز طلبك', en: 'We are preparing your order' },
  SHIPPED: { ar: 'طلبك خرج للشحن', en: 'Your order is on its way' },
  DELIVERED: { ar: 'وصل طلبك، قيّم منتجاتك', en: 'Delivered, rate your products' },
  CANCELLED: { ar: 'تم إلغاء الطلب', en: 'Order cancelled' },
};

const STATUS_COLOR: Record<string, string> = {
  PENDING_PAYMENT: 'text-amber-700 bg-amber-50',
  PENDING_PAYMENT_REVIEW: 'text-amber-700 bg-amber-50',
  CONFIRMED: 'text-brand bg-brand/10',
  PROCESSING: 'text-blue-700 bg-blue-50',
  SHIPPED: 'text-blue-700 bg-blue-50',
  DELIVERED: 'text-green-700 bg-green-50',
  CANCELLED: 'text-red-700 bg-red-50',
  EXPIRED: 'text-red-700 bg-red-50',
  RETURN_REQUESTED: 'text-amber-700 bg-amber-50',
  RETURNED: 'text-muted bg-surface2',
  REFUNDED: 'text-muted bg-surface2',
};

export default function MyOrdersPage() {
  const { t } = useTranslation();
  const { lang } = useParams<{ lang: string }>();
  const currentLang = getCurrentLang(lang);
  const user = useAuthStore((state) => state.user);

  const ordersQuery = useQuery({
    queryKey: ['my-orders'],
    queryFn: () => getMyOrders({ page: 1, pageSize: 50 }),
    enabled: !!user,
  });

  if (!user) {
    return (
      <div className="container-page animate-fade-in py-10">
        <SeoHead title={t('orders.title')} />
        <h1 className="text-3xl font-bold text-content">{t('orders.title')}</h1>
        <div className="mt-10 rounded-3xl border border-amber-500/30 bg-amber-500/5 p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <p className="mt-3 text-sm text-amber-700">{t('orders.loginRequired')}</p>
          <Link to={`/${currentLang}/login`} className="btn-primary mt-6">{t('common.login')}</Link>
        </div>
      </div>
    );
  }

  if (ordersQuery.isLoading) {
    return (
      <div className="container-page animate-fade-in py-10">
        <SeoHead title={t('orders.title')} />
        <h1 className="text-3xl font-bold text-content">{t('orders.title')}</h1>
        <div className="mt-10 flex flex-col items-center"><RefreshCw className="h-6 w-6 animate-spin" /><p className="mt-3 text-muted">{t('cart.loading')}</p></div>
      </div>
    );
  }

  const orders = ordersQuery.data?.orders ?? [];

  return (
    <div className="container-page animate-fade-in py-10">
      <SeoHead title={t('orders.title')} />
      <div className="flex flex-col lg:flex-row gap-6 mb-8">
        <h1 className="text-3xl font-bold text-content">{t('orders.title')}</h1>
        <Link to={`/${currentLang}/catalog`} className="btn-outline self-start lg:self-end">
          {t('home.shopNow')}
        </Link>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line bg-surface/40 p-12 text-center">
          <Clock className="mx-auto h-16 w-16 text-brand/20" />
          <p className="mt-5 text-sm text-muted">{t('orders.empty')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isAr = currentLang === 'ar';
            const label = STATUS_LABEL[order.status]?.[isAr ? 'ar' : 'en'] || order.status;
            const hint = STATUS_HINT[order.status]?.[isAr ? 'ar' : 'en'];
            const needsPayment = order.status === 'PENDING_PAYMENT' || order.status === 'PENDING_PAYMENT_REVIEW';
            return (
              <div key={order.orderNumber} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-content" dir="ltr">{order.orderNumber}</div>
                    <div className="text-xs text-muted">{new Date(order.createdAt).toLocaleDateString(currentLang)}</div>
                  </div>
                  <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${STATUS_COLOR[order.status] ?? 'bg-surface2 text-muted'}`}>
                    {label}
                  </span>
                </div>
                {hint ? <p className="mt-2 text-sm text-muted">{hint}</p> : null}
                <ul className="mt-3 space-y-2">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 text-sm">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt="" className="h-10 w-10 rounded-lg bg-white object-contain" />
                      ) : (
                        <div className="h-10 w-10 rounded-lg bg-surface2" />
                      )}
                      <span className="flex-1 text-content">{isAr ? item.nameAr || item.nameEn : item.nameEn}</span>
                      <span className="text-muted" dir="ltr">×{item.qty}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                  <span className="font-bold text-brand" dir="ltr">{formatEGP(order.total, currentLang)}</span>
                  <div className="flex gap-2">
                    {needsPayment ? (
                      <Link to={`/${currentLang}/orders/${order.orderNumber}/pay`} className="btn-primary px-3 py-2 text-sm">
                        {t('orders.pay')}
                      </Link>
                    ) : null}
                    <Link to={`/${currentLang}/orders/${order.orderNumber}`} className="btn-outline px-3 py-2 text-sm">
                      {order.status === 'DELIVERED' ? (isAr ? 'تفاصيل وتقييم' : 'Details & rate') : t('orders.view')}
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
