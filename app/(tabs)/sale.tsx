/**
 * Sale tab — the Home flow with the customer entered FIRST.
 *
 * The tab starts with a customer gate (name + phone). Once they are saved the
 * same product list / cart / bill / PDF sharing used by Home appears, and the
 * customer details go on the invoice. It uses its own SALE cart, so it never
 * mixes with the Home or Referral carts.
 */

import { router } from 'expo-router';
import React from 'react';
import { addSaleProduct, useSaleCart } from '../../store/saleCartStore';
import { useSaleSession } from '../../store/saleSession';
import { useProductStore } from '../../store/productStore';
import { ProductListScreen } from '../../components/ProductListScreen';
import { CustomerGateScreen } from '../../components/CustomerGateScreen';
import { showToast } from '../../components/Toast';

export default function SaleTab() {
  const products = useProductStore((s) => s.products);
  const items = useSaleCart((s) => s.items);
  const customer = useSaleSession((s) => s.customer);

  if (!customer) {
    return (
      <CustomerGateScreen
        onClose={() => router.replace('/(tabs)')}
        onContinue={(next) => {
          useSaleSession.getState().setCustomer(next);
          showToast(`Sale for ${next.name}`);
        }}
      />
    );
  }

  return (
    <ProductListScreen
      flow="sale"
      products={products}
      items={items}
      customerName={customer.name}
      onChangeCustomer={() => {
        useSaleSession.getState().clearCustomer();
        showToast('Enter the new customer');
      }}
      addProduct={(product, quantity) => {
        addSaleProduct(product, quantity);
        showToast('Added to sale cart');
      }}
      setQuantity={useSaleCart.getState().setQuantity}
      increment={useSaleCart.getState().increment}
      decrement={useSaleCart.getState().decrement}
    />
  );
}
