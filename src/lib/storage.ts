import type { BranchOpeningBalance } from './rollover';
import {
  Invoice,
  StockItem,
  Party,
  PartyTransaction,
  Staff,
  AttendanceRecord,
  OfficeExpense,
  PettyCashExpense,
  CarExpense,
  CompanyInfo,
  DEFAULT_COMPANY,
  InvoiceType,
  DokanPayment,
  WorkerTaskRecord,
  PunchLeaveRequest,
  SupervisorSampleRecord,
  BranchConsignment,
  BranchRmbRemittance,
  ThirdPartyRmbConversion,
  PriceList,
  WorkerProductConversion,
  ThirdParty,
  ChinaDirectPayment,
} from '../types';
import { withComputedBalance, withComputedBalances, resolveInvoiceType, isPaymentVoucher } from './ledger';
import { cloudDbService, auth, db, handleFirestoreError, OperationType, ensureCloudAccess, withTimeout, queuePendingWrites, flushPendingWrites, clearPendingIncrement, clearPendingWrite } from './firebase';
import { collection, getDocs, getDoc, writeBatch, doc } from 'firebase/firestore';
import { filterForDevice, stampForCloud, setDeviceRole, isMainDevice, getJoinedAt } from './deviceRole';

const STORAGE_KEYS = {
  COMPANY: 'rsr_company_v2',
  INVOICES: 'rsr_invoices_v1',
  STOCK: 'rsr_stock_v1',
  PARTIES: 'rsr_parties_v1',
  LEDGER: 'rsr_ledger_v1',
  STAFF: 'rsr_staff_v1',
  ATTENDANCE: 'rsr_attendance_v1',
  EXPENSES: 'rsr_expenses_v1',
  PETTY_CASH: 'rsr_petty_cash_v1',
  CAR_EXPENSES: 'rsr_car_expenses_v1',
  DOKAN_PAYMENTS: 'rsr_dokan_payments_v1',
  SALARY_PAYMENTS: 'rsr_salary_payments_v1',
  WORKER_TASKS: 'rsr_worker_tasks_v1',
  PUNCH_REQUESTS: 'rsr_punch_requests_v1',
  SUPERVISOR_SAMPLES: 'rsr_supervisor_samples_v1',
  BRANCH_CONSIGNMENTS: 'rsr_branch_consignments_v1',
  BRANCH_REMITTANCES: 'rsr_branch_remittances_v1',
  RMB_CONVERSIONS: 'rsr_rmb_conversions_v1',
  PRICE_LISTS: 'rsr_price_lists_v1',
  WORKER_CONVERSIONS: 'rsr_worker_conversions_v1',
  THIRD_PARTIES: 'rsr_third_parties_v1',
  CHINA_DIRECT_PAYMENTS: 'rsr_china_direct_payments_v1',
  SETTINGS: 'rsr_settings_v1',
  BRANCH_OPENING: 'rsr_branch_opening_v1',
  CASH_BOOK_OPENING: 'rsr_cash_book_opening_v1',
  CASH_BOOK_ENTRIES: 'rsr_cash_book_entries_v1',
  DOKAN_OPENING: 'rsr_dokan_opening_v1',
  THEME: 'rsr_theme_v1',
  LANGUAGE: 'rsr_lang_v1',
};

// Clean Initial Constants (Zero/Blank State)
export const INITIAL_STOCK: StockItem[] = [];
export const INITIAL_PARTIES: Party[] = [];
export const INITIAL_STAFF: Staff[] = [];
export const INITIAL_ATTENDANCE: AttendanceRecord[] = [];
export const INITIAL_PETTY_CASH: PettyCashExpense[] = [];
export const INITIAL_CAR_EXPENSES: CarExpense[] = [];
export const INITIAL_DOKAN_PAYMENTS: DokanPayment[] = [];
export const INITIAL_WORKER_TASKS: WorkerTaskRecord[] = [];
export const INITIAL_SUPERVISOR_SAMPLES: SupervisorSampleRecord[] = [];
export const INITIAL_PUNCH_REQUESTS: PunchLeaveRequest[] = [];
export const INITIAL_INVOICES: Invoice[] = [];
export const INITIAL_BRANCH_CONSIGNMENTS: BranchConsignment[] = [];
export const INITIAL_BRANCH_REMITTANCES: BranchRmbRemittance[] = [];
export const INITIAL_RMB_CONVERSIONS: ThirdPartyRmbConversion[] = [];
export const INITIAL_PRICE_LISTS: PriceList[] = [];
export const INITIAL_WORKER_CONVERSIONS: WorkerProductConversion[] = [];
export const INITIAL_THIRD_PARTIES: ThirdParty[] = [];
export const INITIAL_CHINA_DIRECT_PAYMENTS: ChinaDirectPayment[] = [];
export const INITIAL_CASH_BOOK_ENTRIES: any[] = [];

// Helper to safely read from localStorage
export const loadFromStorage = <T>(key: string, defaultValue: T): T => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw === 'undefined' || raw === 'null' || raw === 'NaN') return defaultValue;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return defaultValue;
    if (Array.isArray(defaultValue)) {
      if (!Array.isArray(parsed)) return defaultValue;
      return parsed as T;
    }
    if (typeof defaultValue === 'object' && defaultValue !== null) {
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return defaultValue;
      return { ...defaultValue, ...parsed } as T;
    }
    return parsed as T;
  } catch (err) {
    console.error(`Error loading key "${key}":`, err);
    return defaultValue;
  }
};

/** Merge cloud rows into local rows by id: cloud wins for the same id, local-only rows are kept. */
export const mergeById = (local: any[], cloud: any[]): any[] => {
  const map = new Map<string, any>();
  const extra: any[] = [];
  for (const r of Array.isArray(local) ? local : []) { if (r && r.id != null) map.set(String(r.id), r); else extra.push(r); }
  for (const r of cloud) { if (r && r.id != null) map.set(String(r.id), r); else extra.push(r); }
  return [...map.values(), ...extra];
};

// Helper to safely write to localStorage
export const saveToStorage = <T>(key: string, value: T): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error(`Error saving key "${key}":`, err);
  }
};

const PARTY_RESET_KEY = 'rsr_party_reset_at_v1';
const isPartyInvoice = (inv: Invoice) => inv.type !== 'processing' && !!(inv.partyId || inv.partyName);
const FIRESTORE_BATCH_LIMIT = 450;

/**
 * Utility to cleanly round stock quantities up to 3 decimal places (e.g. grams for KG items)
 * without IEEE-754 precision noise (e.g. 12.300000000000002 -> 12.3).
 */
export const cleanStockQty = (val: number | string | undefined | null): number => {
  const n = Number(val);
  if (isNaN(n) || val === null || val === undefined || val === '') return 0;
  if (Math.abs(n) < 0.0001) return 0;
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
};

/**
 * Utility to cleanly round rates/prices up to 2 decimal places (currency Taka).
 */
export const cleanStockRate = (val: number | string | undefined | null): number => {
  const n = Number(val);
  if (isNaN(n) || val === null || val === undefined || val === '') return 0;
  if (Math.abs(n) < 0.001) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
};

const matchInvoiceLineToStock = (
  stockItem: Pick<StockItem, 'code' | 'nameBn' | 'nameEn'>,
  it: any
): boolean => {
  if (!it) return false;
  const norm = (v?: string) => (v || '').trim().toLowerCase();
  const c = norm(stockItem?.code);
  const bn = norm(stockItem?.nameBn);
  const en = norm(stockItem?.nameEn);
  const ic = norm(it.code);
  const inm = norm(it.name);
  if (c && ic) return ic === c;
  return !!inm && ((!!bn && inm === bn) || (!!en && inm === en));
};

const toStockUnitQtyAndValue = (it: any, stockUnit: 'pcs' | 'kg'): { qty: number; value: number } => {
  const rawQty = Number(it?.quantity) || 0;
  if (rawQty <= 0) return { qty: 0, value: 0 };
  const unitPrice = Number(it?.unitPrice) || 0;
  const lineUnit = (it?.unit || '').trim().toLowerCase();
  if (lineUnit === 'gm' && stockUnit === 'kg') {
    const qtyKg = cleanStockQty(rawQty / 1000);
    const val =
      unitPrice > 0
        ? it?.rateBasis === 'per_gm'
          ? rawQty * unitPrice
          : (rawQty / 1000) * unitPrice
        : Number(it?.total) || 0;
    return { qty: qtyKg, value: val };
  }
  const qty = cleanStockQty(rawQty);
  const val = unitPrice > 0 ? qty * unitPrice : Number(it?.total) || 0;
  return { qty, value: val };
};

const getInvoiceTimestamp = (inv: Invoice): number => {
  if (inv?.createdAt) {
    const t = new Date(inv.createdAt).getTime();
    if (Number.isFinite(t) && t > 0) return t;
  }
  if (inv?.date) {
    const t = new Date(`${inv.date}T00:00:00.000Z`).getTime();
    if (Number.isFinite(t) && t > 0) return t;
  }
  return 0;
};

const getLatestSalesTimestampForItem = (
  stockItem: StockItem,
  invoices: Invoice[]
): number => {
  const stockUnit: 'pcs' | 'kg' = stockItem?.unit === 'kg' ? 'kg' : 'pcs';
  let latestSalesTs = 0;
  for (const inv of invoices) {
    if (!inv || inv.mode !== 'sales' || isPaymentVoucher(inv) || !Array.isArray(inv.items)) continue;
    const invTime = getInvoiceTimestamp(inv);
    if (invTime <= 0) continue;
    if (
      inv.items.some((it) => {
        if (!matchInvoiceLineToStock(stockItem, it)) return false;
        return toStockUnitQtyAndValue(it, stockUnit).qty > 0;
      })
    ) {
      if (invTime > latestSalesTs) latestSalesTs = invTime;
    }
  }
  return latestSalesTs;
};

