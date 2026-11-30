/**
 * Evening sales report — the day's totals, payment split and every product
 * sold, rendered as a PDF and shared through the OS share sheet (WhatsApp,
 * email, files…).
 *
 * Everything is read from the saved bills in local SQLite, so the report is a
 * record of what was actually billed today.
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { InvoiceRecord, Unit } from '../types';
import { BUSINESS } from './billTemplate';
import { formatINR, formatQuantity } from './format';
import { getLogoDataUri } from './pdf';
import { round2 } from './pricing';

const { documentDirectory, EncodingType } = FileSystem;

const startOfDayMs = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const formatDay = (date: Date): string =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);

const formatTime = (ms: number): string =>
  new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).format(
    new Date(ms),
  );

export interface DailyProductLine {
  name: string;
  unit: Unit;
  quantity: number;
  revenue: number;
}

export interface DailyReport {
  date: Date;
  dateLabel: string;
  generatedAt: string;
  bills: InvoiceRecord[];
  totalSales: number;
  subtotal: number;
  discounts: number;
  gst: number;
  cash: number;
  bank: number;
  homeSales: number;
  saleSales: number;
  referralSales: number;
  products: DailyProductLine[];
}

/** Builds today's report from the full bill list. */
export function buildDailyReport(records: InvoiceRecord[], date: Date = new Date()): DailyReport {
  const dayStart = startOfDayMs(date);
  const dayEnd = dayStart + 86400000;

  const bills = records
    .filter((r) => r.createdAtMs >= dayStart && r.createdAtMs < dayEnd)
    .sort((a, b) => a.createdAtMs - b.createdAtMs);

  let subtotal = 0;
  let discounts = 0;
  let gst = 0;
  let cash = 0;
  let bank = 0;
  let homeSales = 0;
  let saleSales = 0;
  let referralSales = 0;

  const byProduct = new Map<string, DailyProductLine>();

  for (const bill of bills) {
    subtotal = round2(subtotal + bill.subtotal);
    discounts = round2(discounts + (bill.discount ?? 0));
    gst = round2(gst + bill.gst);

    if (bill.paymentMethod === 'bank') {
      bank = round2(bank + (bill.bankAmount > 0 ? bill.bankAmount : bill.grandTotal));
    } else if (bill.paymentMethod === 'split') {
      bank = round2(bank + bill.bankAmount);
      cash = round2(cash + bill.cashAmount);
    } else {
      cash = round2(cash + (bill.cashAmount > 0 ? bill.cashAmount : bill.grandTotal));
    }

    if (bill.type === 'referral') referralSales = round2(referralSales + bill.grandTotal);
    else if (bill.type === 'sale') saleSales = round2(saleSales + bill.grandTotal);
    else homeSales = round2(homeSales + bill.grandTotal);

    for (const item of bill.items) {
      const key = `${item.name}|${item.unit}`;
      const line = byProduct.get(key) ?? {
        name: item.name,
        unit: item.unit,
        quantity: 0,
        revenue: 0,
      };
      line.quantity += item.quantity;
      line.revenue = round2(line.revenue + item.unitPrice * item.quantity);
      byProduct.set(key, line);
    }
  }

  const products = [...byProduct.values()].sort((a, b) => b.revenue - a.revenue);

  return {
    date,
    dateLabel: formatDay(date),
    generatedAt: formatTime(Date.now()),
    bills,
    totalSales: round2(bills.reduce((sum, b) => sum + b.grandTotal, 0)),
    subtotal,
    discounts,
    gst,
    cash,
    bank,
    homeSales,
    saleSales,
    referralSales,
    products,
  };
}

const esc = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const paymentLabel = (bill: InvoiceRecord): string => {
  if (bill.paymentMethod === 'bank') return 'Bank / UPI';
  if (bill.paymentMethod === 'split') return 'Split';
  return 'Cash';
};

