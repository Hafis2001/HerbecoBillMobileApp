/**
 * Financial data — the cash & bank book behind Settings → Financial Data.
 *
 * The owner saves an opening balance for cash and for bank once; from then on
 * the book fills itself:
 *   + every saved bill's income, split into the cash and bank part it was paid
 *     with (cash / bank / split)
 *   − every expense, by the cash/bank it was paid from
 *   − every stock restock that captured a purchase price (from cash)
 *
 * Nothing is copied into a second table, so editing or deleting a bill, an
 * expense or a stock row is always reflected in the balances — there is no
 * ledger to fall out of sync.
 *
 * Only the opening balances are stored (table `finance_opening`, created in
 * store/db.ts), so they travel with the .db and .json backups like every other
 * table.
 */

import type { FinanceAccount, FinanceBook, FinanceEntry } from '../types';
import { getDatabase } from './db';
import { round2 } from '../utils/pricing';
import { fromBaseQty } from '../utils/stock';

interface OpeningRow {
  account: string;
  amount: number;
  updated_at_ms: number;
}

interface InvoiceRow {
  id: string;
  number: string;
  customer_name: string;
  grand_total: number;
  created_at_ms: number;
  payment_method: string | null;
  bank_amount: number | null;
  cash_amount: number | null;
}

interface ExpenseRow {
  id: string;
  description: string;
  amount: number;
  paid_via: string;
  category: string | null;
  created_at_ms: number;
}

interface PurchaseRow {
  id: string;
  qty_change: number;
  unit_price: number;
  supplier: string | null;
  note: string | null;
  created_at_ms: number;
  item_name: string;
  display_unit: string;
}

/** Runs a query but returns [] when the table is missing (older installs). */
async function tryAll<T>(
  db: Awaited<ReturnType<typeof getDatabase>>,
  sql: string,
): Promise<T[]> {
  try {
    return await db.getAllAsync<T>(sql);
  } catch {
    return [];
  }
}

const accountAmount = () => ({ income: 0, outcome: 0, balance: 0 });

/** Opening cash and bank amounts (0 when they were never saved). */
export async function getOpeningBalances(): Promise<{
  cash: number;
  bank: number;
  setAtMs: number | null;
}> {
  const db = await getDatabase();
  const rows = await tryAll<OpeningRow>(db, 'SELECT * FROM finance_opening');
  const cash = rows.find((row) => row.account === 'cash');
  const bank = rows.find((row) => row.account === 'bank');
  return {
    cash: round2(cash?.amount ?? 0),
    bank: round2(bank?.amount ?? 0),
    setAtMs: rows.length > 0 ? Math.max(...rows.map((row) => row.updated_at_ms)) : null,
  };
}