/**
 * All-time weighted average purchase rate for a stock item, derived from the FULL
 * purchase invoice history: (sum of purchased qty * unit price) / (sum of purchased qty).
 * Sales invoices reset the rate baseline for the items they include, so pre-sale
 * purchases are never pulled back in — even if a stock doc's stored rateResetAt was
 * missing or cleared during sync.
 *
 * When a user explicitly sets a manual rate on a stock item (manualRate and rateUpdatedAt)
 * that is at or after the latest sales reset, that manual rate + fixed manualBaseQty acts
 * as the baseline, and any new purchase invoices created AFTER rateUpdatedAt update the
 * weighted average.
 * Returns null when the item has no purchase records, no sales reset, and no manual rate,
 * so opening rates survive.
 */
export const computeEffectiveStockRate = (
  stockItem: StockItem,
  invoicesInput?: Invoice[]
): number | null => {
  const storedResetAt = Number(stockItem?.rateResetAt || 0);
  const rateUpdatedAt = Number(stockItem?.rateUpdatedAt || 0);
  const manualRate =
    stockItem?.manualRate != null && Number(stockItem.manualRate) > 0
      ? cleanStockRate(stockItem.manualRate)
      : null;
  const stockUnit: 'pcs' | 'kg' = stockItem?.unit === 'kg' ? 'kg' : 'pcs';

  const invoices = Array.isArray(invoicesInput) ? invoicesInput : storageService.getInvoices();
  const latestSalesTs = getLatestSalesTimestampForItem(stockItem, invoices);
  const effectiveResetAt = Math.max(storedResetAt, latestSalesTs);

  // If user explicitly set a manual rate baseline (and it is newer than any sales reset):
  if (manualRate !== null && rateUpdatedAt > 0 && rateUpdatedAt >= effectiveResetAt) {
    let postPurchaseQty = 0;
    let postPurchaseValue = 0;
    let postSalesQty = 0;
    for (const inv of invoices) {
      if (!inv || isPaymentVoucher(inv) || !Array.isArray(inv.items)) continue;
      if (inv.mode !== 'purchase' && inv.mode !== 'sales') continue;
      const invTime = getInvoiceTimestamp(inv);
      if (invTime <= rateUpdatedAt) continue; // Only count invoices created AFTER manual edit
      for (const it of inv.items) {
        if (!matchInvoiceLineToStock(stockItem, it)) continue;
        const { qty, value } = toStockUnitQtyAndValue(it, stockUnit);
        if (qty <= 0) continue;
        if (inv.mode === 'purchase') {
          if (value > 0) {
            postPurchaseQty = cleanStockQty(postPurchaseQty + qty);
            postPurchaseValue += value;
          }
        } else {
          postSalesQty = cleanStockQty(postSalesQty + qty);
        }
      }
    }
    // If no new purchase invoices arrived after manual edit, user's manual rate is exact
    if (postPurchaseQty <= 0) return manualRate;
    // Fixed baseline qty at the moment manual rate was set (or reconstructed invariant to sales)
    const baseQty =
      stockItem.manualBaseQty != null
        ? Math.max(0, cleanStockQty(stockItem.manualBaseQty))
        : Math.max(0, cleanStockQty(cleanStockQty(stockItem.quantity) - postPurchaseQty + postSalesQty));
    const totalQty = cleanStockQty(baseQty + postPurchaseQty);
    if (totalQty <= 0) return manualRate;
    return cleanStockRate((baseQty * manualRate + postPurchaseValue) / totalQty);
  }

  // If a sales invoice or manual clear reset this product's rate, only weight purchases created AFTER effectiveResetAt
  if (effectiveResetAt > 0) {
    let qty = 0;
    let value = 0;
    for (const inv of invoices) {
      if (!inv || inv.mode !== 'purchase' || isPaymentVoucher(inv) || !Array.isArray(inv.items)) continue;
      const invTime = getInvoiceTimestamp(inv);
      if (invTime <= effectiveResetAt) continue;
      for (const it of inv.items) {
        if (!matchInvoiceLineToStock(stockItem, it)) continue;
        const converted = toStockUnitQtyAndValue(it, stockUnit);
        if (converted.qty <= 0 || converted.value <= 0) continue;
        qty = cleanStockQty(qty + converted.qty);
        value += converted.value;
      }
    }
    if (qty <= 0) return 0; // Explicitly keep rate cleared until a new purchase invoice arrives
    return cleanStockRate(value / qty);
  }

  // Standard case: derive from full purchase invoice history (total purchase value / total purchased qty)
  let qty = 0;
  let value = 0;
  for (const inv of invoices) {
    if (!inv || inv.mode !== 'purchase' || isPaymentVoucher(inv) || !Array.isArray(inv.items)) continue;
    for (const it of inv.items) {
      if (!matchInvoiceLineToStock(stockItem, it)) continue;
      const converted = toStockUnitQtyAndValue(it, stockUnit);
      if (converted.qty <= 0 || converted.value <= 0) continue;
      qty = cleanStockQty(qty + converted.qty);
      value += converted.value;
    }
  }
  if (qty <= 0) return null;
  return cleanStockRate(value / qty);
};

export const computeAllTimeAvgRateForItem = (
  stockItem: StockItem,
  invoicesInput?: Invoice[]
): number | null => {
  return computeEffectiveStockRate(stockItem, invoicesInput);
};