/** A4 report HTML for expo-print. */
export function buildDailyReportHtml(report: DailyReport, logoDataUri: string | null): string {
  const billRows = report.bills
    .map(
      (bill, index) => `
        <tr class="${index % 2 === 0 ? 'even' : 'odd'}">
          <td class="center">${index + 1}</td>
          <td class="center">${esc(formatTime(bill.createdAtMs))}</td>
          <td>${esc(bill.number)}</td>
          <td>${esc(bill.customerName || '—')}</td>
          <td class="center">${bill.items.length}</td>
          <td class="center">${esc(paymentLabel(bill))}</td>
          <td class="right strong">${esc(formatINR(bill.grandTotal))}</td>
        </tr>`,
    )
    .join('');

  const productRows = report.products
    .map(
      (item, index) => `
        <tr class="${index % 2 === 0 ? 'even' : 'odd'}">
          <td class="center">${index + 1}</td>
          <td>${esc(item.name)}</td>
          <td class="center">${esc(formatQuantity(item.quantity, item.unit))}</td>
          <td class="right strong">${esc(formatINR(item.revenue))}</td>
        </tr>`,
    )
    .join('');

  const emptyRows = '<tr><td colspan="7" class="center muted">No bills today.</td></tr>';

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Helvetica', 'Arial', sans-serif;
    color: #1C2B24;
    font-size: 12px;
    padding: 24px;
    background: #FFFFFF;
  }
  .page { width: 100%; max-width: 760px; margin: 0 auto; }

  .brand-band {
    background: #1F6F43; color: #FFFFFF; border-radius: 14px;
    padding: 18px 22px; display: flex; align-items: center; justify-content: space-between;
  }
  .logo-plate {
    background: #FFFFFF; border-radius: 12px; padding: 5px 8px;
    display: flex; align-items: center; justify-content: center;
  }
  .logo { height: 54px; width: auto; max-width: 180px; object-fit: contain; display: block; }
  .brand-name { font-size: 20px; font-weight: bold; letter-spacing: 2px; }
  .brand-tagline { font-size: 10px; color: #A8D5A2; margin-top: 2px; }
  .brand-right { text-align: right; font-size: 10px; line-height: 1.7; color: #E7F1E5; }

  .title-row { margin: 22px 4px 4px; }
  .title { font-size: 18px; font-weight: bold; letter-spacing: 2px; color: #1F6F43; }
  .subtitle { font-size: 11px; color: #6B7C74; margin: 2px 4px 16px; }

  .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 4px 16px; }
  .kpi {
    flex: 1 1 30%; border: 1px solid #E4EDE6; border-radius: 10px;
    padding: 10px 12px; background: #F7F9F5;
  }
  .kpi .label { font-size: 9px; letter-spacing: 1.4px; text-transform: uppercase; color: #6B7C74; }
  .kpi .value { font-size: 16px; font-weight: bold; color: #1F6F43; margin-top: 3px; }
  .kpi .value.gold { color: #C9A227; }

  .section-title {
    font-size: 11px; font-weight: bold; letter-spacing: 1.4px;
    text-transform: uppercase; color: #1F6F43; margin: 18px 4px 8px;
  }

  table { width: 100%; border-collapse: collapse; margin: 0 4px; }
  th {
    background: #1F6F43; color: #FFFFFF; text-align: left; padding: 8px 9px;
    font-size: 9px; letter-spacing: 0.8px; text-transform: uppercase;
  }
  td { padding: 8px 9px; border-bottom: 1px solid #EDF3EE; font-size: 11px; }
  tr.even td { background: #F7F9F5; }
  tr.odd td { background: #FFFFFF; }
  .center { text-align: center; }
  .right { text-align: right; }
  .strong { font-weight: bold; }
  .muted { color: #6B7C74; }

  .total-band {
    margin: 16px 4px 0; background: #C9A227; color: #FFFFFF;
    border-radius: 10px; padding: 12px 16px; display: flex;
    align-items: center; justify-content: space-between;
  }
  .total-band .label { font-size: 11px; letter-spacing: 1px; text-transform: uppercase; }
  .total-band .value { font-size: 18px; font-weight: bold; }

  .footer { margin-top: 28px; text-align: center; color: #6B7C74; font-size: 10px; line-height: 1.6; }
</style>
</head>
<body>
  <div class="page">
    <div class="brand-band">
      <div>
        ${
          logoDataUri
            ? `<div class="logo-plate"><img class="logo" src="${logoDataUri}" alt="${esc(BUSINESS.name)}" /></div>`
            : `<div class="brand-name">${esc(BUSINESS.name)}</div>
               <div class="brand-tagline">${esc(BUSINESS.tagline)}</div>`
        }
      </div>
      <div class="brand-right">
        ${esc(BUSINESS.address)}<br/>
        ${esc(BUSINESS.phone)}<br/>
        GSTIN: ${esc(BUSINESS.gstin)}
      </div>
    </div>

    <div class="title-row"><div class="title">DAILY SALES REPORT</div></div>
    <div class="subtitle">${esc(report.dateLabel)} · generated at ${esc(report.generatedAt)}</div>

    <div class="kpis">
      <div class="kpi">
        <div class="label">Total sales</div>
        <div class="value">${esc(formatINR(report.totalSales))}</div>
      </div>
      <div class="kpi">
        <div class="label">Bills</div>
        <div class="value">${report.bills.length}</div>
      </div>
      <div class="kpi">
        <div class="label">Cash received</div>
        <div class="value">${esc(formatINR(report.cash))}</div>
      </div>
      <div class="kpi">
        <div class="label">Bank / UPI</div>
        <div class="value">${esc(formatINR(report.bank))}</div>
      </div>
      <div class="kpi">
        <div class="label">Discounts</div>
        <div class="value gold">${esc(formatINR(report.discounts))}</div>
      </div>
      <div class="kpi">
        <div class="label">GST collected</div>
        <div class="value">${esc(formatINR(report.gst))}</div>
      </div>
    </div>

    <div class="section-title">Bills today</div>
    <table>
      <thead>
        <tr>
          <th style="width:5%">#</th>
          <th style="width:12%">Time</th>
          <th style="width:18%">Bill</th>
          <th>Customer</th>
          <th style="width:9%">Items</th>
          <th style="width:15%">Payment</th>
          <th style="width:17%">Amount</th>
        </tr>
      </thead>
      <tbody>${billRows || emptyRows}</tbody>
    </table>

    <div class="section-title">Products sold</div>
    <table>
      <thead>
        <tr>
          <th style="width:5%">#</th>
          <th>Product</th>
          <th style="width:22%">Quantity</th>
          <th style="width:22%">Revenue</th>
        </tr>
      </thead>
      <tbody>${
        productRows ||
        '<tr><td colspan="4" class="center muted">No products sold today.</td></tr>'
      }</tbody>
    </table>

    <div class="total-band">
      <span class="label">Day total</span>
      <span class="value">${esc(formatINR(report.totalSales))}</span>
    </div>

    <div class="footer">
      Home ${esc(formatINR(report.homeSales))} · Sale ${esc(formatINR(report.saleSales))} · Referral ${esc(
        formatINR(report.referralSales),
      )}<br/>
      ${esc(BUSINESS.name)} · ${esc(BUSINESS.tagline)} · This is a computer generated report.
    </div>
  </div>
</body>
</html>`;
}

/** File-safe date, e.g. 2026-11-20. */
const fileDate = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;

/**
 * Renders today's report and opens the share sheet with the PDF.
 * Returns false when there is nothing to report or sharing is unavailable.
 */
export async function shareDailyReportPdf(
  records: InvoiceRecord[],
  date: Date = new Date(),
): Promise<boolean> {
  const report = buildDailyReport(records, date);
  if (report.bills.length === 0) return false;

  const available = await Sharing.isAvailableAsync().catch(() => false);
  if (!available) return false;

  const logo = await getLogoDataUri().catch(() => null);
  const html = buildDailyReportHtml(report, logo);
  const shareOptions = {
    mimeType: 'application/pdf',
    dialogTitle: `Daily report ${fileDate(date)}.pdf`,
    UTI: 'com.adobe.pdf',
  } as const;

  // Prefer a file inside the app's document directory (Expo Go can share it).
  let uri: string | null = null;
  if (documentDirectory) {
    try {
      const dir = `${documentDirectory}reports/`;
      const info = await FileSystem.getInfoAsync(dir);
      if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const path = `${dir}daily-report-${fileDate(date)}.pdf`;
      const { base64 } = await Print.printToFileAsync({ html, base64: true });
      if (base64) {
        await FileSystem.writeAsStringAsync(path, base64, { encoding: EncodingType.Base64 });
        uri = path;
      }
    } catch (e) {
      console.log('could not save the daily report', e);
    }
  }

  try {
    if (!uri) {
      const printed = await Print.printToFileAsync({ html });
      uri = printed.uri;
    }
    await Sharing.shareAsync(uri, shareOptions);
    return true;
  } catch (e) {
    console.log('could not share the daily report', e);
    return false;
  }
}
