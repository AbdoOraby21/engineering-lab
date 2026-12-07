import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminProductCardDto, AdminProductListResult, CategoryDto } from '@engineering-lab/shared';
import { api } from '../../lib/api';
import { useErrorMessage } from '../../lib/errors';
import { getCurrentLang } from '../../lib/localized';
import { useUiStore } from '../../stores/ui.store';

function flattenCategories(list: CategoryDto[]): CategoryDto[] {
  return list.flatMap((c) => (c.children.length ? flattenCategories(c.children) : [c]));
}

async function uploadImage(productId: string, file: File) {
  const body = new FormData();
  body.append('image', file);
  await api.post(`/admin/products/${productId}/images`, body, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

/** Prices are typed in pounds and stored in piasters. */
const toPiasters = (value: string) => Math.round(Number(value) * 100);

function useTools() {
  const { lang } = useParams<{ lang: string }>();
  const isAr = getCurrentLang(lang) === 'ar';
  const addToast = useUiStore((state) => state.addToast);
  const getErrorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  return {
    isAr,
    tr: (ar: string, en: string) => (isAr ? ar : en),
    ok: (message: string) => addToast(message, 'success'),
    fail: (error: unknown) => addToast(getErrorMessage(error), 'error'),
    refresh: () => queryClient.invalidateQueries({ queryKey: ['admin-products'] }),
  };
}

function ProductRow({ product }: { product: AdminProductCardDto }) {
  const { isAr, tr, ok, fail, refresh } = useTools();
  const [price, setPrice] = useState(String(product.price / 100));
  const [stock, setStock] = useState(String(product.stock));
  const [active, setActive] = useState(product.isActive);
  const [minQty, setMinQty] = useState(String(product.minOrderQty ?? 1));

  const save = useMutation({
    mutationFn: async () => {
      await api.patch(`/admin/products/${product.id}`, {
        price: toPiasters(price),
        isActive: active,
        minOrderQty: Math.max(1, Math.floor(Number(minQty) || 1)),
      });
      const delta = Number(stock) - product.stock;
      if (delta !== 0) {
        await api.post(`/admin/products/${product.id}/stock-adjustments`, { delta });
      }
    },
    onSuccess: () => ok(tr('تم الحفظ', 'Saved')),
    onError: fail,
    onSettled: refresh,
  });
  const upload = useMutation({
    mutationFn: (file: File) => uploadImage(product.id, file),
    onSuccess: () => ok(tr('تم رفع الصورة', 'Image uploaded')),
    onError: fail,
    onSettled: refresh,
  });

  return (
    <form
      className="card flex flex-wrap items-end gap-3 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      {product.primaryImage ? (
        <img src={product.primaryImage.url} alt="" className="h-14 w-14 rounded-lg bg-white object-contain" />
      ) : (
        <div className="h-14 w-14 rounded-lg bg-surface2" />
      )}
      <div className="min-w-[10rem] flex-1">
        <p className="text-sm font-semibold text-content">{isAr ? product.nameAr : product.nameEn}</p>
        <p className="text-xs text-muted" dir="ltr">{product.sku}</p>
        <label className="link cursor-pointer text-xs">
          {upload.isPending ? '…' : tr('إضافة صورة', 'Add image')}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload.mutate(file);
              event.target.value = '';
            }}
          />
        </label>
      </div>
      <label className="w-28 text-xs text-muted">
        {tr('السعر (جنيه)', 'Price (EGP)')}
        <input className="input mt-1" type="number" min="0" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      <label className="w-24 text-xs text-muted">
        {tr('الكمية', 'Stock')}
        <input className="input mt-1" type="number" min="0" step="1" required value={stock} onChange={(e) => setStock(e.target.value)} />
      </label>
      <label className="w-28 text-xs text-muted">
        {tr('أقل كمية للطلب', 'Min order qty')}
        <input className="input mt-1" type="number" min="1" step="1" required value={minQty} onChange={(e) => setMinQty(e.target.value)} />
      </label>
      <label className="flex items-center gap-2 pb-3 text-xs text-muted">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        {tr('ظاهر', 'Visible')}
      </label>
      <button type="submit" className="btn-primary" disabled={save.isPending}>
        {tr('حفظ', 'Save')}
      </button>
    </form>
  );
}

