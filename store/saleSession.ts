/**
 * The customer entered at the start of a Sale-tab sale.
 *
 * The Sale tab asks for the name and phone number BEFORE the products, and
 * keeps them until the bill is generated (then they are cleared so the next
 * sale starts with a fresh customer screen).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Customer } from '../types';

interface SaleSessionState {
  customer: Customer | null;
  setCustomer: (customer: Customer) => void;
  clearCustomer: () => void;
}

export const useSaleSession = create<SaleSessionState>()(
  persist(
    (set) => ({
      customer: null,
      setCustomer: (customer) => set({ customer }),
      clearCustomer: () => set({ customer: null }),
    }),
    {
      name: 'herbeco-sale-customer',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
