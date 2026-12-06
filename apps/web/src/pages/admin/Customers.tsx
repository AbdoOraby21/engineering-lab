import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { getCurrentLang } from '../../lib/localized';

interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  emailVerified: boolean;
  isActive: boolean;
  createdAt: string;
  ordersCount: number;
}

export default function CustomersPage() {
  const { lang } = useParams<{ lang: string }>();
  const currentLang = getCurrentLang(lang);
  const tr = (ar: string, en: string) => (currentLang === 'ar' ? ar : en);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const users = useQuery({
    queryKey: ['admin-users', q, page],
    queryFn: async () =>
      (await api.get<{ data: { users: Customer[]; pagination: { total: number; totalPages: number } } }>('/admin/users', {
        params: { q: q.trim() || undefined, page, pageSize: 20 },
      })).data.data,
  });
  const totalPages = users.data?.pagination.totalPages ?? 1;

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">{tr('العملاء', 'Customers')} ({users.data?.pagination.total ?? '…'})</h2>
      <input className="input" placeholder={tr('ابحث بالاسم أو الإيميل أو الرقم', 'Search name, email or phone')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      {users.data?.users.map((u) => (
        <div key={u.id} className="card flex flex-wrap items-center gap-3 p-4 text-sm">
          <div className="min-w-[10rem] flex-1">
            <p className="font-semibold">{u.name} {u.role === 'ADMIN' ? <span className="rounded-full bg-brand/15 px-2 py-0.5 text-xs text-brand">{tr('أدمن', 'Admin')}</span> : null}</p>
            <p className="text-muted" dir="ltr">{u.email}</p>
            {u.phone ? <p className="text-muted" dir="ltr">{u.phone}</p> : null}
          </div>
          <span className="text-xs text-muted">{u.emailVerified ? tr('إيميل مفعّل', 'Verified') : tr('إيميل غير مفعّل', 'Unverified')}</span>
          <span>{tr('الطلبات', 'Orders')}: <b>{u.ordersCount}</b></span>
          <span className="text-xs text-muted">{new Date(u.createdAt).toLocaleDateString(currentLang)}</span>
        </div>
      ))}
      {totalPages > 1 ? (
        <div className="flex items-center justify-center gap-3 text-sm text-muted">
          <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr('السابق', 'Previous')}</button>
          <span>{page} / {totalPages}</span>
          <button type="button" className="btn-secondary" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>{tr('التالي', 'Next')}</button>
        </div>
      ) : null}
    </div>
  );
}