// API Service Wrapper for Local Database
export const storageService = {
  // Invoices
  getInvoices: (): Invoice[] => {
    const list = loadFromStorage<Invoice[]>(STORAGE_KEYS.INVOICES, INITIAL_INVOICES);
    const valid = (Array.isArray(list) ? list.filter(Boolean) : INITIAL_INVOICES).map((inv) => {
      const resolved = resolveInvoiceType(inv);
      return inv.type === resolved ? inv : { ...inv, type: resolved };
    });
    // Records older than a party-data reset can never come back (from offline cache or cloud)
    const resetAt = storageService.getPartyResetAt();
    if (!resetAt) return valid;
    return valid.filter((inv) => !isPartyInvoice(inv) || (inv.createdAt || '') > resetAt);
  },

  saveInvoice: (rawInvoice: Invoice): void => {
    const resolvedType = resolveInvoiceType(rawInvoice);
    const invoice = rawInvoice.type === resolvedType ? rawInvoice : { ...rawInvoice, type: resolvedType };
    const invoices = storageService.getInvoices();
    const index = invoices.findIndex((i) => i.id === invoice.id);
    let updated: Invoice[];
    if (index >= 0) {
      updated = [...invoices];
      updated[index] = invoice;
    } else {
      updated = [invoice, ...invoices];
    }
    saveToStorage(STORAGE_KEYS.INVOICES, updated);

    // Auto Stock Adjustment: when editing, first reverse the old version so qty & avg rate never double-count
    if (index >= 0) {
      storageService.applyInvoiceToStock(invoices[index], -1);
    }
    storageService.applyInvoiceToStock(invoice);

    // Auto Party Due/Advance update
    if (invoice.partyId && invoice.type !== 'processing') {
      storageService.applyInvoiceToParty(invoice);
    }

    // Cloud Firestore Synchronization
    cloudDbService.saveDocument('invoices', invoice).catch((err) => {
      console.warn('[Cloud Sync] Invoice push note:', err);
    });
  },

  deleteInvoice: async (id: string): Promise<void> => {
    const invoices = storageService.getInvoices();
    const invoice = invoices.find((i) => i.id === id);
    if (!invoice) return;

    // 1. Remove the invoice from the list FIRST, so the history-based average
    //    purchase rate recomputation below no longer counts it.
    const filtered = invoices.filter((i) => i.id !== id);
    saveToStorage(STORAGE_KEYS.INVOICES, filtered);

    // 2. Reverse Stock Adjustment (quantity; average rate is re-derived from history)
    storageService.applyInvoiceToStock(invoice, -1);

    // 3. Recalculate the party balance from its full chronological ledger
    if (invoice.partyId || invoice.partyName) {
      storageService.applyInvoiceToParty(invoice);
    }
    return cloudDbService.deleteDocument('invoices', id);
  },

  // Company Info
  getCompanyInfo: (): CompanyInfo => {
    const info = loadFromStorage<CompanyInfo>(STORAGE_KEYS.COMPANY, DEFAULT_COMPANY);
    return { ...DEFAULT_COMPANY, ...(info || {}) };
  },

  saveCompanyInfo: (info: CompanyInfo): void => {
    saveToStorage(STORAGE_KEYS.COMPANY, info);
    cloudDbService.saveCompany(info).then(() => {
      console.log('[Cloud Sync] Company Info updated on Cloud');
    }).catch((err) => {
      console.warn('[Cloud Sync] Company push failure:', err);
    });
  },

  // Stock
  getStock: (): StockItem[] => {
    const list = loadFromStorage<StockItem[]>(STORAGE_KEYS.STOCK, INITIAL_STOCK);
    const stockItems: StockItem[] = (Array.isArray(list) ? list : INITIAL_STOCK).filter(Boolean).map((s, idx) => ({
      ...s,
      quantity: cleanStockQty(s?.quantity),
      purchaseAvgRate: cleanStockRate(s?.purchaseAvgRate ?? s?.purchaseRate ?? s?.manualRate ?? 0),
      purchaseRate: cleanStockRate(s?.purchaseRate ?? s?.purchaseAvgRate ?? s?.manualRate ?? 0),
      manualRate: s?.manualRate !== undefined && s?.manualRate !== null ? cleanStockRate(s.manualRate) : undefined,
      rateUpdatedAt: s?.rateUpdatedAt && Number(s.rateUpdatedAt) > 0 ? Number(s.rateUpdatedAt) : undefined,
      manualBaseQty: s?.manualBaseQty !== undefined && s?.manualBaseQty !== null ? cleanStockQty(s.manualBaseQty) : undefined,
      rateResetAt: s?.rateResetAt && Number(s.rateResetAt) > 0 ? Number(s.rateResetAt) : undefined,
      openingQty: cleanStockQty(s?.openingQty || 0),
      minAlertQty: cleanStockQty(s?.minAlertQty ?? 10),
      sortOrder: s?.sortOrder ?? idx + 1,
      _syncedAt: s?._syncedAt ? Number(s._syncedAt) : undefined,
    }));

    stockItems.sort((a, b) => (a.sortOrder ?? 999999) - (b.sortOrder ?? 999999) || String(a.id).localeCompare(String(b.id)));

    return stockItems;
  },

  mergeStockWithCloud: (cloudStock: StockItem[]): StockItem[] => {
    if (!Array.isArray(cloudStock)) {
      return storageService.getStock();
    }
    const cleanList: StockItem[] = cloudStock.filter(Boolean).map((s, idx) => ({
      ...s,
      quantity: cleanStockQty(s?.quantity),
      purchaseAvgRate: cleanStockRate(s?.purchaseAvgRate ?? s?.purchaseRate ?? s?.manualRate ?? 0),
      purchaseRate: cleanStockRate(s?.purchaseRate ?? s?.purchaseAvgRate ?? s?.manualRate ?? 0),
      manualRate: s?.manualRate !== undefined && s?.manualRate !== null ? cleanStockRate(s.manualRate) : undefined,
      rateUpdatedAt: s?.rateUpdatedAt && Number(s.rateUpdatedAt) > 0 ? Number(s.rateUpdatedAt) : undefined,
      manualBaseQty: s?.manualBaseQty !== undefined && s?.manualBaseQty !== null ? cleanStockQty(s.manualBaseQty) : undefined,
      rateResetAt: s?.rateResetAt && Number(s.rateResetAt) > 0 ? Number(s.rateResetAt) : undefined,
      openingQty: cleanStockQty(s?.openingQty || 0),
      minAlertQty: cleanStockQty(s?.minAlertQty ?? 10),
      sortOrder: s?.sortOrder ?? idx + 1,
      _syncedAt: s?._syncedAt ? Number(s._syncedAt) : Date.now(),
    }));

    cleanList.sort((a, b) => (a.sortOrder ?? 999999) - (b.sortOrder ?? 999999) || String(a.id).localeCompare(String(b.id)));
    saveToStorage(STORAGE_KEYS.STOCK, cleanList);
    return cleanList;
  },

  saveStockItem: (item: StockItem): void => {
    const stock = storageService.getStock();
    const idx = stock.findIndex((s) => s.id === item.id);
    let updated: StockItem[];
    const now = Date.now();
    const cleanQty = cleanStockQty(item.quantity);
    const cleanRate = cleanStockRate(item.purchaseAvgRate ?? item.purchaseRate ?? item.manualRate ?? 0);
    const hasManualOverride =
      item.manualRate !== undefined &&
      Number(item.manualRate) > 0 &&
      item.rateUpdatedAt !== undefined &&
      Number(item.rateUpdatedAt) > 0;
    const itemWithAvg: StockItem = {
      ...item,
      quantity: cleanQty,
      purchaseRate: cleanRate,
      purchaseAvgRate: cleanRate,
      manualRate: hasManualOverride ? cleanStockRate(item.manualRate) : undefined,
      rateUpdatedAt: hasManualOverride ? Number(item.rateUpdatedAt) : undefined,
      manualBaseQty: hasManualOverride
        ? item.manualBaseQty !== undefined
          ? cleanStockQty(item.manualBaseQty)
          : cleanQty
        : undefined,
      rateResetAt: item.rateResetAt && Number(item.rateResetAt) > 0 ? Number(item.rateResetAt) : undefined,
      openingQty: cleanStockQty(item.openingQty || 0),
      sortOrder: item.sortOrder ?? (idx >= 0 ? stock[idx].sortOrder ?? (idx + 1) : stock.length + 1),
      _syncedAt: now,
    };
    if (idx >= 0) {
      updated = [...stock];
      updated[idx] = itemWithAvg;
    } else {
      updated = [...stock, itemWithAvg];
    }
    saveToStorage(STORAGE_KEYS.STOCK, updated);
    // A manual save sets the absolute quantity and rate, so drop any queued deltas / pending writes for it
    clearPendingIncrement('stock', itemWithAvg.id);
    clearPendingWrite('stock', itemWithAvg.id);
    // Send explicit nulls for cleared optional fields so Firestore { merge: true } removes stale values
    const cloudPayload: Record<string, any> = {
      ...itemWithAvg,
      manualRate: hasManualOverride ? itemWithAvg.manualRate : null,
      rateUpdatedAt: hasManualOverride ? itemWithAvg.rateUpdatedAt : null,
      manualBaseQty: hasManualOverride ? itemWithAvg.manualBaseQty : null,
      rateResetAt: itemWithAvg.rateResetAt ? itemWithAvg.rateResetAt : null,
    };
    cloudDbService.saveDocument('stock', cloudPayload as StockItem).catch((err) => {
      console.warn('[Cloud Sync] Stock push note:', err);
    });
  },

  reorderStockItems: (items: StockItem[]): void => {
    const prevById = new Map(storageService.getStock().map((s) => [s.id, s.sortOrder]));
    const reordered = items.map((item, index) => ({
      ...item,
      sortOrder: index + 1,
    }));
    saveToStorage(STORAGE_KEYS.STOCK, reordered);
    // Only send changed sortOrders (or all if normalizing duplicates) in a single atomic batch
    const changed = reordered.filter((item) => prevById.get(item.id) !== item.sortOrder);
    const updates = (changed.length > 0 ? changed : reordered).map((item) => ({
      id: item.id,
      sortOrder: item.sortOrder,
    }));
    cloudDbService.reorderStockSortOrders(updates).catch((err) => {
      console.warn('[Cloud Sync] Stock reorder push note:', err);
    });
  },

  deleteStockItem: async (id: string): Promise<void> => {
    const stock = storageService.getStock();
    saveToStorage(STORAGE_KEYS.STOCK, stock.filter((s) => s.id !== id));
    return cloudDbService.deleteDocument('stock', id);
  },

  /**
   * Apply (direction = 1) or reverse (direction = -1) an invoice on stock.
   * Purchases add, sales subtract. The quantity change is sent to the cloud as an
   * ATOMIC INCREMENT (never as an absolute number), so two devices saving at the same
   * time - or a device with an older copy of the stock - can never overwrite each
   * other's movements. Quantity is not clamped at 0: clamping made "delete/edit a sale"
   * add back more than was removed, and cannot be combined with atomic increments.
   * The average purchase rate is re-derived from the full purchase history.
   * Multiple lines of the same product in one invoice are aggregated.
   */
  applyInvoiceToStock: (invoice: Invoice, direction: 1 | -1 = 1): void => {
    if (!invoice || isPaymentVoucher(invoice) || !Array.isArray(invoice.items)) return;
    const isPurchase = invoice.mode === 'purchase';
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0];
    const norm = (v?: string) => (v || '').trim().toLowerCase();
    const stock = storageService.getStock();
    const deltas = new Map<string, number>();
    // Each invoice line is matched to exactly ONE stock item (code match first, then name),
    // so a line can never move stock on two items that share a name.
    const lineTarget = (it: any): StockItem | undefined => {
      if (!it) return undefined;
      const ic = norm(it.code);
      const inm = norm(it.name);
      if (ic) {
        const byCode = stock.find((s) => norm(s.code) === ic);
        if (byCode) return byCode;
      }
      if (inm) return stock.find((s) => norm(s.nameBn) === inm || norm(s.nameEn) === inm);
      return undefined;
    };
    for (const it of invoice.items) {
      const target = lineTarget(it);
      if (!target) continue;
      const { qty: q } = toStockUnitQtyAndValue(it, target.unit === 'kg' ? 'kg' : 'pcs');
      if (q <= 0) continue;
      deltas.set(target.id, cleanStockQty((deltas.get(target.id) || 0) + q));
    }
    if (deltas.size === 0) return;
    const sign = (isPurchase ? 1 : -1) * direction;
    const isSalesInvoice = invoice.mode === 'sales';
    const invCreatedMs = invoice.createdAt ? new Date(invoice.createdAt).getTime() : 0;
    const saleTs = invCreatedMs > 0 ? invCreatedMs : Date.now();
    const lastUpdated = invoice.date || today;
    const changes: { item: StockItem; delta: number; cloudClearFields?: Record<string, any> }[] = [];
    const allInvoices = isSalesInvoice && direction === -1 ? storageService.getInvoices() : null;

    const updatedStock = stock.map((stockItem) => {
      const qty = deltas.get(stockItem.id);
      if (!qty) return stockItem;
      const delta = cleanStockQty(sign * qty);
      const oldQty = cleanStockQty(stockItem.quantity);
      const nextQty = cleanStockQty(oldQty + delta);
      const oldAvg = cleanStockRate(stockItem.purchaseAvgRate ?? stockItem.purchaseRate ?? stockItem.manualRate ?? 0);

      if (isSalesInvoice) {
        if (direction === 1) {
          const nextResetAt = Math.max(Number(stockItem.rateResetAt || 0), saleTs);
          const candidate: StockItem = {
            ...stockItem,
            quantity: nextQty,
            rateResetAt: nextResetAt,
            manualRate: undefined,
            rateUpdatedAt: undefined,
            manualBaseQty: undefined,
            lastUpdated,
          };
          const postAvg = computeEffectiveStockRate(candidate);
          const newAvg = cleanStockRate(postAvg != null ? postAvg : 0);
          const next: StockItem = {
            ...candidate,
            purchaseAvgRate: newAvg,
            purchaseRate: newAvg,
          };
          changes.push({
            item: next,
            delta,
            cloudClearFields: { manualRate: null, rateUpdatedAt: null, manualBaseQty: null },
          });
          return next;
        } else {
          // Reversing/editing a sales invoice: restore previous sales cutoff (if any) and recompute
          let nextResetAt = stockItem.rateResetAt;
          if (nextResetAt && Math.abs(Number(nextResetAt) - saleTs) <= 2000) {
            let prevSaleTs = 0;
            for (const other of allInvoices || []) {
              if (!other || other.id === invoice.id || isPaymentVoucher(other)) continue;
              if (other.mode !== 'sales') continue;
              const otherTs = getInvoiceTimestamp(other);
              if (otherTs <= 0 || otherTs > saleTs) continue;
              if (Array.isArray(other.items) && other.items.some((x) => matchInvoiceLineToStock(stockItem, x))) {
                if (otherTs > prevSaleTs) prevSaleTs = otherTs;
              }
            }
            nextResetAt = prevSaleTs > 0 ? prevSaleTs : undefined;
          }
          const candidate: StockItem = {
            ...stockItem,
            quantity: nextQty,
            rateResetAt: nextResetAt,
            lastUpdated,
          };
          const canRecomputeOnReverse =
            isMainDevice() || (Number(nextResetAt || 0) > 0 && Number(nextResetAt || 0) >= getJoinedAt());
          const restoredAvg = canRecomputeOnReverse ? computeEffectiveStockRate(candidate) : null;
          const newAvg = cleanStockRate(restoredAvg != null ? restoredAvg : oldAvg);
          const next: StockItem = {
            ...candidate,
            purchaseAvgRate: newAvg,
            purchaseRate: newAvg,
          };
          changes.push({
            item: next,
            delta,
            cloudClearFields: nextResetAt === undefined ? { rateResetAt: null } : undefined,
          });
          return next;
        }
      }

      // Purchase invoice: recompute weighted average from purchase history (respecting any prior sales rateResetAt).
      // On secondary devices holding only partial invoice history, skip recomputation if prior purchases may predate joinedAt.
      let newAvg = oldAvg;
      if (isPurchase) {
        const storedResetAt = Number(stockItem.rateResetAt || 0);
        const canRecomputeFromHistory =
          isMainDevice() ||
          oldAvg <= 0 ||
          (storedResetAt > 0 && storedResetAt >= getJoinedAt());
        if (canRecomputeFromHistory) {
          const historyAvg = computeEffectiveStockRate({ ...stockItem, quantity: nextQty });
          newAvg = cleanStockRate(historyAvg != null ? historyAvg : oldAvg);
        }
      }
      const next: StockItem = {
        ...stockItem,
        quantity: nextQty,
        purchaseAvgRate: newAvg,
        purchaseRate: newAvg,
        lastUpdated,
      };
      changes.push({ item: next, delta });
      return next;
    });
    saveToStorage(STORAGE_KEYS.STOCK, updatedStock);
    changes.forEach(({ item, delta, cloudClearFields }) => {
      const { quantity: _q, ...fields } = item;
      cloudDbService.incrementStockQuantity(item.id, delta, { ...fields, ...(cloudClearFields || {}) }).catch(() => {});
    });
  },

  // Permanent avg-rate guard: re-derive every stock item's average purchase rate from
  // the full invoice history (or user-defined manual rate / sales reset baseline) and repair any drift.
  // Runs only on the main device so secondary devices with partial invoice history never overwrite rates.
  reconcileStockAvgRates: (pushToCloud: boolean = true): number => {
    if (!isMainDevice()) return 0;
    const stock = storageService.getStock();
    const invoices = storageService.getInvoices();
    const fixed: StockItem[] = [];
    const updated = stock.map((item) => {
      const storedResetAt = Number(item?.rateResetAt || 0);
      const latestSalesTs = getLatestSalesTimestampForItem(item, invoices);
      const effectiveResetAt = Math.max(storedResetAt, latestSalesTs);
      const hasStaleManual =
        (item.manualRate !== undefined || item.rateUpdatedAt !== undefined || item.manualBaseQty !== undefined) &&
        effectiveResetAt > Number(item.rateUpdatedAt || 0);
      const needsResetAtSync = latestSalesTs > 0 && storedResetAt < latestSalesTs;

      const hist = computeEffectiveStockRate(item, invoices);
      if (hist == null && !hasStaleManual && !needsResetAtSync) return item;
      const cleanHist = hist != null ? cleanStockRate(hist) : cleanStockRate(item.purchaseAvgRate ?? 0);
      const curAvg = cleanStockRate(item.purchaseAvgRate ?? 0);
      const curRate = cleanStockRate(item.purchaseRate ?? 0);
      const rateDrifted = hist != null && (Math.abs(curAvg - cleanHist) > 0.005 || Math.abs(curRate - cleanHist) > 0.005);
      if (!rateDrifted && !hasStaleManual && !needsResetAtSync) return item;

      const next: StockItem = {
        ...item,
        purchaseAvgRate: cleanHist,
        purchaseRate: cleanHist,
        manualRate: hasStaleManual ? undefined : item.manualRate,
        rateUpdatedAt: hasStaleManual ? undefined : item.rateUpdatedAt,
        manualBaseQty: hasStaleManual ? undefined : item.manualBaseQty,
        rateResetAt: effectiveResetAt > 0 ? effectiveResetAt : item.rateResetAt,
      };
      fixed.push(next);
      return next;
    });
    if (fixed.length > 0) {
      saveToStorage(STORAGE_KEYS.STOCK, updated);
      // Only the rate fields are pushed - never the quantity - so an older local
      // quantity can never overwrite the real stock in the cloud.
      if (pushToCloud) {
        fixed.forEach((stk) =>
          cloudDbService.saveDocument('stock', {
            id: stk.id,
            purchaseAvgRate: stk.purchaseAvgRate,
            purchaseRate: stk.purchaseRate,
            manualRate: stk.manualRate ?? null,
            rateUpdatedAt: stk.rateUpdatedAt ?? null,
            manualBaseQty: stk.manualBaseQty ?? null,
            rateResetAt: stk.rateResetAt ?? null,
          } as any).catch(() => {})
        );
      }
    }
    return fixed.length;
  },

  // Parties
  getParties: (): Party[] => {
    const list = loadFromStorage<Party[]>(STORAGE_KEYS.PARTIES, INITIAL_PARTIES);
    const valid = Array.isArray(list) ? list.filter(Boolean) : INITIAL_PARTIES;
    // Due / advance are always derived from opening balance + chronological ledger
    return withComputedBalances(valid, storageService.getInvoices());
  },

  saveParty: (rawParty: Party): void => {
    const party = withComputedBalance(rawParty, storageService.getInvoices());
    const parties = storageService.getParties();
    const idx = parties.findIndex((p) => p.id === party.id);
    let updated: Party[];
    if (idx >= 0) {
      updated = [...parties];
      updated[idx] = party;
    } else {
      updated = [...parties, party];
    }
    saveToStorage(STORAGE_KEYS.PARTIES, updated);
    cloudDbService.saveDocument('parties', party).catch((err) => {
      console.warn('[Cloud Sync] Party push note:', err);
    });
  },

  // Recalculate a party's due/advance from opening balance + all its transactions (chronological)
  applyInvoiceToParty: (invoice: Invoice): void => {
    const parties = storageService.getParties(); // already recomputed
    const party = parties.find((p) =>
      invoice.partyId ? p.id === invoice.partyId : p.name.trim().toLowerCase() === (invoice.partyName || '').trim().toLowerCase()
    );
    if (!party) return;
    saveToStorage(STORAGE_KEYS.PARTIES, parties);
    cloudDbService.saveDocument('parties', party).catch(() => {});
  },

  // Staff
  getStaff: (): Staff[] => {
    const list = loadFromStorage<Staff[]>(STORAGE_KEYS.STAFF, INITIAL_STAFF);
    const validList = Array.isArray(list) ? list.filter(Boolean) : INITIAL_STAFF;
    return validList.map((stf) => ({
      ...stf,
      dailyRate: stf.category === 'office' ? Math.round(Number(stf.baseSalary || 0) / 30) : Math.round(Number(stf.baseSalary || 0) / 26),
    }));
  },

  saveStaff: (staff: Staff): void => {
    const dailyRate = staff.category === 'office' ? Math.round(Number(staff.baseSalary || 0) / 30) : Math.round(Number(staff.baseSalary || 0) / 26);
    const staffWithRate: Staff = { ...staff, dailyRate };
    const list = storageService.getStaff();
    const idx = list.findIndex((s) => s.id === staffWithRate.id);
    let updated: Staff[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = staffWithRate;
    } else {
      updated = [...list, staffWithRate];
    }
    saveToStorage(STORAGE_KEYS.STAFF, updated);
    cloudDbService.saveDocument('staff', staffWithRate).catch((err) => {
      console.warn('[Cloud Sync] Staff push note:', err);
    });
  },

  deleteStaff: async (id: string): Promise<void> => {
    const list = storageService.getStaff();
    saveToStorage(STORAGE_KEYS.STAFF, list.filter((s) => s.id !== id));
    return cloudDbService.deleteDocument('staff', id);
  },

  // Attendance
  getAttendance: (): AttendanceRecord[] => {
    const list = loadFromStorage<AttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, INITIAL_ATTENDANCE);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_ATTENDANCE;
  },

  saveAttendance: (att: AttendanceRecord): void => {
    const list = storageService.getAttendance();
    const idx = list.findIndex((a) => a.id === att.id);
    let updated: AttendanceRecord[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = att;
    } else {
      updated = [att, ...list];
    }
    saveToStorage(STORAGE_KEYS.ATTENDANCE, updated);
    cloudDbService.saveDocument('attendance', att).catch((err) => {
      console.warn('[Cloud Sync] Attendance push note:', err);
    });
  },

  // Petty Cash Expenses
  getPettyCash: (): PettyCashExpense[] => {
    const list = loadFromStorage<PettyCashExpense[]>(STORAGE_KEYS.PETTY_CASH, INITIAL_PETTY_CASH);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_PETTY_CASH;
  },

  savePettyCash: (exp: PettyCashExpense): void => {
    const list = storageService.getPettyCash();
    const idx = list.findIndex((e) => e.id === exp.id);
    let updated: PettyCashExpense[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = exp;
    } else {
      updated = [exp, ...list];
    }
    saveToStorage(STORAGE_KEYS.PETTY_CASH, updated);
    saveToStorage(STORAGE_KEYS.EXPENSES, updated);
    cloudDbService.saveDocument('pettyCash', exp).catch((err) => {
      console.warn('[Cloud Sync] PettyCash push note:', err);
    });
  },

  deletePettyCash: async (id: string): Promise<void> => {
    const list = storageService.getPettyCash();
    const filtered = list.filter((e) => e.id !== id);
    saveToStorage(STORAGE_KEYS.PETTY_CASH, filtered);
    saveToStorage(STORAGE_KEYS.EXPENSES, filtered);
    return cloudDbService.deleteDocument('pettyCash', id);
  },

  getPettyCashExpenses: (): PettyCashExpense[] => storageService.getPettyCash(),
  savePettyCashExpense: (exp: PettyCashExpense) => storageService.savePettyCash(exp),
  deletePettyCashExpense: (id: string) => storageService.deletePettyCash(id),

  // Car Expenses
  getCarExpenses: (): CarExpense[] => {
    const list = loadFromStorage<CarExpense[]>(STORAGE_KEYS.CAR_EXPENSES, INITIAL_CAR_EXPENSES);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_CAR_EXPENSES;
  },

  saveCarExpense: (exp: CarExpense): void => {
    const list = storageService.getCarExpenses();
    const idx = list.findIndex((e) => e.id === exp.id);
    let updated: CarExpense[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = exp;
    } else {
      updated = [exp, ...list];
    }
    saveToStorage(STORAGE_KEYS.CAR_EXPENSES, updated);
    cloudDbService.saveDocument('carExpenses', exp).catch((err) => {
      console.warn('[Cloud Sync] CarExpense push note:', err);
    });
  },

  deleteCarExpense: async (id: string): Promise<void> => {
    const list = storageService.getCarExpenses();
    saveToStorage(STORAGE_KEYS.CAR_EXPENSES, list.filter((e) => e.id !== id));
    return cloudDbService.deleteDocument('carExpenses', id);
  },

  // Dokan Payments
  getDokanPayments: (): DokanPayment[] => {
    const list = loadFromStorage<DokanPayment[]>(STORAGE_KEYS.DOKAN_PAYMENTS, INITIAL_DOKAN_PAYMENTS);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_DOKAN_PAYMENTS;
  },

  saveDokanPayment: (payment: DokanPayment): void => {
    const list = storageService.getDokanPayments();
    const idx = list.findIndex((p) => p.id === payment.id);
    let updated: DokanPayment[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = payment;
    } else {
      updated = [payment, ...list];
    }
    saveToStorage(STORAGE_KEYS.DOKAN_PAYMENTS, updated);
    cloudDbService.saveDocument('dokanPayments', payment).catch((err) => {
      console.warn('[Cloud Sync] DokanPayment push note:', err);
    });
  },

  deleteDokanPayment: async (id: string): Promise<void> => {
    const list = storageService.getDokanPayments();
    saveToStorage(STORAGE_KEYS.DOKAN_PAYMENTS, list.filter((p) => p.id !== id));
    return cloudDbService.deleteDocument('dokanPayments', id);
  },

  // Branch / China Office one-time opening balance (rolls forward automatically)
  getBranchOpening: (): BranchOpeningBalance => {
    const v = loadFromStorage<BranchOpeningBalance>(STORAGE_KEYS.BRANCH_OPENING, { amount: 0, side: 'dr' });
    return { amount: Number(v.amount) || 0, side: v.side === 'cr' ? 'cr' : 'dr', date: v.date };
  },
  saveBranchOpening: (o: BranchOpeningBalance): void => {
    saveToStorage(STORAGE_KEYS.BRANCH_OPENING, o);
    cloudDbService.saveDocument('appSettings', { id: 'branchOpening', ...o }).catch(() => {});
  },

  // Salary Status
  getSalaryPayments: (): Record<string, 'Paid' | 'Unpaid'> => loadFromStorage<Record<string, 'Paid' | 'Unpaid'>>(STORAGE_KEYS.SALARY_PAYMENTS, {}),
  getStaffPaymentStatus: (month: string, staffId: string): 'Paid' | 'Unpaid' => {
    const payments = storageService.getSalaryPayments();
    return payments[`${month}_${staffId}`] || 'Unpaid';
  },
  setStaffPaymentStatus: (month: string, staffId: string, status: 'Paid' | 'Unpaid'): void => {
    const payments = storageService.getSalaryPayments();
    const key = `${month}_${staffId}`;
    payments[key] = status;
    saveToStorage(STORAGE_KEYS.SALARY_PAYMENTS, payments);
    cloudDbService.saveDocument('salaryPayments', { id: key, staffId, month, status }).catch(() => {});
  },

  // Worker Tasks
  getWorkerTasks: (): WorkerTaskRecord[] => {
    const list = loadFromStorage<WorkerTaskRecord[]>(STORAGE_KEYS.WORKER_TASKS, INITIAL_WORKER_TASKS);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_WORKER_TASKS;
  },

  saveWorkerTask: (task: WorkerTaskRecord): void => {
    const list = storageService.getWorkerTasks();
    const idx = list.findIndex((t) => t.id === task.id);
    let updated: WorkerTaskRecord[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = task;
    } else {
      updated = [task, ...list];
    }
    saveToStorage(STORAGE_KEYS.WORKER_TASKS, updated);
    cloudDbService.saveDocument('workerTasks', task).catch(() => {});
  },

  deleteWorkerTask: async (id: string): Promise<void> => {
    const list = storageService.getWorkerTasks();
    saveToStorage(STORAGE_KEYS.WORKER_TASKS, list.filter((t) => t.id !== id));
    return cloudDbService.deleteDocument('workerTasks', id);
  },

  getWorkerDamagePenaltyForMonth: (workerId: string, monthStr: string): number => {
    const tasks = storageService.getWorkerTasks();
    let totalPenalty = 0;
    tasks.forEach((t) => {
      if (t.workerId === workerId && t.date && t.date.startsWith(monthStr)) {
        t.damages?.forEach((d) => { totalPenalty += Number(d.penaltyAmount) || 0; });
      }
    });
    return totalPenalty;
  },

  // Supervisor Samples
  getSupervisorSamples: (): SupervisorSampleRecord[] => {
    const list = loadFromStorage<SupervisorSampleRecord[]>(STORAGE_KEYS.SUPERVISOR_SAMPLES, INITIAL_SUPERVISOR_SAMPLES);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_SUPERVISOR_SAMPLES;
  },

  saveSupervisorSample: (sample: SupervisorSampleRecord): void => {
    const list = storageService.getSupervisorSamples();
    const idx = list.findIndex((s) => s.id === sample.id);
    let updated: SupervisorSampleRecord[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = sample;
    } else {
      updated = [sample, ...list];
    }
    saveToStorage(STORAGE_KEYS.SUPERVISOR_SAMPLES, updated);
    cloudDbService.saveDocument('supervisorSamples', sample).catch(() => {});
  },

  deleteSupervisorSample: async (id: string): Promise<void> => {
    const list = storageService.getSupervisorSamples();
    saveToStorage(STORAGE_KEYS.SUPERVISOR_SAMPLES, list.filter((s) => s.id !== id));
    return cloudDbService.deleteDocument('supervisorSamples', id);
  },

  // Punch Requests
  getPunchRequests: (): PunchLeaveRequest[] => {
    const list = loadFromStorage<PunchLeaveRequest[]>(STORAGE_KEYS.PUNCH_REQUESTS, INITIAL_PUNCH_REQUESTS);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_PUNCH_REQUESTS;
  },

  savePunchRequest: (req: PunchLeaveRequest): void => {
    const list = storageService.getPunchRequests();
    const idx = list.findIndex((r) => r.id === req.id);
    let updated: PunchLeaveRequest[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = req;
    } else {
      updated = [req, ...list];
    }
    saveToStorage(STORAGE_KEYS.PUNCH_REQUESTS, updated);
    cloudDbService.saveDocument('punchRequests', req).catch(() => {});
  },

  deletePunchRequest: async (id: string): Promise<void> => {
    const list = storageService.getPunchRequests();
    saveToStorage(STORAGE_KEYS.PUNCH_REQUESTS, list.filter((r) => r.id !== id));
    return cloudDbService.deleteDocument('punchRequests', id);
  },

  // Branch Consignments (শাখা অফিসে পণ্য প্রেরণের চালান)
  getBranchConsignments: (): BranchConsignment[] => {
    const list = loadFromStorage<BranchConsignment[]>(STORAGE_KEYS.BRANCH_CONSIGNMENTS, INITIAL_BRANCH_CONSIGNMENTS);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_BRANCH_CONSIGNMENTS;
  },

  saveBranchConsignment: (item: BranchConsignment): void => {
    const list = storageService.getBranchConsignments();
    const idx = list.findIndex((c) => c.id === item.id);
    let updated: BranchConsignment[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = item;
    } else {
      updated = [item, ...list];
    }
    saveToStorage(STORAGE_KEYS.BRANCH_CONSIGNMENTS, updated);
    cloudDbService.saveDocument('branchConsignments', item).catch((err) => {
      console.warn('[Cloud Sync] Branch Consignment push error:', err);
    });
  },

  deleteBranchConsignment: async (id: string): Promise<void> => {
    const list = storageService.getBranchConsignments();
    saveToStorage(STORAGE_KEYS.BRANCH_CONSIGNMENTS, list.filter((c) => c.id !== id));
    return cloudDbService.deleteDocument('branchConsignments', id);
  },

  // Branch RMB Remittances (শাখা অফিস থেকে প্রেরিত RMB প্রাপ্তি)
  getBranchRemittances: (): BranchRmbRemittance[] => {
    const list = loadFromStorage<BranchRmbRemittance[]>(STORAGE_KEYS.BRANCH_REMITTANCES, INITIAL_BRANCH_REMITTANCES);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_BRANCH_REMITTANCES;
  },

  saveBranchRemittance: (item: BranchRmbRemittance): void => {
    const list = storageService.getBranchRemittances();
    const idx = list.findIndex((r) => r.id === item.id);
    let updated: BranchRmbRemittance[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = item;
    } else {
      updated = [item, ...list];
    }
    saveToStorage(STORAGE_KEYS.BRANCH_REMITTANCES, updated);
    cloudDbService.saveDocument('branchRemittances', item).catch((err) => {
      console.warn('[Cloud Sync] Branch Remittance push error:', err);
    });
  },

  deleteBranchRemittance: async (id: string): Promise<void> => {
    const list = storageService.getBranchRemittances();
    saveToStorage(STORAGE_KEYS.BRANCH_REMITTANCES, list.filter((r) => r.id !== id));
    return cloudDbService.deleteDocument('branchRemittances', id);
  },

  // 3rd Party RMB to BDT Currency Conversions (থার্ড-পার্টি আরএমবি টু বিডিটি কনভার্শন)
  getRmbConversions: (): ThirdPartyRmbConversion[] => {
    const list = loadFromStorage<ThirdPartyRmbConversion[]>(STORAGE_KEYS.RMB_CONVERSIONS, INITIAL_RMB_CONVERSIONS);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_RMB_CONVERSIONS;
  },

  saveRmbConversion: (item: ThirdPartyRmbConversion): void => {
    const list = storageService.getRmbConversions();
    const idx = list.findIndex((c) => c.id === item.id);
    let updated: ThirdPartyRmbConversion[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = item;
    } else {
      updated = [item, ...list];
    }
    saveToStorage(STORAGE_KEYS.RMB_CONVERSIONS, updated);
    cloudDbService.saveDocument('rmbConversions', item).catch((err) => {
      console.warn('[Cloud Sync] RMB Conversion push error:', err);
    });
  },

  deleteRmbConversion: async (id: string): Promise<void> => {
    const list = storageService.getRmbConversions();
    saveToStorage(STORAGE_KEYS.RMB_CONVERSIONS, list.filter((c) => c.id !== id));
    return cloudDbService.deleteDocument('rmbConversions', id);
  },

  // Price Lists (দর তালিকা তৈরি - 3 pricing columns)
  getPriceLists: (): PriceList[] => {
    const list = loadFromStorage<PriceList[]>(STORAGE_KEYS.PRICE_LISTS, INITIAL_PRICE_LISTS);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_PRICE_LISTS;
  },

  savePriceList: (item: PriceList): void => {
    const list = storageService.getPriceLists();
    const idx = list.findIndex((p) => p.id === item.id);
    let updated: PriceList[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = item;
    } else {
      updated = [item, ...list];
    }
    saveToStorage(STORAGE_KEYS.PRICE_LISTS, updated);
    cloudDbService.saveDocument('priceLists', item).catch((err) => {
      console.warn('[Cloud Sync] Price list push error:', err);
    });
  },

  deletePriceList: async (id: string): Promise<void> => {
    const list = storageService.getPriceLists();
    saveToStorage(STORAGE_KEYS.PRICE_LISTS, list.filter((p) => p.id !== id));
    return cloudDbService.deleteDocument('priceLists', id);
  },

  // Worker Product Conversions (ওয়ার্কার আউটপুট রূপান্তর ও এক্সট্রাকশন)
  getWorkerConversions: (): WorkerProductConversion[] => {
    const list = loadFromStorage<WorkerProductConversion[]>(STORAGE_KEYS.WORKER_CONVERSIONS, INITIAL_WORKER_CONVERSIONS);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_WORKER_CONVERSIONS;
  },

  saveWorkerConversion: (item: WorkerProductConversion): void => {
    const list = storageService.getWorkerConversions();
    const idx = list.findIndex((c) => c.id === item.id);
    let updated: WorkerProductConversion[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = item;
    } else {
      updated = [item, ...list];
    }
    saveToStorage(STORAGE_KEYS.WORKER_CONVERSIONS, updated);
    cloudDbService.saveDocument('workerConversions', item).catch((err) => {
      console.warn('[Cloud Sync] Worker conversion push error:', err);
    });
  },

  deleteWorkerConversion: async (id: string): Promise<void> => {
    const list = storageService.getWorkerConversions();
    saveToStorage(STORAGE_KEYS.WORKER_CONVERSIONS, list.filter((c) => c.id !== id));
    return cloudDbService.deleteDocument('workerConversions', id);
  },

  // 3rd Parties Management
  getThirdParties: (): ThirdParty[] => {
    const list = loadFromStorage<ThirdParty[]>(STORAGE_KEYS.THIRD_PARTIES, INITIAL_THIRD_PARTIES);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_THIRD_PARTIES;
  },

  saveThirdParty: (item: ThirdParty): void => {
    const list = storageService.getThirdParties();
    const idx = list.findIndex((p) => p.id === item.id);
    let updated: ThirdParty[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = item;
    } else {
      updated = [item, ...list];
    }
    saveToStorage(STORAGE_KEYS.THIRD_PARTIES, updated);
    cloudDbService.saveDocument('thirdParties', item).catch((err) => {
      console.warn('[Cloud Sync] ThirdParty push error:', err);
    });
  },

  deleteThirdParty: async (id: string): Promise<void> => {
    const list = storageService.getThirdParties();
    saveToStorage(STORAGE_KEYS.THIRD_PARTIES, list.filter((p) => p.id !== id));
    return cloudDbService.deleteDocument('thirdParties', id);
  },

  // China Office Direct BDT Payments
  getChinaDirectPayments: (): ChinaDirectPayment[] => {
    const list = loadFromStorage<ChinaDirectPayment[]>(STORAGE_KEYS.CHINA_DIRECT_PAYMENTS, INITIAL_CHINA_DIRECT_PAYMENTS);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_CHINA_DIRECT_PAYMENTS;
  },

  saveChinaDirectPayment: (item: ChinaDirectPayment): void => {
    const list = storageService.getChinaDirectPayments();
    const idx = list.findIndex((p) => p.id === item.id);
    let updated: ChinaDirectPayment[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = item;
    } else {
      updated = [item, ...list];
    }
    saveToStorage(STORAGE_KEYS.CHINA_DIRECT_PAYMENTS, updated);
    cloudDbService.saveDocument('chinaDirectPayments', item).catch((err) => {
      console.warn('[Cloud Sync] ChinaDirectPayment push error:', err);
    });
  },

  deleteChinaDirectPayment: async (id: string): Promise<void> => {
    const list = storageService.getChinaDirectPayments();
    saveToStorage(STORAGE_KEYS.CHINA_DIRECT_PAYMENTS, list.filter((p) => p.id !== id));
    return cloudDbService.deleteDocument('chinaDirectPayments', id);
  },

  // Daily Cash Book Opening Balance & Manual Entries
  getCashBookOpeningBalance: (): number => {
    return loadFromStorage<number>(STORAGE_KEYS.CASH_BOOK_OPENING, 0);
  },

  setCashBookOpeningBalance: (val: number): void => {
    saveToStorage(STORAGE_KEYS.CASH_BOOK_OPENING, Number(val) || 0);
    // Also save to appSettings for cloud sync
    cloudDbService.saveDocument('appSettings', { id: 'cashBookOpening', key: 'cashBookOpening', value: String(val) }).catch(() => {});
  },

  getCashBookManualEntries: (): any[] => {
    const list = loadFromStorage<any[]>(STORAGE_KEYS.CASH_BOOK_ENTRIES, INITIAL_CASH_BOOK_ENTRIES);
    return Array.isArray(list) ? list.filter(Boolean) : INITIAL_CASH_BOOK_ENTRIES;
  },

  saveCashBookManualEntry: (entry: any): void => {
    const list = storageService.getCashBookManualEntries();
    const idx = list.findIndex((e: any) => e.id === entry.id);
    let updated: any[];
    if (idx >= 0) {
      updated = [...list];
      updated[idx] = entry;
    } else {
      updated = [entry, ...list];
    }
    saveToStorage(STORAGE_KEYS.CASH_BOOK_ENTRIES, updated);
  },

  deleteCashBookManualEntry: (id: string): void => {
    const list = storageService.getCashBookManualEntries();
    saveToStorage(STORAGE_KEYS.CASH_BOOK_ENTRIES, list.filter((e: any) => e.id !== id));
  },

  // Dokan Opening Balance
  getDokanOpeningBalance: (): number => {
    return loadFromStorage<number>(STORAGE_KEYS.DOKAN_OPENING, 0);
  },

  setDokanOpeningBalance: (val: number): void => {
    const num = Number(val) || 0;
    saveToStorage(STORAGE_KEYS.DOKAN_OPENING, num);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('rsr_dokan_opening_updated'));
    }
    const docData = {
      id: 'dokanOpening',
      key: 'dokanOpening',
      value: String(num),
      amount: num,
      updatedAt: new Date().toISOString(),
    };
    queuePendingWrites([{ col: 'appSettings', id: 'dokanOpening', data: stampForCloud(docData) }]);
    cloudDbService.saveDocument('appSettings', docData).catch(() => {});
  },

  // Missing Backup/Restore & Reset Methods
  exportFullBackup: (): string => {
    const backup = {
      version: '2.4.0',
      timestamp: new Date().toISOString(),
      company: storageService.getCompanyInfo(),
      invoices: storageService.getInvoices(),
      stock: storageService.getStock(),
      parties: storageService.getParties(),
      staff: storageService.getStaff(),
      attendance: storageService.getAttendance(),
      pettyCash: storageService.getPettyCash(),
      carExpenses: storageService.getCarExpenses(),
      dokanPayments: storageService.getDokanPayments(),
      workerTasks: storageService.getWorkerTasks(),
      punchRequests: storageService.getPunchRequests(),
      branchConsignments: storageService.getBranchConsignments(),
      branchRemittances: storageService.getBranchRemittances(),
      rmbConversions: storageService.getRmbConversions(),
      priceLists: storageService.getPriceLists(),
      workerConversions: storageService.getWorkerConversions(),
      thirdParties: storageService.getThirdParties(),
      chinaDirectPayments: storageService.getChinaDirectPayments(),
      dokanOpening: storageService.getDokanOpeningBalance(),
    };
    return JSON.stringify(backup, null, 2);
  },

  downloadBackup: (): void => {
    const json = storageService.exportFullBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rsr-backup-${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  restoreBackup: (jsonContent: string, syncToCloud: boolean = true): boolean => {
    try {
      const parsed = JSON.parse(jsonContent);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
      const known = ['company','invoices','stock','parties','staff','attendance','pettyCash','carExpenses','dokanPayments'];
      if (!known.some((k) => k in parsed)) return false;
      for (const k of Object.keys(parsed)) {
        if (k !== 'company' && known.includes(k) && !Array.isArray(parsed[k])) return false;
      }
      if (parsed.company) saveToStorage(STORAGE_KEYS.COMPANY, parsed.company);
      if (parsed.invoices) saveToStorage(STORAGE_KEYS.INVOICES, parsed.invoices);
      if (parsed.stock) saveToStorage(STORAGE_KEYS.STOCK, parsed.stock);
      if (parsed.parties) saveToStorage(STORAGE_KEYS.PARTIES, parsed.parties);
      if (parsed.staff) saveToStorage(STORAGE_KEYS.STAFF, parsed.staff);
      if (parsed.attendance) saveToStorage(STORAGE_KEYS.ATTENDANCE, parsed.attendance);
      if (parsed.pettyCash) saveToStorage(STORAGE_KEYS.PETTY_CASH, parsed.pettyCash);
      if (parsed.carExpenses) saveToStorage(STORAGE_KEYS.CAR_EXPENSES, parsed.carExpenses);
      if (parsed.dokanPayments) saveToStorage(STORAGE_KEYS.DOKAN_PAYMENTS, parsed.dokanPayments);
      if (parsed.workerTasks) saveToStorage(STORAGE_KEYS.WORKER_TASKS, parsed.workerTasks);
      if (parsed.punchRequests) saveToStorage(STORAGE_KEYS.PUNCH_REQUESTS, parsed.punchRequests);
      if (parsed.branchConsignments) saveToStorage(STORAGE_KEYS.BRANCH_CONSIGNMENTS, parsed.branchConsignments);
      if (parsed.branchRemittances) saveToStorage(STORAGE_KEYS.BRANCH_REMITTANCES, parsed.branchRemittances);
      if (parsed.rmbConversions) saveToStorage(STORAGE_KEYS.RMB_CONVERSIONS, parsed.rmbConversions);
      if (parsed.priceLists) saveToStorage(STORAGE_KEYS.PRICE_LISTS, parsed.priceLists);
      if (parsed.workerConversions) saveToStorage(STORAGE_KEYS.WORKER_CONVERSIONS, parsed.workerConversions);
      if (parsed.thirdParties) saveToStorage(STORAGE_KEYS.THIRD_PARTIES, parsed.thirdParties);
      if (parsed.chinaDirectPayments) saveToStorage(STORAGE_KEYS.CHINA_DIRECT_PAYMENTS, parsed.chinaDirectPayments);
      if ('dokanOpening' in parsed && parsed.dokanOpening !== undefined && parsed.dokanOpening !== null) {
        saveToStorage(STORAGE_KEYS.DOKAN_OPENING, Number(parsed.dokanOpening) || 0);
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('rsr_dokan_opening_updated'));
      }
      // A device that restores a backup owns that data: make it the MAIN device.
      // Otherwise a fresh install (e.g. new Windows) stays "secondary" and the
      // live cloud listeners filter out every old record and wipe the restored data to 0.
      if (syncToCloud) setDeviceRole('main');
      // Push the restored data to the cloud only if syncToCloud is true
      if (syncToCloud) {
        storageService.queueAllForCloud();
        ensureCloudAccess().catch(() => {}).finally(() => { flushPendingWrites().catch(() => {}); });
      }
      return true;
    } catch (e) {
      return false;
    }
  },

  restoreFromJSON: (json: string): boolean => storageService.restoreBackup(json),

  resetToFactorySeed: async (): Promise<void> => {
    await storageService.wipeAllDataClean(false); // Wipe including company but resetting to default
  },

  // Legacy
  getExpenses: (): OfficeExpense[] => storageService.getPettyCash(),
  saveExpense: (exp: OfficeExpense) => storageService.savePettyCash(exp as PettyCashExpense),
  deleteExpense: (id: string) => storageService.deletePettyCash(id),

  // Party reset marker (local + synced through company profile)
  getPartyResetAt: (): string => {
    const local = localStorage.getItem(PARTY_RESET_KEY) || '';
    const company = loadFromStorage<CompanyInfo>(STORAGE_KEYS.COMPANY, DEFAULT_COMPANY);
    const cloud = (company && company.partyResetAt) || '';
    return local > cloud ? local : cloud;
  },

  /**
   * Reset All Party Data:
   * - deletes every party transaction (invoices/payments linked to a party) locally and in the cloud
   * - clears the legacy ledger store
   * - sets every party's opening balance (default 0), due and advance to 0
   * - stores a reset timestamp so stale cached/synced copies are ignored forever
   */
  resetAllPartyData: async (openingBalances: Record<string, number> = {}): Promise<{ deletedTransactions: number; parties: number }> => {
    const resetAt = new Date().toISOString();
    const allInvoices = loadFromStorage<Invoice[]>(STORAGE_KEYS.INVOICES, []) || [];
    const partyInvoices = allInvoices.filter((inv) => inv && isPartyInvoice(inv));
    const remaining = allInvoices.filter((inv) => inv && !isPartyInvoice(inv));

    // 1. Mark reset first so any listener re-injecting old data is ignored
    localStorage.setItem(PARTY_RESET_KEY, resetAt);
    const company = storageService.getCompanyInfo();
    storageService.saveCompanyInfo({ ...company, partyResetAt: resetAt });

    // 2. Local wipe
    saveToStorage(STORAGE_KEYS.INVOICES, remaining);
    saveToStorage(STORAGE_KEYS.LEDGER, []);
    const rawParties = loadFromStorage<Party[]>(STORAGE_KEYS.PARTIES, []) || [];
    const resetParties: Party[] = rawParties.filter(Boolean).map((p) => ({
      ...p,
      openingBalance: Number(openingBalances[p.id]) || 0,
      currentDue: 0,
      currentAdvance: 0,
      totalTransactions: 0,
    }));
    const finalParties = withComputedBalances(resetParties, []);
    saveToStorage(STORAGE_KEYS.PARTIES, finalParties);

    // 3. Cloud wipe (includes any party invoice that exists only in the cloud)
    {
      try {
        const snap = await getDocs(collection(db, 'invoices'));
        const refs = snap.docs.filter((d) => isPartyInvoice(d.data() as Invoice)).map((d) => d.ref);
        for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
          const batch = writeBatch(db);
          refs.slice(i, i + FIRESTORE_BATCH_LIMIT).forEach((r) => batch.delete(r));
          await batch.commit();
        }
        try {
          const ledgerSnap = await getDocs(collection(db, 'ledger'));
          for (let i = 0; i < ledgerSnap.docs.length; i += FIRESTORE_BATCH_LIMIT) {
            const batch = writeBatch(db);
            ledgerSnap.docs.slice(i, i + FIRESTORE_BATCH_LIMIT).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        } catch {
          /* ledger collection may not exist / be permitted */
        }
        for (let i = 0; i < finalParties.length; i += FIRESTORE_BATCH_LIMIT) {
          const batch = writeBatch(db);
          finalParties.slice(i, i + FIRESTORE_BATCH_LIMIT).forEach((p) => batch.set(doc(db, 'parties', p.id), JSON.parse(JSON.stringify(stampForCloud(p)))));
          await batch.commit();
        }
      } catch (err) {
        console.warn('[Party Reset] Cloud wipe notice:', err);
      }
    }

    return { deletedTransactions: partyInvoices.length, parties: finalParties.length };
  },

  // Reset & Wipe
  wipeAllDataClean: async (preserveCompany: boolean = true): Promise<void> => {
    // 1. Attempt to wipe all cloud collections (Force Clean across cloud database)
    const collectionsToWipe = [
      'invoices', 'stock', 'parties', 'staff', 'attendance', 
      'pettyCash', 'carExpenses', 'dokanPayments', 'workerTasks', 
      'punchRequests', 'supervisorSamples', 'salaryPayments',
      'branchConsignments', 'branchRemittances', 'rmbConversions',
      'priceLists', 'workerConversions', 'thirdParties', 'chinaDirectPayments',
      'ledger', 'expenses'
    ];
    
    for (const colName of collectionsToWipe) {
      try {
        const snap = await getDocs(collection(db, colName));
        if (!snap.empty) {
          for (let i = 0; i < snap.docs.length; i += FIRESTORE_BATCH_LIMIT) {
            const batch = writeBatch(db);
            snap.docs.slice(i, i + FIRESTORE_BATCH_LIMIT).forEach((docSnap) => {
              batch.delete(docSnap.ref);
            });
            await batch.commit();
          }
        }
      } catch (err) {
        console.warn(`[Wipe] Cloud collection ${colName} wipe notice:`, err);
      }
    }

    // 2. Clear Local Storage completely
    const savedCompany = preserveCompany ? localStorage.getItem(STORAGE_KEYS.COMPANY) : null;
    const savedSession = localStorage.getItem('rsr_user_session_v1');
    const savedLang = localStorage.getItem('rsr_lang_pref');
    const savedTheme = localStorage.getItem('rsr_theme_pref');
    const purgeTime = new Date().toISOString();
    
    localStorage.clear();
    sessionStorage.clear();
    
    // 3. Restore basic preferences, user session and company if requested
    if (preserveCompany && savedCompany) {
      localStorage.setItem(STORAGE_KEYS.COMPANY, savedCompany);
    } else if (!preserveCompany) {
      saveToStorage(STORAGE_KEYS.COMPANY, DEFAULT_COMPANY);
    }
    
    if (savedSession) localStorage.setItem('rsr_user_session_v1', savedSession);
    if (savedLang) localStorage.setItem('rsr_lang_pref', savedLang);
    if (savedTheme) localStorage.setItem('rsr_theme_pref', savedTheme);
    localStorage.setItem('rsr_last_wipe_time', purgeTime);

    // 4. Explicitly set empty arrays for all data keys to ensure absolute zero state
    saveToStorage(STORAGE_KEYS.INVOICES, []);
    saveToStorage(STORAGE_KEYS.STOCK, []);
    saveToStorage(STORAGE_KEYS.PARTIES, []);
    saveToStorage(STORAGE_KEYS.STAFF, []);
    saveToStorage(STORAGE_KEYS.ATTENDANCE, []);
    saveToStorage(STORAGE_KEYS.PETTY_CASH, []);
    saveToStorage(STORAGE_KEYS.CAR_EXPENSES, []);
    saveToStorage(STORAGE_KEYS.DOKAN_PAYMENTS, []);
    saveToStorage(STORAGE_KEYS.WORKER_TASKS, []);
    saveToStorage(STORAGE_KEYS.PUNCH_REQUESTS, []);
    saveToStorage(STORAGE_KEYS.EXPENSES, []);
    saveToStorage(STORAGE_KEYS.SUPERVISOR_SAMPLES, []);
    saveToStorage(STORAGE_KEYS.SALARY_PAYMENTS, {});
    saveToStorage(STORAGE_KEYS.BRANCH_CONSIGNMENTS, []);
    saveToStorage(STORAGE_KEYS.BRANCH_REMITTANCES, []);
    saveToStorage(STORAGE_KEYS.RMB_CONVERSIONS, []);
    saveToStorage(STORAGE_KEYS.PRICE_LISTS, []);
    saveToStorage(STORAGE_KEYS.WORKER_CONVERSIONS, []);
    saveToStorage(STORAGE_KEYS.THIRD_PARTIES, []);
    saveToStorage(STORAGE_KEYS.CHINA_DIRECT_PAYMENTS, []);
    saveToStorage(STORAGE_KEYS.CASH_BOOK_ENTRIES, []);
    saveToStorage(STORAGE_KEYS.LEDGER, []);
  },

  resetToDefaults: async (): Promise<void> => {
    await storageService.wipeAllDataClean(true);
  },

  collectAllForCloud: (): { col: string; id: string; data: any }[] => {
    const sources: { key: string; data: any[] }[] = [
      { key: 'invoices', data: storageService.getInvoices() },
      { key: 'stock', data: storageService.getStock() },
      { key: 'parties', data: storageService.getParties() },
      { key: 'staff', data: storageService.getStaff() },
      { key: 'attendance', data: storageService.getAttendance() },
      { key: 'pettyCash', data: storageService.getPettyCash() },
      { key: 'carExpenses', data: storageService.getCarExpenses() },
      { key: 'dokanPayments', data: storageService.getDokanPayments() },
      { key: 'workerTasks', data: storageService.getWorkerTasks() },
      { key: 'punchRequests', data: storageService.getPunchRequests() },
      { key: 'branchConsignments', data: storageService.getBranchConsignments() },
      { key: 'branchRemittances', data: storageService.getBranchRemittances() },
      { key: 'rmbConversions', data: storageService.getRmbConversions() },
      { key: 'priceLists', data: storageService.getPriceLists() },
      { key: 'workerConversions', data: storageService.getWorkerConversions() },
      { key: 'thirdParties', data: storageService.getThirdParties() },
      { key: 'chinaDirectPayments', data: storageService.getChinaDirectPayments() },
    ];
    const items: { col: string; id: string; data: any }[] = [
      { col: 'company', id: 'main', data: storageService.getCompanyInfo() },
    ];
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEYS.DOKAN_OPENING) !== null) {
        const num = storageService.getDokanOpeningBalance();
        items.push({
          col: 'appSettings',
          id: 'dokanOpening',
          data: {
            id: 'dokanOpening',
            key: 'dokanOpening',
            value: String(num),
            amount: num,
            updatedAt: new Date().toISOString(),
          },
        });
      }
    } catch {}
    for (const s of sources) {
      for (const it of s.data || []) {
        if (it && it.id) items.push({ col: s.key, id: String(it.id), data: it });
      }
    }
    return items;
  },

  queueAllForCloud: (): number => {
    const items = storageService.collectAllForCloud();
    queuePendingWrites(items);
    return items.length;
  },

  uploadAllToCloud: async (
    onProgress?: (msg: string, percent?: number) => void
  ): Promise<{ success: boolean; count: number; queued?: number; error?: string }> => {
    try {
      onProgress?.('ক্লাউড অ্যাক্সেস যাচাই হচ্ছে...', 0);
      const count = storageService.queueAllForCloud();
      const ok = await ensureCloudAccess();
      if (!ok) return { success: false, count: 0, error: 'NO_ACCESS' };
      onProgress?.(`মোট ${count} টি রেকর্ড আপলোড হচ্ছে...`, 1);
      const left = await flushPendingWrites();
      onProgress?.('আপলোড সম্পন্ন', 100);
      return { success: left === 0, count, queued: left, error: left ? 'কিছু রেকর্ড এখনো অপেক্ষায় — ইন্টারনেট ফিরলে নিজে থেকেই যাবে' : undefined };
    } catch (err: any) {
      return { success: false, count: 0, error: err?.message };
    }
  },

  downloadAllFromCloud: async (onProgress?: (msg: string, percent?: number) => void): Promise<{ success: boolean; count: number; error?: string }> => {
    try {
      onProgress?.('ক্লাউড অ্যাক্সেস যাচাই হচ্ছে...', 0);
      if (!(await ensureCloudAccess())) return { success: false, count: 0, error: 'NO_ACCESS' };
      const mappings = [
        { col: 'invoices', key: STORAGE_KEYS.INVOICES },
        { col: 'stock', key: STORAGE_KEYS.STOCK },
        { col: 'parties', key: STORAGE_KEYS.PARTIES },
        { col: 'staff', key: STORAGE_KEYS.STAFF },
        { col: 'attendance', key: STORAGE_KEYS.ATTENDANCE },
        { col: 'pettyCash', key: STORAGE_KEYS.PETTY_CASH },
        { col: 'carExpenses', key: STORAGE_KEYS.CAR_EXPENSES },
        { col: 'dokanPayments', key: STORAGE_KEYS.DOKAN_PAYMENTS },
        { col: 'workerTasks', key: STORAGE_KEYS.WORKER_TASKS },
        { col: 'punchRequests', key: STORAGE_KEYS.PUNCH_REQUESTS },
        { col: 'branchConsignments', key: STORAGE_KEYS.BRANCH_CONSIGNMENTS },
        { col: 'branchRemittances', key: STORAGE_KEYS.BRANCH_REMITTANCES },
        { col: 'rmbConversions', key: STORAGE_KEYS.RMB_CONVERSIONS },
        { col: 'priceLists', key: STORAGE_KEYS.PRICE_LISTS },
        { col: 'workerConversions', key: STORAGE_KEYS.WORKER_CONVERSIONS },
        { col: 'thirdParties', key: STORAGE_KEYS.THIRD_PARTIES },
        { col: 'chinaDirectPayments', key: STORAGE_KEYS.CHINA_DIRECT_PAYMENTS },
      ];
      let total = 0;
      for (const m of mappings) {
        const idx = mappings.indexOf(m);
        onProgress?.(`${m.col} নামানো হচ্ছে...`, Math.round((idx / mappings.length) * 100));
        const snap = await withTimeout(getDocs(collection(db, m.col)), 30000, 'Download');
        if (!snap.empty) {
          const all: any[] = [];
          snap.forEach((d) => all.push(d.data()));
          const list = filterForDevice(m.col, all);
          if (list.length) {
            if (m.col === 'stock') {
              saveToStorage(m.key, list);
            } else {
              saveToStorage(m.key, mergeById(loadFromStorage<any[]>(m.key, []), list));
            }
          }
          total += list.length;
        }
      }
      try {
        const compDoc = await withTimeout(getDoc(doc(db, 'company', 'main')), 15000, 'Company Download');
        if (compDoc.exists()) {
          saveToStorage(STORAGE_KEYS.COMPANY, compDoc.data());
          total += 1;
        }
      } catch (e) {
        console.warn('[Download] company profile notice:', e);
      }

      try {
        const dokanDoc = await withTimeout(getDoc(doc(db, 'appSettings', 'dokanOpening')), 15000, 'Dokan Opening Download');
        if (dokanDoc.exists()) {
          const data = dokanDoc.data() as any;
          const parsed = Number(data?.amount ?? data?.value ?? 0);
          if (Number.isFinite(parsed)) {
            saveToStorage(STORAGE_KEYS.DOKAN_OPENING, parsed);
            if (typeof window !== 'undefined') window.dispatchEvent(new Event('rsr_dokan_opening_updated'));
            total += 1;
          }
        }
      } catch (e) {
        console.warn('[Download] dokan opening notice:', e);
      }

      return { success: true, count: total };
    } catch (err: any) {
      return { success: false, count: 0, error: err?.message };
    }
  },
};