function NewProductForm({ categories, onDone }: { categories: CategoryDto[]; onDone: () => void }) {
  const { isAr, tr, ok, fail, refresh } = useTools();

  const create = useMutation({
    mutationFn: async (data: FormData) => {
      const text = (key: string) => String(data.get(key) ?? '').trim();
      const response = await api.post<{ data: { product: { id: string } } }>('/admin/products', {
        nameAr: text('nameAr'),
        nameEn: text('nameEn'),
        sku: `EL-${Date.now().toString(36).toUpperCase()}`,
        categoryId: text('categoryId'),
        price: toPiasters(text('price')),
        stock: Number(text('stock')),
        minOrderQty: Math.max(1, Math.floor(Number(text('minOrderQty')) || 1)),
        descriptionAr: text('descriptionAr'),
        descriptionEn: text('descriptionEn'),
        isActive: true,
        isNew: true,
      });
      const file = data.get('image');
      if (file instanceof File && file.size > 0) {
        // The product already exists, so a failed upload must not look like a failed save.
        await uploadImage(response.data.data.product.id, file).catch(fail);
      }
    },
    onSuccess: () => {
      ok(tr('تمت إضافة المنتج', 'Product added'));
      void refresh();
      onDone();
    },
    onError: fail,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate(new FormData(event.currentTarget));
  }

  return (
    <form className="card grid gap-3 p-4 text-xs text-muted md:grid-cols-2" onSubmit={submit}>
      <label>{tr('الاسم بالعربي', 'Arabic name')}<input name="nameAr" className="input mt-1" dir="rtl" required minLength={2} /></label>
      <label>{tr('الاسم بالإنجليزي', 'English name')}<input name="nameEn" className="input mt-1" dir="ltr" required minLength={2} /></label>
      <label>
        {tr('القسم', 'Category')}
        <select name="categoryId" className="input mt-1" required defaultValue="">
          <option value="" disabled>—</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{isAr ? c.nameAr : c.nameEn}</option>
          ))}
        </select>
      </label>
      <label>{tr('الصورة', 'Image')}<input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="input mt-1" /></label>
      <label>{tr('السعر (جنيه)', 'Price (EGP)')}<input name="price" type="number" min="0.01" step="0.01" className="input mt-1" required /></label>
      <label>{tr('الكمية', 'Stock')}<input name="stock" type="number" min="0" step="1" className="input mt-1" required /></label>
      <label>{tr('أقل كمية للطلب', 'Min order qty')}<input name="minOrderQty" type="number" min="1" step="1" defaultValue={1} className="input mt-1" required /></label>
      <label>{tr('الوصف بالعربي', 'Arabic description')}<textarea name="descriptionAr" className="input mt-1" dir="rtl" rows={3} required /></label>
      <label>{tr('الوصف بالإنجليزي', 'English description')}<textarea name="descriptionEn" className="input mt-1" dir="ltr" rows={3} required /></label>
      <button type="submit" className="btn-primary md:col-span-2" disabled={create.isPending}>
        {tr('إضافة المنتج', 'Add product')}
      </button>
    </form>
  );
}

export default function ProductsPage() {
  const { tr } = useTools();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);

  const products = useQuery({
    queryKey: ['admin-products', search, page],
    queryFn: async () => {
      const response = await api.get<{ data: AdminProductListResult }>('/admin/products', {
        params: { q: search.trim() || undefined, page, pageSize: 20 },
      });
      return response.data.data;
    },
  });
  const categories = useQuery({
    queryKey: ['admin-categories'],
    queryFn: async () => {
      const response = await api.get<{ data: { categories: CategoryDto[] } }>('/admin/categories');
      return flattenCategories(response.data.data.categories);
    },
  });
  const totalPages = products.data?.pagination.totalPages ?? 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-content">
          {tr('المنتجات', 'Products')} ({products.data?.pagination.total ?? '…'})
        </h2>
        <button type="button" className="btn-primary" onClick={() => setAdding((value) => !value)}>
          {adding ? tr('إغلاق', 'Close') : tr('+ منتج جديد', '+ New product')}
        </button>
      </div>
      {adding ? <NewProductForm categories={categories.data ?? []} onDone={() => setAdding(false)} /> : null}
      <input
        className="input"
        placeholder={tr('ابحث بالاسم أو الكود', 'Search by name or SKU')}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(1);
        }}
      />
      {products.isError ? <p className="text-red-400">{tr('تعذر تحميل المنتجات', 'Could not load products')}</p> : null}
      {products.data?.items.map((product) => (
        // Remount when the server values change so the inputs never show stale numbers.
        <ProductRow key={`${product.id}-${product.price}-${product.stock}-${product.isActive}-${product.minOrderQty ?? 1}`} product={product} />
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
