import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../stores/auth.store';
import { useCartStore } from '../stores/cart.store';
import { ensureCartHydrated, resetCartSync, syncCartToServer } from '../lib/cartSync';

/** Mirrors the local cart to the server whenever it changes while logged in. */
export function useCartSync(): void {
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const items = useCartStore((state) => state.items);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) {
      resetCartSync();
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          await ensureCartHydrated(userId);
          if (cancelled) return;
          await syncCartToServer(userId);
          void queryClient.invalidateQueries({ queryKey: ['cart'] });
          void queryClient.invalidateQueries({ queryKey: ['checkout-summary'] });
        } catch {
          /* the cart/checkout pages sync again before reading */
        }
      })();
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [userId, items, queryClient]);
}
