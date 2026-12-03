import type { AttendanceRecord, CarExpense, OfficeExpense, PettyCashExpense, Staff } from '../types';
import { computeStaffPayroll } from './payrollCalc';

export type EstimationMode = 'missing_only' | 'before_ref_estimated';

export interface MonthlyManualOverride {
  petty?: number;
  car?: number;
  staffCost?: number;
}

export interface MonthlyAvgConfig {
  companyStartDate: string; // YYYY-MM-DD, default '2026-05-01'
  endMonth: string; // YYYY-MM, auto-detected if empty
  refMonths: string[]; // 1-2 reference YYYY-MM months, auto-detected if empty
  estimationScalePct: number; // 100 = exact ref avg
  estimationMode: EstimationMode;
  monthlyOverrides?: Record<string, MonthlyManualOverride>;
}

export interface MonthActualBreakdown {
  month: string;
  pettyCashOut: number;
  carOut: number;
  staffSalaryOut: number;
  total: number;
  pettyCats: Record<string, number>;
  carCats: Record<string, number>;
  entryCount: number;
}

export interface MonthlyTimelineRow {
  month: string;
  monthLabel: string;
  monthWeight: number;
  isEstimated: boolean;
  isRefMonth: boolean;
  hasManualOverride: boolean;
  petty: number;
  car: number;
  staffCost: number;
  total: number;
  actualTotal: number;
  pettyCats: Record<string, number>;
  carCats: Record<string, number>;
}

export interface CategoryAverageRow {
  id: string;
  scopeKey: 'staff' | 'petty' | 'car';
  scope: string;
  head: string;
  badgeColor: string;
  refMonthlyAvg: number;
  actualTotal: number;
  estimatedTotal: number;
  cumulativeTotal: number;
  avgMonthlyCost: number;
  pct: number;
}

export interface MonthlyAverageAnalysis {
  config: MonthlyAvgConfig;
  startDate: string;
  startMonth: string;
  endMonth: string;
  refMonths: string[];
  availableMonths: Array<{ month: string; label: string; actualTotal: number }>;
  refRows: MonthActualBreakdown[];
  refAvgPetty: number;
  refAvgCar: number;
  refAvgStaff: number;
  refAvgTotal: number;
  monthRows: MonthlyTimelineRow[];
  totalMonthsCount: number;
  totalMonthsWeight: number;
  actualMonthsCount: number;
  estimatedMonthsCount: number;
  cumulativePetty: number;
  cumulativeCar: number;
  cumulativeStaff: number;
  cumulativeGrandTotal: number;
  actualGrandTotal: number;
  estimatedGrandTotal: number;
  avgMonthlyPetty: number;
  avgMonthlyCar: number;
  avgMonthlyStaff: number;
  avgMonthlyGrandTotal: number;
  dailyAvgCost: number;
  pettyPct: number;
  carPct: number;
  staffPct: number;
  categoryBreakdown: CategoryAverageRow[];
  hasAnyReferenceData: boolean;
}

const STORAGE_KEY = 'rsr_monthly_avg_cost_config_v1';

export const DEFAULT_COMPANY_START_DATE = '2026-05-01';

export function loadMonthlyAvgConfig(): Partial<MonthlyAvgConfig> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed as Partial<MonthlyAvgConfig>;
  } catch {
    /* ignore storage read failure */
  }
  return {};
}

export function saveMonthlyAvgConfig(cfg: MonthlyAvgConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore storage write failure */
  }
}

