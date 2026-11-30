/**
 * SALE cart — the Sale tab flow (customer details first, then products).
 * Kept completely separate from the home and referral carts: its own zustand
 * store, its own AsyncStorage key ("herbeco-cart-sale") and its own items.
 * Prices are the normal (base) prices.
 */

import { createCartStore } from './cartStoreFactory';
import { getPriceForFlow } from '../utils/pricing';
import type { Product } from '../types';

export const useSaleCart = createCartStore('herbeco-cart-sale');

/** Adds a product to the SALE cart at the normal (base) price. */
export function addSaleProduct(product: Product, quantity: number): void {
  const unitPrice = getPriceForFlow(product.price, 'home');
  useSaleCart.getState().addToCart(product, quantity, unitPrice);
}
