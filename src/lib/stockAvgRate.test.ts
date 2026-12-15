import { beforeEach, describe, expect, it } from 'bun:test';
import seedData from '../seed-data.json';
import type { Invoice, StockItem } from '../types';

// Ensure in-memory localStorage for node/bun test environment
const store = new Map<string, string>();
if (typeof globalThis.localStorage === 'undefined') {
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    },
    configurable: true,
  });
}

const {
  computeEffectiveStockRate,
  computeAllTimeAvgRateForItem,
  storageService,
  cleanStockQty,
  cleanStockRate,
} = await import('./storage');

const makeStockItem = (overrides: Partial<StockItem> = {}): StockItem => ({
  id: 'stk-test-1',
  category: 'android',
  nameBn: 'টেস্ট বোর্ড',
  nameEn: 'Test Board',
  code: 'AND-901',
  quantity: 0,
  unit: 'pcs',
  purchaseRate: 0,
  purchaseAvgRate: 0,
  saleRate: 0,
  minAlertQty: 5,
  lastUpdated: '2026-12-01',
  ...overrides,
});

const makeInvoice = (overrides: Partial<Invoice> = {}): Invoice => ({
  id: `inv-${Math.random().toString(36).slice(2, 8)}`,
  invoiceNo: 'RSR-PUR-001',
  type: 'general',
  mode: 'purchase',
  date: '2026-12-01',
  partyName: 'Test Party',
  items: [],
  subtotal: 0,
  discount: 0,
  previousDue: 0,
  netInvoiceAmount: 0,
  totalAmount: 0,
  paidAmount: 0,
  dueAmount: 0,
  paymentMethod: 'cash',
  status: 'paid',
  createdAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

describe('stock weighted average rate & quantity calculations', () => {
  beforeEach(() => {
    store.clear();
    localStorage.setItem('rsr_invoices_v1', '[]');
    localStorage.setItem('rsr_stock_v1', '[]');
    localStorage.setItem('rsr_parties_v1', '[]');
  });

  it('matches all seed-data stock items with purchase history to computeAllTimeAvgRateForItem', () => {
    const stock = (seedData as { stock: StockItem[] }).stock;
    const invoices = (seedData as { invoices: Invoice[] }).invoices;

    let checked = 0;
    for (const item of stock) {
      const computed = computeAllTimeAvgRateForItem(item, invoices);
      if (computed !== null) {
        checked++;
        expect(cleanStockRate(item.purchaseAvgRate ?? item.purchaseRate)).toBe(computed);
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('computes all-time weighted average across multiple purchases and ignores sales & empty stock', () => {
    const item = makeStockItem({ code: 'AND-901', quantity: 0, purchaseRate: 0, purchaseAvgRate: 0 });
    storageService.saveStockItem(item);

    // Purchase 1: 10 pcs @ 200 = 2000
    storageService.saveInvoice(
      makeInvoice({
        id: 'p-1',
        invoiceNo: 'RSR-PUR-101',
        mode: 'purchase',
        items: [{ id: 'l1', code: 'AND-901', name: 'Test Board', unit: 'pcs', quantity: 10, unitPrice: 200, total: 2000 }],
        subtotal: 2000,
        netInvoiceAmount: 2000,
        totalAmount: 2000,
        createdAt: '2026-12-01T09:00:00.000Z',
      })
    );

    // Purchase 2: 20 pcs @ 350 = 7000 -> Weighted Avg = 9000 / 30 = 300
    storageService.saveInvoice(
      makeInvoice({
        id: 'p-2',
        invoiceNo: 'RSR-PUR-102',
        mode: 'purchase',
        items: [{ id: 'l2', code: 'AND-901', name: 'Test Board', unit: 'pcs', quantity: 20, unitPrice: 350, total: 7000 }],
        subtotal: 7000,
        netInvoiceAmount: 7000,
        totalAmount: 7000,
        createdAt: '2026-12-02T09:00:00.000Z',
      })
    );

    let updated = storageService.getStock().find((s) => s.id === item.id)!;
    expect(updated.quantity).toBe(30);
    expect(updated.purchaseAvgRate).toBe(300);

    // Sale of ALL 30 pcs @ 500 -> quantity hits 0, avg rate MUST stay 300
    storageService.saveInvoice(
      makeInvoice({
        id: 's-1',
        invoiceNo: 'RSR-SAL-101',
        mode: 'sales',
        items: [{ id: 'l3', code: 'AND-901', name: 'Test Board', unit: 'pcs', quantity: 30, unitPrice: 500, total: 15000 }],
        subtotal: 15000,
        netInvoiceAmount: 15000,
        totalAmount: 15000,
        createdAt: '2026-12-03T09:00:00.000Z',
      })
    );

    updated = storageService.getStock().find((s) => s.id === item.id)!;
    expect(updated.quantity).toBe(0);
    expect(updated.purchaseAvgRate).toBe(300);
    expect(updated.manualRate).toBeUndefined();

    // Purchase 3: 10 pcs @ 400 -> All-time weighted avg = (2000 + 7000 + 4000) / (10 + 20 + 10) = 13000 / 40 = 325
    storageService.saveInvoice(
      makeInvoice({
        id: 'p-3',
        invoiceNo: 'RSR-PUR-103',
        mode: 'purchase',
        items: [{ id: 'l4', code: 'AND-901', name: 'Test Board', unit: 'pcs', quantity: 10, unitPrice: 400, total: 4000 }],
        subtotal: 4000,
        netInvoiceAmount: 4000,
        totalAmount: 4000,
        createdAt: '2026-12-04T09:00:00.000Z',
      })
    );

    updated = storageService.getStock().find((s) => s.id === item.id)!;
    expect(updated.quantity).toBe(10);
    expect(updated.purchaseAvgRate).toBe(325);
  });

  it('converts gram (gm) lines into kg accurately for both per_kg and per_gm rateBasis and ignores payment vouchers', () => {
    const kgItem = makeStockItem({
      id: 'stk-kg-1',
      category: 'kg',
      code: 'KG-901',
      nameBn: 'কেজি স্ক্র্যাপ',
      nameEn: 'KG Scrap',
      unit: 'kg',
      quantity: 0,
      purchaseRate: 0,
      purchaseAvgRate: 0,
    });
    storageService.saveStockItem(kgItem);

    // Purchase 500 gm @ 2000/kg (= 1000 value, 0.5 kg)
    storageService.saveInvoice(
      makeInvoice({
        id: 'kg-p1',
        invoiceNo: 'RSR-PUR-201',
        mode: 'purchase',
        items: [
          {
            id: 'k1',
            code: 'KG-901',
            name: 'KG Scrap',
            unit: 'gm',
            rateBasis: 'per_kg',
            quantity: 500,
            unitPrice: 2000,
            total: 1000,
          },
        ],
        subtotal: 1000,
        netInvoiceAmount: 1000,
        totalAmount: 1000,
        createdAt: '2026-12-05T10:00:00.000Z',
      })
    );

    // Purchase 1500 gm @ 3/gm (= 4500 value, 1.5 kg -> 3000/kg)
    // Combined: (1000 + 4500) / (0.5 + 1.5) = 5500 / 2.0 = 2750/kg
    storageService.saveInvoice(
      makeInvoice({
        id: 'kg-p2',
        invoiceNo: 'RSR-PUR-202',
        mode: 'purchase',
        items: [
          {
            id: 'k2',
            code: 'KG-901',
            name: 'KG Scrap',
            unit: 'gm',
            rateBasis: 'per_gm',
            quantity: 1500,
            unitPrice: 3,
            total: 4500,
          },
        ],
        subtotal: 4500,
        netInvoiceAmount: 4500,
        totalAmount: 4500,
        createdAt: '2026-12-06T10:00:00.000Z',
      })
    );

    // Sale 250 gm (= 0.25 kg) -> remaining = 1.75 kg, rate stays 2750
    storageService.saveInvoice(
      makeInvoice({
        id: 'kg-s1',
        invoiceNo: 'RSR-SAL-201',
        mode: 'sales',
        items: [
          {
            id: 'k3',
            code: 'KG-901',
            name: 'KG Scrap',
            unit: 'gm',
            rateBasis: 'per_kg',
            quantity: 250,
            unitPrice: 3200,
            total: 800,
          },
        ],
        subtotal: 800,
        netInvoiceAmount: 800,
        totalAmount: 800,
        createdAt: '2026-12-07T10:00:00.000Z',
      })
    );

    // Payment voucher (even if an item name/code happened to match) should NOT alter stock
    storageService.saveInvoice(
      makeInvoice({
        id: 'pay-v1',
        invoiceNo: 'PAY-IN-999',
        mode: 'sales',
        voucherKind: 'payment_received',
        items: [{ id: 'pv1', code: 'KG-901', name: 'KG Scrap', unit: 'pcs', quantity: 1, unitPrice: 5000, total: 5000 }],
        subtotal: 0,
        netInvoiceAmount: 0,
        totalAmount: 0,
        paidAmount: 5000,
        createdAt: '2026-12-08T10:00:00.000Z',
      })
    );

    const updated = storageService.getStock().find((s) => s.id === kgItem.id)!;
    expect(cleanStockQty(updated.quantity)).toBe(1.75);
    expect(updated.purchaseAvgRate).toBe(2750);
  });

  it('keeps manual baseline rate stable across sales and weights new purchases accurately', () => {
    const t0 = new Date('2026-12-01T12:00:00.000Z').getTime();
    const item = makeStockItem({
      id: 'stk-manual-1',
      code: 'COD-901',
      quantity: 100,
      purchaseRate: 350,
      purchaseAvgRate: 350,
      manualRate: 350,
      rateUpdatedAt: t0,
      manualBaseQty: 100,
    });
    storageService.saveStockItem(item);

    // Sale AFTER manual edit: 40 pcs -> qty = 60, rate stays 350
    storageService.saveInvoice(
      makeInvoice({
        id: 'm-s1',
        invoiceNo: 'RSR-SAL-301',
        mode: 'sales',
        items: [{ id: 'ml1', code: 'COD-901', name: 'Test Board', unit: 'pcs', quantity: 40, unitPrice: 500, total: 20000 }],
        subtotal: 20000,
        netInvoiceAmount: 20000,
        totalAmount: 20000,
        createdAt: '2026-12-02T12:00:00.000Z',
      })
    );

    let updated = storageService.getStock().find((s) => s.id === item.id)!;
    expect(updated.quantity).toBe(60);
    expect(updated.purchaseAvgRate).toBe(350);

    // Purchase AFTER manual edit: 100 pcs @ 450 -> baseline (100 * 350) + new (100 * 450) / (100 + 100) = 400
    storageService.saveInvoice(
      makeInvoice({
        id: 'm-p1',
        invoiceNo: 'RSR-PUR-301',
        mode: 'purchase',
        items: [{ id: 'ml2', code: 'COD-901', name: 'Test Board', unit: 'pcs', quantity: 100, unitPrice: 450, total: 45000 }],
        subtotal: 45000,
        netInvoiceAmount: 45000,
        totalAmount: 45000,
        createdAt: '2026-12-03T12:00:00.000Z',
      })
    );

    updated = storageService.getStock().find((s) => s.id === item.id)!;
    expect(updated.quantity).toBe(160);
    expect(updated.purchaseAvgRate).toBe(400);

    // Another sale of 50 pcs -> rate MUST remain 400
    storageService.saveInvoice(
      makeInvoice({
        id: 'm-s2',
        invoiceNo: 'RSR-SAL-302',
        mode: 'sales',
        items: [{ id: 'ml3', code: 'COD-901', name: 'Test Board', unit: 'pcs', quantity: 50, unitPrice: 520, total: 26000 }],
        subtotal: 26000,
        netInvoiceAmount: 26000,
        totalAmount: 26000,
        createdAt: '2026-12-04T12:00:00.000Z',
      })
    );

    updated = storageService.getStock().find((s) => s.id === item.id)!;
    expect(updated.quantity).toBe(110);
    expect(updated.purchaseAvgRate).toBe(400);
    expect(computeEffectiveStockRate(updated)).toBe(400);
  });

  it('reconcileStockAvgRates fixes drifted rates without fabricating manualRate', () => {
    const item = makeStockItem({
      id: 'stk-drift-1',
      code: 'BTN-901',
      quantity: 10,
      purchaseRate: 999, // wrong drifted rate
      purchaseAvgRate: 999,
    });
    storageService.saveStockItem(item);
    storageService.saveInvoice(
      makeInvoice({
        id: 'd-p1',
        invoiceNo: 'RSR-PUR-401',
        mode: 'purchase',
        items: [{ id: 'dl1', code: 'BTN-901', name: 'Test Board', unit: 'pcs', quantity: 10, unitPrice: 120, total: 1200 }],
        subtotal: 1200,
        netInvoiceAmount: 1200,
        totalAmount: 1200,
        createdAt: '2026-12-05T10:00:00.000Z',
      })
    );

    // Manually corrupt stored rate, then reconcile
    const corrupted = storageService.getStock().map((s) =>
      s.id === item.id ? { ...s, purchaseAvgRate: 888, purchaseRate: 888 } : s
    );
    localStorage.setItem('rsr_stock_v1', JSON.stringify(corrupted));

    storageService.reconcileStockAvgRates(false);
    const repaired = storageService.getStock().find((s) => s.id === item.id)!;
    expect(repaired.purchaseAvgRate).toBe(120);
    expect(repaired.purchaseRate).toBe(120);
    expect(repaired.manualRate).toBeUndefined();
  });

  it('clears avg rate ONLY for products in a processing challan and auto-sets new rate on subsequent purchases', async () => {
    const shippedItem = makeStockItem({
      id: 'stk-proc-a',
      code: 'AND-701',
      nameBn: 'বোর্ড-এ',
      nameEn: 'Board A',
      quantity: 0,
      purchaseRate: 0,
      purchaseAvgRate: 0,
    });
    const untouchedItem = makeStockItem({
      id: 'stk-proc-b',
      code: 'AND-702',
      nameBn: 'বোর্ড-বি',
      nameEn: 'Board B',
      quantity: 0,
      purchaseRate: 0,
      purchaseAvgRate: 0,
    });
    storageService.saveStockItem(shippedItem);
    storageService.saveStockItem(untouchedItem);

    // Initial purchases for both items
    storageService.saveInvoice(
      makeInvoice({
        id: 'pre-pur-1',
        invoiceNo: 'RSR-PUR-701',
        mode: 'purchase',
        items: [
          { id: 'pa1', code: 'AND-701', name: 'Board A', unit: 'pcs', quantity: 10, unitPrice: 3000, total: 30000 },
          { id: 'pb1', code: 'AND-702', name: 'Board B', unit: 'pcs', quantity: 5, unitPrice: 1500, total: 7500 },
        ],
        subtotal: 37500,
        netInvoiceAmount: 37500,
        totalAmount: 37500,
        createdAt: '2026-12-10T10:00:00.000Z',
      })
    );

    expect(storageService.getStock().find((s) => s.id === 'stk-proc-a')!.purchaseAvgRate).toBe(3000);
    expect(storageService.getStock().find((s) => s.id === 'stk-proc-b')!.purchaseAvgRate).toBe(1500);

    // Processing challan (China shipment) ONLY for AND-701 using avg rate 3000
    storageService.saveInvoice(
      makeInvoice({
        id: 'proc-1',
        invoiceNo: 'VVT-PROC-701',
        type: 'processing',
        mode: 'sales',
        items: [{ id: 'pr1', code: 'AND-701', name: 'Board A', unit: 'pcs', quantity: 10, unitPrice: 3000, total: 30000 }],
        subtotal: 30000,
        netInvoiceAmount: 30000,
        totalAmount: 30000,
        createdAt: '2026-12-12T10:00:00.000Z',
      })
    );

    // AND-701 rate must be cleared (0 / blank), while AND-702 stays 1500
    let stockA = storageService.getStock().find((s) => s.id === 'stk-proc-a')!;
    let stockB = storageService.getStock().find((s) => s.id === 'stk-proc-b')!;
    expect(stockA.quantity).toBe(0);
    expect(stockA.purchaseAvgRate).toBe(0);
    expect(stockA.purchaseRate).toBe(0);
    expect(stockA.rateResetAt).toBe(new Date('2026-12-12T10:00:00.000Z').getTime());
    expect(stockB.purchaseAvgRate).toBe(1500);
    expect(stockB.rateResetAt).toBeUndefined();

    // reconcileStockAvgRates must keep AND-701 cleared at 0 until new purchase arrives
    storageService.reconcileStockAvgRates(false);
    stockA = storageService.getStock().find((s) => s.id === 'stk-proc-a')!;
    expect(stockA.purchaseAvgRate).toBe(0);

    // New purchase invoice arrives at new market rate 2200 -> rate must become 2200 (not mixed with old 3000!)
    storageService.saveInvoice(
      makeInvoice({
        id: 'post-pur-1',
        invoiceNo: 'RSR-PUR-702',
        mode: 'purchase',
        items: [{ id: 'pa2', code: 'AND-701', name: 'Board A', unit: 'pcs', quantity: 20, unitPrice: 2200, total: 44000 }],
        subtotal: 44000,
        netInvoiceAmount: 44000,
        totalAmount: 44000,
        createdAt: '2026-12-13T10:00:00.000Z',
      })
    );

    stockA = storageService.getStock().find((s) => s.id === 'stk-proc-a')!;
    expect(stockA.quantity).toBe(20);
    expect(stockA.purchaseAvgRate).toBe(2200);

    // Second post-challan purchase at 2400 (10 pcs) -> weighted avg = (20*2200 + 10*2400)/30 = 2266.67
    storageService.saveInvoice(
      makeInvoice({
        id: 'post-pur-2',
        invoiceNo: 'RSR-PUR-703',
        mode: 'purchase',
        items: [{ id: 'pa3', code: 'AND-701', name: 'Board A', unit: 'pcs', quantity: 10, unitPrice: 2400, total: 24000 }],
        subtotal: 24000,
        netInvoiceAmount: 24000,
        totalAmount: 24000,
        createdAt: '2026-12-14T10:00:00.000Z',
      })
    );

    stockA = storageService.getStock().find((s) => s.id === 'stk-proc-a')!;
    expect(stockA.quantity).toBe(30);
    expect(stockA.purchaseAvgRate).toBe(2266.67);

    // Deleting the processing challan restores pre-challan purchases into the all-time average cleanly
    await storageService.deleteInvoice('proc-1');
    stockA = storageService.getStock().find((s) => s.id === 'stk-proc-a')!;
    expect(stockA.quantity).toBe(40);
    expect(stockA.rateResetAt).toBeUndefined();
    // (10*3000 + 20*2200 + 10*2400) / 40 = 98000 / 40 = 2450
    expect(stockA.purchaseAvgRate).toBe(2450);
  });
});

