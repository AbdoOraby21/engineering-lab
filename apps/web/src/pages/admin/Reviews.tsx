import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { api } from '../../lib/api';
import { getCurrentLang } from '../../lib/localized';
import { useUiStore } from '../../stores/ui.store';
import { useErrorMessage } from '../../lib/errors';

interface AdminReview {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  user: { id: string; name: string };
  product: { id: string; slug: string; nameAr: string; nameEn: string };
}

export default function ReviewsPage() {
  const { lang } = useParams<{ lang: string }>();
  const isAr = getCurrentLang(lang) === 'ar';
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const addToast = useUiStore((s) => s.addToast);
  const getErrorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');

  const reviews = useQuery({
    queryKey: ['admin-reviews', status],
    queryFn: async () =>
      (await api.get<{ data: { reviews: AdminReview[] } }>('/admin/reviews', { params: { status, pageSize: 50 } })).data.data.reviews,
  });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' | 'delete' }) =>
      action === 'delete' ? api.delete(`/admin/reviews/${id}`) : api.post(`/admin/reviews/${id}/${action}`),
    onSuccess: () => addToast(tr('تم', 'Done'), 'success'),
    onError: (error) => addToast(getErrorMessage(error), 'error'),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['admin-reviews'] }),
  });

  const tabs: { key: typeof status; ar: string; en: string }[] = [
    { key: 'PENDING', ar: 'بانتظار المراجعة', en: 'Pending' },
    { key: 'APPROVED', ar: 'المقبولة', en: 'Approved' },
    { key: 'REJECTED', ar: 'المرفوضة', en: 'Rejected' },
  ];

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-content">{tr('التقييمات', 'Reviews')}</h2>
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={status === tab.key ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setStatus(tab.key)}
          >
            {isAr ? tab.ar : tab.en}
          </button>
        ))}
      </div>
      {reviews.isError ? <p className="text-red-400">{tr('تعذر تحميل التقييمات', 'Could not load reviews')}</p> : null}
      {reviews.data?.length === 0 ? <p className="card p-6 text-sm text-muted">{tr('لا توجد تقييمات', 'No reviews')}</p> : null}
      {reviews.data?.map((review) => (
        <div key={review.id} className="card space-y-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-content">{isAr ? review.product.nameAr : review.product.nameEn}</p>
            <div className="flex">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className={`h-4 w-4 ${s <= review.rating ? 'fill-current text-amber-400' : 'text-line'}`} />
              ))}
            </div>
          </div>
          {review.title ? <p className="text-sm font-semibold text-content">{review.title}</p> : null}
          <p className="whitespace-pre-line text-sm text-muted">{review.comment}</p>
          <p className="text-xs text-muted">{review.user.name} · {new Date(review.createdAt).toLocaleDateString(isAr ? 'ar-EG' : 'en-GB')}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {review.status !== 'APPROVED' ? (
              <button type="button" className="btn-primary" disabled={act.isPending} onClick={() => act.mutate({ id: review.id, action: 'approve' })}>
                {tr('قبول ونشر', 'Approve')}
              </button>
            ) : null}
            {review.status !== 'REJECTED' ? (
              <button type="button" className="btn-secondary" disabled={act.isPending} onClick={() => act.mutate({ id: review.id, action: 'reject' })}>
                {tr('رفض', 'Reject')}
              </button>
            ) : null}
            <button
              type="button"
              className="btn-secondary text-red-500"
              disabled={act.isPending}
              onClick={() => {
                if (window.confirm(tr('حذف التقييم نهائيًا؟', 'Delete this review permanently?'))) act.mutate({ id: review.id, action: 'delete' });
              }}
            >
              {tr('حذف', 'Delete')}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