export function formatMonthLabel(monthStr: string, lang: 'bn' | 'en'): string {
  if (!monthStr || !/^\d{4}-\d{2}$/.test(monthStr)) return monthStr || '';
  const [y, m] = monthStr.split('-').map(Number);
  if (lang === 'bn') {
    const bnMonths = [
      'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
      'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
    ];
    return `${bnMonths[m - 1] || monthStr} ${y}`;
  }
  const d = new Date(y, m - 1, 1);
  return isNaN(d.getTime()) ? monthStr : d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function shiftMonth(monthStr: string, deltaMonths: number): string {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return monthStr;
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function listMonthsBetween(startMonth: string, endMonth: string, maxMonths = 120): string[] {
  if (!/^\d{4}-\d{2}$/.test(startMonth) || !/^\d{4}-\d{2}$/.test(endMonth)) return [];
  if (startMonth > endMonth) return [];
  const result: string[] = [];
  let cur = startMonth;
  let guard = 0;
  while (cur <= endMonth && guard < maxMonths) {
    result.push(cur);
    cur = shiftMonth(cur, 1);
    guard += 1;
  }
  return result;
}

export function normalizePettyCatKey(cat?: string): string {
  if (!cat) return 'other';
  if (cat === 'tea_snacks' || cat === 'tea' || cat === 'food_tea' || cat === 'tea_food') return 'tea_snacks';
  if (cat === 'rent' || cat === 'godown_rent') return 'rent';
  if (cat === 'courier_bill' || cat === 'courier_transport') return 'courier_bill';
  if (cat === 'transport_allowance' || cat === 'transport') return 'transport_allowance';
  if (cat === 'labor' || cat === 'labour_coolie' || cat === 'coolie_labor') return 'coolie_labor';
  if (cat === 'service_charge') return 'service_charge';
  if (cat === 'stationery') return 'stationery';
  if (cat === 'utility' || cat === 'utility_bills' || cat === 'electricity' || cat === 'bills') return 'utility';
  if (cat === 'maintenance' || cat === 'repair' || cat === 'cleaning_maint') return 'maintenance';
  if (cat === 'entertainment') return 'entertainment';
  return 'other';
}

export function getPettyCatLabel(key: string, lang: 'bn' | 'en'): string {
  switch (key) {
    case 'tea_snacks':
      return lang === 'bn' ? 'আপ্যায়ন, চা ও নাস্তা' : 'Tea & Snacks';
    case 'rent':
      return lang === 'bn' ? 'বাড়ি / গোডাউন ভাড়া' : 'House / Godown Rent';
    case 'courier_bill':
      return lang === 'bn' ? 'কুরিয়ার বিল' : 'Courier Bill';
    case 'transport_allowance':
      return lang === 'bn' ? 'যাতায়াত ও লোকাল ভাড়া' : 'Transport Allowance';
    case 'coolie_labor':
      return lang === 'bn' ? 'কুলি ও লেবার মজুরি' : 'Coolie & Labor';
    case 'service_charge':
      return lang === 'bn' ? 'সার্ভিস চার্জ ও ফি' : 'Service Charge';
    case 'stationery':
      return lang === 'bn' ? 'খাতা, কলম ও স্টেশনারি' : 'Stationery & Printing';
    case 'utility':
      return lang === 'bn' ? 'বিদ্যুৎ ও ইউটিলিটি বিল' : 'Electricity & Utility';
    case 'maintenance':
      return lang === 'bn' ? 'অফিস পরিচ্ছন্নতা ও মেনটেনেন্স' : 'Office Maintenance';
    case 'entertainment':
      return lang === 'bn' ? 'আপ্যায়ন ও মেহমানদারি' : 'Entertainment';
    default:
      return lang === 'bn' ? 'অন্যান্য পরিচালন ব্যয়' : 'Other Expenses';
  }
}

export function normalizeCarCatKey(cat?: string): string {
  if (!cat) return 'other';
  if (cat === 'fuel' || cat === 'fuel_gas') return 'fuel';
  if (cat === 'maintenance' || cat === 'repair_servicing') return 'maintenance';
  if (cat === 'driver_salary' || cat === 'driver_salary_food' || cat === 'driver_allowance') return 'driver_salary';
  if (cat === 'toll' || cat === 'toll_parking') return 'toll';
  if (cat === 'papers' || cat === 'papers_tax') return 'papers';
  if (cat === 'truck_rent' || cat === 'garage') return 'truck_rent';
  return 'other';
}

export function getCarCatLabel(key: string, lang: 'bn' | 'en'): string {
  switch (key) {
    case 'fuel':
      return lang === 'bn' ? 'গাড়ির জ্বালানি তেল ও গ্যাস' : 'Fuel & Gas';
    case 'maintenance':
      return lang === 'bn' ? 'গাড়ি মেরামত ও পার্টস সার্ভিসিং' : 'Vehicle Repair & Maintenance';
    case 'driver_salary':
      return lang === 'bn' ? 'ড্রাইভারের বেতন ও ভাতাদি' : 'Driver Salary & Allowance';
    case 'toll':
      return lang === 'bn' ? 'টোল ও পার্কিং ফি' : 'Toll & Parking';
    case 'papers':
      return lang === 'bn' ? 'গাড়ির কাগজপত্র ও ট্যাক্স' : 'Vehicle Papers & Tax';
    case 'truck_rent':
      return lang === 'bn' ? 'ট্রাক / পিকআপ ভাড়া ও গ্যারেজ' : 'Truck Rent & Garage';
    default:
      return lang === 'bn' ? 'অন্যান্য পরিবহন খরচ' : 'Other Transport Cost';
  }
}

export function computeActualMonthBreakdown(
  monthStr: string,
  expenses: Array<PettyCashExpense | OfficeExpense>,
  carExpenses: CarExpense[],
  staff: Staff[],
  attendance: AttendanceRecord[]
): MonthActualBreakdown {
  const pettyList = (expenses || []).filter(
    (e) => (e.type === 'out' || !e.type) && e.date && e.date.startsWith(monthStr)
  );
  const pettyCashOut = pettyList.reduce((s, e) => s + Number(e.amount || 0), 0);
  const pettyCats: Record<string, number> = {};
  pettyList.forEach((e) => {
    const k = normalizePettyCatKey(e.category);
    pettyCats[k] = (pettyCats[k] || 0) + Number(e.amount || 0);
  });

  const carList = (carExpenses || []).filter((c) => c.date && c.date.startsWith(monthStr));
  const carOut = carList.reduce((s, c) => s + Number(c.amount || 0), 0);
  const carCats: Record<string, number> = {};
  carList.forEach((c) => {
    const k = normalizeCarCatKey(c.category);
    carCats[k] = (carCats[k] || 0) + Number(c.amount || 0);
  });

  let staffSalaryOut = 0;
  let activeStaffCount = 0;
  (staff || []).forEach((stf) => {
    const calc = computeStaffPayroll(stf, attendance || [], monthStr);
    const gross = (Number(calc.earnedBase) || 0) + (Number(calc.totalOtAmount) || 0);
    if (gross > 0) activeStaffCount += 1;
    staffSalaryOut += gross;
  });

  return {
    month: monthStr,
    pettyCashOut,
    carOut,
    staffSalaryOut,
    total: pettyCashOut + carOut + staffSalaryOut,
    pettyCats,
    carCats,
    entryCount: pettyList.length + carList.length + activeStaffCount,
  };
}

export function computeMonthlyAverageAnalysis(params: {
  expenses: Array<PettyCashExpense | OfficeExpense>;
  carExpenses: CarExpense[];
  staff: Staff[];
  attendance: AttendanceRecord[];
  todayStr: string;
  lang: 'bn' | 'en';
  configOverride?: Partial<MonthlyAvgConfig>;
}): MonthlyAverageAnalysis {
  const { expenses, carExpenses, staff, attendance, todayStr, lang, configOverride } = params;
  const currentMonth = (todayStr || new Date().toISOString().slice(0, 10)).slice(0, 7);
  const prevMonth = shiftMonth(currentMonth, -1);

  const rawStartDate = configOverride?.companyStartDate;
  const startDate =
    rawStartDate && /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate)
      ? rawStartDate
      : DEFAULT_COMPANY_START_DATE;
  const startMonth = startDate.slice(0, 7);
  const startDay = Math.max(1, Number(startDate.slice(8, 10)) || 1);

  const scanEndMonth =
    configOverride?.endMonth && /^\d{4}-\d{2}$/.test(configOverride.endMonth) && configOverride.endMonth > currentMonth
      ? configOverride.endMonth
      : currentMonth;

  const candidateMonths = listMonthsBetween(
    startMonth <= scanEndMonth ? startMonth : scanEndMonth,
    scanEndMonth
  );

  const actualByMonth: Record<string, MonthActualBreakdown> = {};
  const activeMonths: string[] = [];
  candidateMonths.forEach((m) => {
    const bd = computeActualMonthBreakdown(m, expenses, carExpenses, staff, attendance);
    actualByMonth[m] = bd;
    if (bd.total > 0) activeMonths.push(m);
  });

  const completedActiveMonths = activeMonths.filter((m) => m < currentMonth);

  // Determine default reference months (prefer last 2 completed active months, else last 2 active months)
  const autoRefMonths =
    completedActiveMonths.length >= 2
      ? completedActiveMonths.slice(-2)
      : activeMonths.length >= 2
      ? activeMonths.slice(-2)
      : activeMonths.length === 1
      ? [activeMonths[0]]
      : [prevMonth >= startMonth ? prevMonth : currentMonth];

  // Determine default end month
  const autoEndMonth =
    completedActiveMonths.length >= 2
      ? prevMonth >= startMonth
        ? prevMonth
        : currentMonth
      : activeMonths.includes(currentMonth)
      ? currentMonth
      : prevMonth >= startMonth
      ? prevMonth
      : currentMonth;

  const chosenEndMonth =
    configOverride?.endMonth && /^\d{4}-\d{2}$/.test(configOverride.endMonth)
      ? configOverride.endMonth
      : autoEndMonth;
  const effectiveEndMonth = chosenEndMonth >= startMonth ? chosenEndMonth : startMonth;

  // Ensure every month up to effectiveEndMonth is computed
  const timelineMonths = listMonthsBetween(startMonth, effectiveEndMonth);
  timelineMonths.forEach((m) => {
    if (!actualByMonth[m]) {
      actualByMonth[m] = computeActualMonthBreakdown(m, expenses, carExpenses, staff, attendance);
    }
  });

  const rawRefMonths = (configOverride?.refMonths || []).filter(
    (m) => /^\d{4}-\d{2}$/.test(m)
  );
  const dedupRefMonths = Array.from(new Set(rawRefMonths.length > 0 ? rawRefMonths : autoRefMonths)).sort();
  dedupRefMonths.forEach((m) => {
    if (!actualByMonth[m]) {
      actualByMonth[m] = computeActualMonthBreakdown(m, expenses, carExpenses, staff, attendance);
    }
  });

  const estimationScalePct =
    configOverride?.estimationScalePct !== undefined && !isNaN(Number(configOverride.estimationScalePct))
      ? Math.max(0, Math.min(300, Number(configOverride.estimationScalePct)))
      : 100;
  const estimationMode: EstimationMode = configOverride?.estimationMode || 'missing_only';
  const monthlyOverrides: Record<string, MonthlyManualOverride> = configOverride?.monthlyOverrides || {};

  const resolvedConfig: MonthlyAvgConfig = {
    companyStartDate: startDate,
    endMonth: effectiveEndMonth,
    refMonths: dedupRefMonths,
    estimationScalePct,
    estimationMode,
    monthlyOverrides,
  };

  const refRows = dedupRefMonths.map((m) => actualByMonth[m]);
  const refDivisor = Math.max(1, refRows.length);
  const refAvgPetty = refRows.reduce((s, r) => s + r.pettyCashOut, 0) / refDivisor;
  const refAvgCar = refRows.reduce((s, r) => s + r.carOut, 0) / refDivisor;
  const refAvgStaff = refRows.reduce((s, r) => s + r.staffSalaryOut, 0) / refDivisor;
  const refAvgTotal = refAvgPetty + refAvgCar + refAvgStaff;

  const refAvgPettyCats: Record<string, number> = {};
  const refAvgCarCats: Record<string, number> = {};
  refRows.forEach((r) => {
    Object.entries(r.pettyCats).forEach(([k, v]) => {
      refAvgPettyCats[k] = (refAvgPettyCats[k] || 0) + v / refDivisor;
    });
    Object.entries(r.carCats).forEach(([k, v]) => {
      refAvgCarCats[k] = (refAvgCarCats[k] || 0) + v / refDivisor;
    });
  });

  const scale = estimationScalePct / 100;
  const earliestRefMonth = dedupRefMonths[0] || effectiveEndMonth;
  const hasAnyReferenceData = refAvgTotal > 0;

  const scaleCatDistribution = (
    baseCats: Record<string, number>,
    baseTotal: number,
    targetTotal: number
  ): Record<string, number> => {
    if (targetTotal <= 0) return {};
    if (baseTotal > 0 && Object.keys(baseCats).length > 0) {
      const ratio = targetTotal / baseTotal;
      const out: Record<string, number> = {};
      Object.entries(baseCats).forEach(([k, v]) => {
        out[k] = v * ratio;
      });
      return out;
    }
    if (Object.keys(refAvgPettyCats).length > 0 && baseCats === refAvgPettyCats) {
      return { ...refAvgPettyCats };
    }
    return { other: targetTotal };
  };

  const monthRows: MonthlyTimelineRow[] = timelineMonths.map((m) => {
    const actual = actualByMonth[m];
    const isRefMonth = dedupRefMonths.includes(m);
    const ov = monthlyOverrides[m];
    const hasManualOverride = Boolean(
      ov && (ov.petty !== undefined || ov.car !== undefined || ov.staffCost !== undefined)
    );

    // Month pro-rata weight if startDay > 1 on the company start month
    let monthWeight = 1;
    if (m === startMonth && startDay > 1) {
      const [y, mon] = m.split('-').map(Number);
      const daysInMonth = new Date(y, mon, 0).getDate();
      monthWeight = Math.max(0.01, (daysInMonth - startDay + 1) / daysInMonth);
    }

    let isEstimated = false;
    if (!isRefMonth && hasAnyReferenceData) {
      if (estimationMode === 'before_ref_estimated') {
        isEstimated = m < earliestRefMonth || actual.total <= 0;
      } else {
        isEstimated = actual.total <= 0;
      }
    }

    const basePetty = isEstimated ? Math.round(refAvgPetty * scale * monthWeight) : actual.pettyCashOut;
    const baseCar = isEstimated ? Math.round(refAvgCar * scale * monthWeight) : actual.carOut;
    const baseStaff = isEstimated ? Math.round(refAvgStaff * scale * monthWeight) : actual.staffSalaryOut;

    const petty = ov?.petty !== undefined ? Math.max(0, Number(ov.petty) || 0) : basePetty;
    const car = ov?.car !== undefined ? Math.max(0, Number(ov.car) || 0) : baseCar;
    const staffCost = ov?.staffCost !== undefined ? Math.max(0, Number(ov.staffCost) || 0) : baseStaff;
    const total = petty + car + staffCost;

    let pettyCats: Record<string, number> = {};
    if (ov?.petty !== undefined) {
      const refSum = Object.values(isEstimated ? refAvgPettyCats : actual.pettyCats).reduce((a, b) => a + b, 0);
      pettyCats = scaleCatDistribution(
        isEstimated || refSum === 0 ? refAvgPettyCats : actual.pettyCats,
        isEstimated || refSum === 0 ? refAvgPetty : refSum,
        petty
      );
    } else if (isEstimated) {
      Object.entries(refAvgPettyCats).forEach(([k, v]) => {
        pettyCats[k] = v * scale * monthWeight;
      });
    } else {
      pettyCats = { ...actual.pettyCats };
    }

    let carCats: Record<string, number> = {};
    if (ov?.car !== undefined) {
      const refSum = Object.values(isEstimated ? refAvgCarCats : actual.carCats).reduce((a, b) => a + b, 0);
      carCats = scaleCatDistribution(
        isEstimated || refSum === 0 ? refAvgCarCats : actual.carCats,
        isEstimated || refSum === 0 ? refAvgCar : refSum,
        car
      );
    } else if (isEstimated) {
      Object.entries(refAvgCarCats).forEach(([k, v]) => {
        carCats[k] = v * scale * monthWeight;
      });
    } else {
      carCats = { ...actual.carCats };
    }

    return {
      month: m,
      monthLabel: formatMonthLabel(m, lang),
      monthWeight,
      isEstimated: hasManualOverride ? false : isEstimated,
      isRefMonth,
      hasManualOverride,
      petty,
      car,
      staffCost,
      total,
      actualTotal: actual.total,
      pettyCats,
      carCats,
    };
  });

  const totalMonthsCount = monthRows.length;
  const totalMonthsWeight = monthRows.reduce((s, r) => s + r.monthWeight, 0);
  const actualMonthsCount = monthRows.filter((r) => !r.isEstimated).length;
  const estimatedMonthsCount = monthRows.filter((r) => r.isEstimated).length;

  const cumulativePetty = monthRows.reduce((s, r) => s + r.petty, 0);
  const cumulativeCar = monthRows.reduce((s, r) => s + r.car, 0);
  const cumulativeStaff = monthRows.reduce((s, r) => s + r.staffCost, 0);
  const cumulativeGrandTotal = cumulativePetty + cumulativeCar + cumulativeStaff;

  const actualGrandTotal = monthRows.filter((r) => !r.isEstimated).reduce((s, r) => s + r.total, 0);
  const estimatedGrandTotal = monthRows.filter((r) => r.isEstimated).reduce((s, r) => s + r.total, 0);

  const avgDivisor = totalMonthsWeight > 0 ? totalMonthsWeight : 1;
  const avgMonthlyPetty = Math.round(cumulativePetty / avgDivisor);
  const avgMonthlyCar = Math.round(cumulativeCar / avgDivisor);
  const avgMonthlyStaff = Math.round(cumulativeStaff / avgDivisor);
  const avgMonthlyGrandTotal = Math.round(cumulativeGrandTotal / avgDivisor);
  const dailyAvgCost = Math.round(avgMonthlyGrandTotal / 30);

  const pettyPct = cumulativeGrandTotal > 0 ? Math.round((cumulativePetty / cumulativeGrandTotal) * 100) : 0;
  const carPct = cumulativeGrandTotal > 0 ? Math.round((cumulativeCar / cumulativeGrandTotal) * 100) : 0;
  const staffPct = cumulativeGrandTotal > 0 ? Math.round((cumulativeStaff / cumulativeGrandTotal) * 100) : 0;

  // Build Category Breakdown across all months
  const categoryBreakdown: CategoryAverageRow[] = [];

  if (cumulativeStaff > 0 || refAvgStaff > 0) {
    const actualStaffSum = monthRows.filter((r) => !r.isEstimated).reduce((s, r) => s + r.staffCost, 0);
    const estStaffSum = monthRows.filter((r) => r.isEstimated).reduce((s, r) => s + r.staffCost, 0);
    categoryBreakdown.push({
      id: 'staff_payroll',
      scopeKey: 'staff',
      scope: lang === 'bn' ? 'কোম্পানি পে-রোল' : 'Company Payroll',
      head: lang === 'bn' ? 'স্টাফদের মাসিক মোট বেতন বিল (গ্রস)' : 'Staff Monthly Payroll Bill (Gross)',
      badgeColor: 'bg-purple-100 text-purple-800 border-purple-300',
      refMonthlyAvg: Math.round(refAvgStaff),
      actualTotal: Math.round(actualStaffSum),
      estimatedTotal: Math.round(estStaffSum),
      cumulativeTotal: Math.round(cumulativeStaff),
      avgMonthlyCost: Math.round(cumulativeStaff / avgDivisor),
      pct: cumulativeGrandTotal > 0 ? (cumulativeStaff / cumulativeGrandTotal) * 100 : 0,
    });
  }

  const allPettyKeys = new Set<string>();
  monthRows.forEach((r) => Object.keys(r.pettyCats).forEach((k) => allPettyKeys.add(k)));
  allPettyKeys.forEach((k) => {
    const actualSum = monthRows.filter((r) => !r.isEstimated).reduce((s, r) => s + (r.pettyCats[k] || 0), 0);
    const estSum = monthRows.filter((r) => r.isEstimated).reduce((s, r) => s + (r.pettyCats[k] || 0), 0);
    const cumSum = actualSum + estSum;
    if (cumSum <= 0) return;
    categoryBreakdown.push({
      id: `petty_${k}`,
      scopeKey: 'petty',
      scope: lang === 'bn' ? 'অফিস পেটি ক্যাশ' : 'Office Petty Cash',
      head: getPettyCatLabel(k, lang),
      badgeColor: 'bg-amber-100 text-amber-900 border-amber-300',
      refMonthlyAvg: Math.round(refAvgPettyCats[k] || 0),
      actualTotal: Math.round(actualSum),
      estimatedTotal: Math.round(estSum),
      cumulativeTotal: Math.round(cumSum),
      avgMonthlyCost: Math.round(cumSum / avgDivisor),
      pct: cumulativeGrandTotal > 0 ? (cumSum / cumulativeGrandTotal) * 100 : 0,
    });
  });

  const allCarKeys = new Set<string>();
  monthRows.forEach((r) => Object.keys(r.carCats).forEach((k) => allCarKeys.add(k)));
  allCarKeys.forEach((k) => {
    const actualSum = monthRows.filter((r) => !r.isEstimated).reduce((s, r) => s + (r.carCats[k] || 0), 0);
    const estSum = monthRows.filter((r) => r.isEstimated).reduce((s, r) => s + (r.carCats[k] || 0), 0);
    const cumSum = actualSum + estSum;
    if (cumSum <= 0) return;
    categoryBreakdown.push({
      id: `car_${k}`,
      scopeKey: 'car',
      scope: lang === 'bn' ? 'গাড়ি ও পরিবহন' : 'Car & Transport',
      head: getCarCatLabel(k, lang),
      badgeColor: 'bg-sky-100 text-sky-900 border-sky-300',
      refMonthlyAvg: Math.round(refAvgCarCats[k] || 0),
      actualTotal: Math.round(actualSum),
      estimatedTotal: Math.round(estSum),
      cumulativeTotal: Math.round(cumSum),
      avgMonthlyCost: Math.round(cumSum / avgDivisor),
      pct: cumulativeGrandTotal > 0 ? (cumSum / cumulativeGrandTotal) * 100 : 0,
    });
  });

  categoryBreakdown.sort((a, b) => b.cumulativeTotal - a.cumulativeTotal);

  const availableMonths = candidateMonths.map((m) => ({
    month: m,
    label: formatMonthLabel(m, lang),
    actualTotal: actualByMonth[m]?.total || 0,
  }));

  return {
    config: resolvedConfig,
    startDate,
    startMonth,
    endMonth: effectiveEndMonth,
    refMonths: dedupRefMonths,
    availableMonths,
    refRows,
    refAvgPetty,
    refAvgCar,
    refAvgStaff,
    refAvgTotal,
    monthRows,
    totalMonthsCount,
    totalMonthsWeight,
    actualMonthsCount,
    estimatedMonthsCount,
    cumulativePetty,
    cumulativeCar,
    cumulativeStaff,
    cumulativeGrandTotal,
    actualGrandTotal,
    estimatedGrandTotal,
    avgMonthlyPetty,
    avgMonthlyCar,
    avgMonthlyStaff,
    avgMonthlyGrandTotal,
    dailyAvgCost,
    pettyPct,
    carPct,
    staffPct,
    categoryBreakdown,
    hasAnyReferenceData,
  };
}