/** Saves (or replaces) the opening cash and bank balance in one transaction. */
export async function setOpeningBalances(cashAmount: number, bankAmount: number): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  const cash = round2(Math.max(0, cashAmount));
  const bank = round2(Math.max(0, bankAmount));

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO finance_opening (account, amount, updated_at_ms)
       VALUES ('cash', ?, ?)
       ON CONFLICT(account) DO UPDATE SET amount = excluded.amount, updated_at_ms = excluded.updated_at_ms`,
      cash,
      now,
    );
    await db.runAsync(
      `INSERT INTO finance_opening (account, amount, updated_at_ms)
       VALUES ('bank', ?, ?)
       ON CONFLICT(account) DO UPDATE SET amount = excluded.amount, updated_at_ms = excluded.updated_at_ms`,
      bank,
      now,
    );
  });
}

/**
 * How a bill was actually paid. Split bills carry both amounts; older bills
 * with no method recorded were saved as cash sales.
 */
function billSplit(row: InvoiceRow): { cash: number; bank: number } {
  const total = round2(row.grand_total);
  if (row.payment_method === 'bank') {
    return { cash: 0, bank: row.bank_amount && row.bank_amount > 0 ? round2(row.bank_amount) : total };
  }
  if (row.payment_method === 'split') {
    const bank = round2(Math.min(row.bank_amount ?? 0, total));
    const cash = round2(Math.min(row.cash_amount ?? 0, total - bank));
    return { cash, bank };
  }
  return { cash: row.cash_amount && row.cash_amount > 0 ? round2(row.cash_amount) : total, bank: 0 };
}

/**
 * The whole book: opening balances, every sale / expense / purchase turned into
 * a cash or bank line, and the resulting balances.
 */
export async function getFinanceBook(): Promise<FinanceBook> {
  const db = await getDatabase();

  const [opening, invoices, expenses, purchases] = await Promise.all([
    getOpeningBalances(),
    tryAll<InvoiceRow>(
      db,
      `SELECT id, number, customer_name, grand_total, created_at_ms, payment_method, bank_amount, cash_amount
         FROM invoices`,
    ),
    tryAll<ExpenseRow>(
      db,
      `SELECT id, description, amount, paid_via, category, created_at_ms FROM expenses`,
    ),
    tryAll<PurchaseRow>(
      db,
      `SELECT t.id, t.qty_change, t.unit_price, t.supplier, t.note, t.created_at_ms,
              s.name AS item_name, s.display_unit
         FROM stock_transactions t
         JOIN stock_items s ON s.id = t.item_id
        WHERE t.type = 'restock' AND t.unit_price IS NOT NULL AND t.unit_price > 0`,
    ),
  ]);

  const entries: FinanceEntry[] = [];

  for (const row of invoices) {
    const split = billSplit(row);
    if (split.cash > 0) {
      entries.push({
        id: `bill-${row.id}-cash`,
        dateMs: row.created_at_ms,
        kind: 'sale',
        account: 'cash',
        direction: 'in',
        label: `Bill ${row.number}`,
        detail: row.customer_name,
        amount: split.cash,
        ref: row.number,
      });
    }
    if (split.bank > 0) {
      entries.push({
        id: `bill-${row.id}-bank`,
        dateMs: row.created_at_ms,
        kind: 'sale',
        account: 'bank',
        direction: 'in',
        label: `Bill ${row.number}`,
        detail: row.customer_name,
        amount: split.bank,
        ref: row.number,
      });
    }
  }

  for (const row of expenses) {
    entries.push({
      id: `expense-${row.id}`,
      dateMs: row.created_at_ms,
      kind: 'expense',
      account: row.paid_via === 'bank' ? 'bank' : 'cash',
      direction: 'out',
      label: row.description,
      detail: row.category ?? 'Expense',
      amount: round2(row.amount),
      ref: row.category ?? 'Expense',
    });
  }

  for (const row of purchases) {
    // unit_price is per display unit, the ledger keeps base units (g / ml / pc).
    const cost = round2(fromBaseQty(row.qty_change, row.display_unit) * row.unit_price);
    if (cost <= 0) continue;
    entries.push({
      id: `purchase-${row.id}`,
      dateMs: row.created_at_ms,
      kind: 'purchase',
      account: 'cash',
      direction: 'out',
      label: `Purchase · ${row.item_name}`,
      detail: row.supplier || row.note || 'Stock restock',
      amount: cost,
      ref: row.item_name,
    });
  }

  entries.sort((a, b) => b.dateMs - a.dateMs);

  const cash = accountAmount();
  const bank = accountAmount();
  for (const entry of entries) {
    const bucket = entry.account === 'bank' ? bank : cash;
    if (entry.direction === 'in') bucket.income = round2(bucket.income + entry.amount);
    else bucket.outcome = round2(bucket.outcome + entry.amount);
  }
  cash.balance = round2(opening.cash + cash.income - cash.outcome);
  bank.balance = round2(opening.bank + bank.income - bank.outcome);

  return {
    openingSet: opening.setAtMs !== null,
    opening,
    cash,
    bank,
    entries,
    totals: {
      income: round2(cash.income + bank.income),
      outcome: round2(cash.outcome + bank.outcome),
      balance: round2(cash.balance + bank.balance),
    },
  };
}

/** Which account an entry moved money in, as a readable label. */
export function financeAccountLabel(account: FinanceAccount): string {
  return account === 'bank' ? 'Bank' : 'Cash';
}
