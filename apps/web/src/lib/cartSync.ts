import type { CartItemDto } from '@engineering-lab/shared';
import { cartItemId, useCartStore, type CartItem } from '../stores/cart.store';
import { getCart, replaceCart } from './orderApi';

/**
 * The cart is kept locally (so guests and the drawer feel instant) and mirrored to the
 * server for logged-in users, because the cart page, checkout summary and order
 * placement all read the server cart.
 */
let hydratedUser: string | null = null;
let hydrating: Promise<void> | null = null;

function toCartItem(item: CartItemDto): CartItem {
  const product = item.product;
  return {
    id: cartItemId(item.productId, item.variantId),
    productId: item.productId,
    slug: product.slug,
    nameAr: product.nameAr,
    nameEn: product.nameEn,
    imageUrl: product.primaryImage?.url ?? null,
    price: product.price,
    priceDelta: 0,
    compareAtPrice: product.compareAtPrice,
    variantId: item.variantId,
    variantNameAr: null,
    variantNameEn: null,
    sku: product.sku,
    qty: item.qty,
    maxStock: product.stock,
    isBundle: product.isBundle,
  };
}

export function ensureCartHydrated(userId: string): Promise<void> {
  if (hydratedUser === userId) return Promise.resolve();
  if (hydrating) return hydrating;
  hydrating = (async () => {
    // A brand-new device/session: pull the saved server cart into the local store.
    if (useCartStore.getState().items.length === 0) {
      try {
        const cart = await getCart();
        useCartStore.getState().hydrate(cart.items.map(toCartItem));
      } catch {
        /* offline or not logged in yet: keep local cart */
      }
    }
    hydratedUser = userId;
  })().finally(() => {
    hydrating = null;
  });
  return hydrating;
}

export function resetCartSync(): void {
  hydratedUser = null;
}

export async function syncCartToServer(userId: string): Promise<void> {
  await ensureCartHydrated(userId);
  const items = useCartStore.getState().items;
  await replaceCart(items.map((item) => ({ productId: item.productId, variantId: item.variantId, qty: item.qty })));
}
