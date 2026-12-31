import { CompanyAddresses } from './CompanyAddresses';
import React, { useState, useMemo } from 'react';
import {
  Printer,
  ArrowLeft,
  MapPin,
  Phone,
  Mail,
  User,
  Users,
  Receipt,
  ShoppingBag,
  CheckCircle2,
  Calendar,
  Clock,
  DollarSign,
  Briefcase,
  Download,
  Car,
  Fuel,
  Wrench,
  Truck,
} from 'lucide-react';
import {
  StockItem,
  Party,
  Staff,
  AttendanceRecord,
  Expense,
  Language,
  Invoice,
  StatementType,
  BranchConsignment,
  WorkerTaskRecord,
  CarExpense,
} from '../types';

export type { StatementType };
import {
  translations,
  formatCurrency,
  formatNumber,
  formatDate,
  formatSheetNumber,
  formatSheetDecimal,
} from '../lib/translations';
import { computeStaffPayroll } from '../lib/payrollCalc';
import {
  computeMonthlyAverageAnalysis,
  loadMonthlyAvgConfig,
  MonthlyAvgConfig,
  saveMonthlyAvgConfig,
} from '../lib/monthlyAverageCost';
import { storageService, cleanStockQty, cleanStockRate } from '../lib/storage';
import { isPaymentVoucher } from '../lib/invoiceUtils';
import { partiesWithBalance } from '../lib/partyPrint';
import { computePartyLedger, signedToNatural, partyNaturalOpening, balanceBefore } from '../lib/ledger';
import { executePrint, exportElementToPdf } from '../lib/printUtils';
import { CompanyLogo } from './CompanyLogo';
import { WhatsAppShareDropdown } from './WhatsAppShareDropdown';

export type PeriodFilterMode = 'month' | 'date' | 'range' | 'all';

export const sheetThemes: Record<StatementType, {
  headerBg: string;
  badgeBg: string;
  theadBg: string;
  tfootBg: string;
  borderColor: string;
  subBorderColor: string;
  accentText: string;
}> = {
  stock: {
    headerBg: 'bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 border-emerald-500/60',
    badgeBg: 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 text-white shadow-emerald-500/20',
    theadBg: 'bg-slate-100 text-slate-900 font-black border-slate-300',
    tfootBg: 'bg-slate-100 text-slate-950 border-slate-300',
    borderColor: 'border-emerald-300',
    subBorderColor: 'border-emerald-200/80',
    accentText: 'text-emerald-700',
  },
  party: {
    headerBg: 'bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 border-indigo-500/60',
    badgeBg: 'bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-500 text-white shadow-indigo-500/20',
    theadBg: 'bg-slate-100 text-slate-900 font-black border-slate-300',
    tfootBg: 'bg-slate-100 text-slate-950 border-slate-300',
    borderColor: 'border-indigo-300',
    subBorderColor: 'border-indigo-200/80',
    accentText: 'text-indigo-700',
  },
  payroll: {
    headerBg: 'bg-gradient-to-r from-purple-950 via-indigo-950 to-slate-900 border-purple-500/60',
    badgeBg: 'bg-gradient-to-r from-purple-600 via-fuchsia-600 to-indigo-600 text-white shadow-purple-500/20',
    theadBg: 'bg-slate-100 text-slate-900 font-black border-slate-300',
    tfootBg: 'bg-slate-100 text-slate-950 border-slate-300',
    borderColor: 'border-purple-300',
    subBorderColor: 'border-purple-200/80',
    accentText: 'text-purple-700',
  },
  expense: {
    headerBg: 'bg-gradient-to-r from-amber-950 via-orange-950 to-slate-900 border-amber-500/60',
    badgeBg: 'bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white shadow-amber-500/20',
    theadBg: 'bg-slate-100 text-slate-900 font-black border-slate-300',
    tfootBg: 'bg-slate-100 text-slate-950 border-slate-300',
    borderColor: 'border-amber-300',
    subBorderColor: 'border-amber-200/80',
    accentText: 'text-amber-700',
  },
  financial: {
    headerBg: 'bg-gradient-to-r from-teal-950 via-cyan-950 to-slate-900 border-teal-500/60',
    badgeBg: 'bg-gradient-to-r from-teal-600 via-cyan-600 to-emerald-600 text-white shadow-teal-500/20',
    theadBg: 'bg-slate-100 text-slate-900 font-black border-slate-300',
    tfootBg: 'bg-slate-100 text-slate-950 border-slate-300',
    borderColor: 'border-teal-300',
    subBorderColor: 'border-teal-200/80',
    accentText: 'text-teal-700',
  },
  worker_tracking: {
    headerBg: 'bg-gradient-to-r from-rose-950 via-pink-950 to-slate-900 border-rose-500/60',
    badgeBg: 'bg-gradient-to-r from-rose-600 via-pink-600 to-rose-700 text-white shadow-rose-500/20',
    theadBg: 'bg-slate-100 text-slate-900 font-black border-slate-300',
    tfootBg: 'bg-slate-100 text-slate-950 border-slate-300',
    borderColor: 'border-rose-300',
    subBorderColor: 'border-rose-200/80',
    accentText: 'text-rose-700',
  },
  car_expense: {
    headerBg: 'bg-gradient-to-r from-sky-950 via-blue-950 to-slate-900 border-sky-500/60',
    badgeBg: 'bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white shadow-sky-500/20',
    theadBg: 'bg-slate-100 text-slate-900 font-black border-slate-300',
    tfootBg: 'bg-slate-100 text-slate-950 border-slate-300',
    borderColor: 'border-sky-300',
    subBorderColor: 'border-sky-200/80',
    accentText: 'text-sky-700',
  },
  monthly_expense: {
    headerBg: 'bg-gradient-to-r from-purple-950 via-indigo-950 to-slate-900 border-purple-500/60',
    badgeBg: 'bg-gradient-to-r from-purple-600 via-fuchsia-600 to-indigo-600 text-white shadow-purple-500/20',
    theadBg: 'bg-slate-100 text-slate-900 font-black border-slate-300',
    tfootBg: 'bg-slate-100 text-slate-950 border-slate-300',
    borderColor: 'border-purple-300',
    subBorderColor: 'border-purple-200/80',
    accentText: 'text-purple-700',
  },
};

interface PrintStatementsProps {
  type: StatementType;
  lang: Language;
  stock: StockItem[];
  invoices?: Invoice[];
  parties: Party[];
  staff: Staff[];
  attendance?: AttendanceRecord[];
  expenses?: Expense[];
  carExpenses?: CarExpense[];
  branchConsignments?: BranchConsignment[];
  workerTasks?: WorkerTaskRecord[];
  onBack: () => void;
  initialStaffId?: string | null;
  initialPartyId?: string | null;
  initialMonth?: string | null;
  initialMonthlyView?: 'single' | 'average';
  filterMode?: PeriodFilterMode;
  selectedDate?: string;
  startDate?: string;
  endDate?: string;
  initialStockPanel?: string | null;
}

export const PrintStatements: React.FC<PrintStatementsProps> = ({
  type,
  lang,
  stock,
  invoices,
  parties,
  staff,
  attendance,
  expenses,
  carExpenses,
  branchConsignments,
  workerTasks,
  onBack,
  initialStaffId,
  initialPartyId,
  initialMonth,
  initialMonthlyView,
  filterMode: propFilterMode,
  selectedDate: propSelectedDate,
  startDate: propStartDate,
  endDate: propEndDate,
  initialStockPanel,
}) => {
  const t = translations[lang];
  const company = storageService.getCompanyInfo();
  const todayStr = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0];
  const currentMonthStr = todayStr.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(initialMonth || currentMonthStr);
  const [monthlyView, setMonthlyView] = useState<'single' | 'average'>(initialMonthlyView || 'single');
  const [avgConfig, setAvgConfig] = useState<Partial<MonthlyAvgConfig>>(() => loadMonthlyAvgConfig());
  const [selectedPartyId, setSelectedPartyId] = useState<string>(initialPartyId || 'all');
  const [filterMode, setFilterMode] = useState<PeriodFilterMode>(propFilterMode || 'month');
  const [selectedDate, setSelectedDate] = useState<string>(propSelectedDate || todayStr);
  const [startDate, setStartDate] = useState<string>(propStartDate || todayStr);
  const [endDate, setEndDate] = useState<string>(propEndDate || todayStr);
  const [stockPanel, setStockPanel] = useState<string>(initialStockPanel || 'all');
  React.useEffect(() => {
    if (initialStockPanel) setStockPanel(initialStockPanel);
  }, [initialStockPanel]);
  const stockPanelLabels: Record<string, string> = {
    all: lang === 'bn' ? 'সকল প্যানেল (মাস্টার রিপোর্ট)' : 'All Panels (Master Report)',
    code: t.codeItem,
    android: t.androidItem,
    kg: t.kgItem,
    pcs_blank: t.pcsBlankItem,
    computer: t.computerItem,
  };
  const stockView = stockPanel === 'all' ? stock : stock.filter((s) => s.category === stockPanel);

  const isKgItem = (it: { unit?: string; category?: string } | null | undefined): boolean => {
    const u = (it?.unit || '').trim().toLowerCase();
    if (u === 'kg') return true;
    if (u === 'pcs') return false;
    return (it?.category || '').trim().toLowerCase() === 'kg';
  };

  const stockViewPcs = useMemo(() => {
    return stockView
      .filter((it) => !isKgItem(it))
      .reduce((s, it) => s + cleanStockQty(it.quantity), 0);
  }, [stockView]);

  const stockViewKg = useMemo(() => {
    const sum = stockView
      .filter((it) => isKgItem(it))
      .reduce((s, it) => s + cleanStockQty(it.quantity), 0);
    return cleanStockQty(sum);
  }, [stockView]);

  const stockValuation = useMemo(() => {
    return stockView.reduce(
      (s, it) => s + it.quantity * cleanStockRate(it.purchaseAvgRate ?? it.purchaseRate ?? it.manualRate ?? 0),
      0
    );
  }, [stockView]);

  React.useEffect(() => {
    if (initialMonth) {
      setSelectedMonth(initialMonth);
    }
  }, [initialMonth]);

  React.useEffect(() => {
    if (initialMonthlyView) {
      setMonthlyView(initialMonthlyView);
    }
  }, [initialMonthlyView]);

  React.useEffect(() => {
    if (initialPartyId) {
      setSelectedPartyId(initialPartyId);
    }
  }, [initialPartyId]);

  React.useEffect(() => {
    if (propFilterMode) setFilterMode(propFilterMode);
    if (propSelectedDate) setSelectedDate(propSelectedDate);
    if (propStartDate) setStartDate(propStartDate);
    if (propEndDate) setEndDate(propEndDate);
  }, [propFilterMode, propSelectedDate, propStartDate, propEndDate]);

  const baseAttendanceForAvg = attendance !== undefined ? attendance : (storageService.getAttendance() || []);
  const monthlyAvgAnalysis = useMemo(
    () =>
      computeMonthlyAverageAnalysis({
        expenses: expenses !== undefined ? expenses : (storageService.getPettyCashExpenses() || []),
        carExpenses: carExpenses !== undefined ? carExpenses : (storageService.getCarExpenses() || []),
        staff: staff || [],
        attendance: baseAttendanceForAvg,
        todayStr,
        lang,
        configOverride: avgConfig,
      }),
    [expenses, carExpenses, staff, baseAttendanceForAvg, todayStr, lang, avgConfig]
  );

  const updateAvgConfig = (patch: Partial<MonthlyAvgConfig>) => {
    setAvgConfig((prev) => {
      const next: MonthlyAvgConfig = {
        ...monthlyAvgAnalysis.config,
        ...prev,
        ...patch,
      };
      saveMonthlyAvgConfig(next);
      return next;
    });
  };

  const isDateInPeriod = (dateStr?: string) => {
    if (!dateStr) return false;
    if (filterMode === 'all') return true;
    if (filterMode === 'date') return dateStr === selectedDate;
    if (filterMode === 'month') return dateStr.startsWith(selectedMonth);
    if (filterMode === 'range') return dateStr >= startDate && dateStr <= endDate;
    return true;
  };

  const getPeriodBounds = () => {
    if (filterMode === 'date') {
      return { start: selectedDate, end: selectedDate };
    }
    if (filterMode === 'month') {
      const [y, m] = selectedMonth.split('-').map(Number);
      const start = `${selectedMonth}-01`;
      const lastDay = new Date(y, m, 0).getDate();
      const end = `${selectedMonth}-${String(lastDay).padStart(2, '0')}`;
      return { start, end };
    }
    if (filterMode === 'range') {
      return { start: startDate, end: endDate };
    }
    return { start: '', end: '' };
  };

  const baseInvoices = invoices !== undefined ? invoices : (storageService.getInvoices() || []);
  const activeInvoices = baseInvoices.filter((inv) => isDateInPeriod(inv.date));

  const baseExpenses = expenses !== undefined ? expenses : (storageService.getExpenses() || []);
  const activeExpenses = baseExpenses.filter((e) => isDateInPeriod(e.date));

  const baseAttendance = attendance !== undefined ? attendance : (storageService.getAttendance() || []);
  const activeAttendance = baseAttendance.filter((a) => isDateInPeriod(a.date));

  const baseBranchConsignments = branchConsignments !== undefined ? branchConsignments : (storageService.getBranchConsignments() || []);
  const activeBranchConsignments = baseBranchConsignments.filter((c) => isDateInPeriod(c.date));

  const baseWorkerTasks = workerTasks !== undefined ? workerTasks : (storageService.getWorkerTasks() || []);
  const activeWorkerTasks = baseWorkerTasks.filter((t) => isDateInPeriod(t.date));

  const baseCarExpenses = carExpenses !== undefined ? carExpenses : (storageService.getCarExpenses() || []);
  const activeCarExpenses = baseCarExpenses.filter((c) => isDateInPeriod(c.date));

  const allInvoices = activeInvoices;

  const isFriday = (dateStr?: string) => {
    if (!dateStr) return false;
    const d = new Date(dateStr);
    return d.getDay() === 5;
  };

  const formatMonthDisplay = (monthStr: string) => {
    if (!monthStr) return '';
    const [y, m] = monthStr.split('-').map(Number);
    const date = new Date(y, m - 1, 1);
    if (isNaN(date.getTime())) return monthStr;

    if (lang === 'bn') {
      const bnMonths = [
        'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
        'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'
      ];
      return `${bnMonths[m - 1]} ${y}`;
    }
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };

  // Helper to dynamically calculate Today's Purchase (Stock In) and Today's Sale (Stock Out) per item
  const getTodayItemStats = (itemCode: string, itemNameBn: string, itemNameEn: string, itemUnit: 'pcs' | 'kg' = 'pcs') => {
    let todayIn = 0;
    let todayOut = 0;
    const norm = (v?: string) => (v || '').trim().toLowerCase();
    const c = norm(itemCode);
    const bn = norm(itemNameBn);
    const en = norm(itemNameEn);

    const todayInvoices = allInvoices.filter((inv) => !isPaymentVoucher(inv) && inv.date === todayStr);

    todayInvoices.forEach((inv) => {
      inv.items?.forEach((it) => {
        const ic = norm(it.code);
        const inm = norm(it.name);
        const matched = c && ic ? ic === c : !!inm && ((!!bn && inm === bn) || (!!en && inm === en));

        if (matched) {
          const rawQty = Number(it.quantity) || 0;
          const lineUnit = (it.unit || '').trim().toLowerCase();
          const qty = lineUnit === 'gm' && itemUnit === 'kg' ? cleanStockQty(rawQty / 1000) : cleanStockQty(rawQty);
          if (inv.mode === 'purchase') {
            todayIn = cleanStockQty(todayIn + qty);
          } else if (inv.mode === 'sales') {
            todayOut = cleanStockQty(todayOut + qty);
          }
        }
      });
    });

    return { todayIn, todayOut };
  };

  const { todayTotalIn, todayTotalOut } = useMemo(() => {
    let inSum = 0;
    let outSum = 0;
    const todayInvoices = allInvoices.filter((inv) => !isPaymentVoucher(inv) && inv.date === todayStr);
    todayInvoices.forEach((inv) => {
      inv.items?.forEach((it) => {
        const rawQty = Number(it.quantity) || 0;
        const lineUnit = (it.unit || '').trim().toLowerCase();
        const qty = lineUnit === 'gm' ? cleanStockQty(rawQty / 1000) : cleanStockQty(rawQty);
        if (inv.mode === 'purchase') inSum = cleanStockQty(inSum + qty);
        else if (inv.mode === 'sales') outSum = cleanStockQty(outSum + qty);
      });
    });
    return { todayTotalIn: inSum, todayTotalOut: outSum };
  }, [allInvoices, todayStr]);

  // Individual staff payroll selection state
  const [selectedStaffId, setSelectedStaffId] = useState<string>(initialStaffId || 'all');
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  const handlePrint = () => {
    setIsPrinting(true);
    executePrint('statement-print-area', `${company.name} - ${getTitle()}`);
    setTimeout(() => setIsPrinting(false), 800);
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    const pdfName = `statement-${type}-${type === 'stock' ? stockPanel + '-' : ''}${selectedStaffId !== 'all' ? selectedStaffId : 'all'}-${todayStr}.pdf`;
    await exportElementToPdf('statement-print-area', pdfName);
    setIsExportingPdf(false);
  };

  const selectedStaffMember = staff.find((s) => s.id === selectedStaffId);
  const selectedPartyMember = parties.find((p) => p.id === selectedPartyId);

  const getTitle = () => {
    switch (type) {
      case 'stock':
        return stockPanel === 'all' ? t.stockStatement1Page : `${t.stockStatement1Page} - ${stockPanelLabels[stockPanel] || stockPanel}`;
      case 'party':
        if (selectedPartyMember) {
          return lang === 'bn'
            ? `পার্টি লেজার ও চালান বিবরণী (${selectedPartyMember.name})`
            : `Party Ledger Statement (${selectedPartyMember.name})`;
        }
        return t.partyStatement1Page;
      case 'payroll':
        if (selectedStaffMember) {
          return lang === 'bn'
            ? `স্টাফ পে-স্লিপ ও বেতন বিবরণী (${selectedStaffMember.name})`
            : `Staff Payslip & Payroll (${selectedStaffMember.name})`;
        }
        return t.payrollStatement1Page;
      case 'expense':
        return t.expenseStatement1Page;
      case 'financial':
        return t.financialAnalyticsStatement1Page;
      case 'car_expense':
        return lang === 'bn' ? 'গাড়ি ও পরিবহন খরচ বিবরণী' : 'Vehicle & Transport Expense Statement';
      case 'worker_tracking':
        return lang === 'bn'
          ? 'প্রসেসিং কর্মীভিত্তিক ওয়ার্কার ট্র্যাকিং ও ড্যামেজ হিসাব বিবরণী'
          : 'Processing Worker Task & Damage Statement';
      case 'monthly_expense':
        if (monthlyView === 'average') {
          return lang === 'bn'
            ? `গড় মাসিক ও বাস্তব কোম্পানির খরচ বিবরণী (${formatDate(monthlyAvgAnalysis.startDate, lang)} ➔ ${formatMonthDisplay(monthlyAvgAnalysis.endMonth)})`
            : `Average Monthly Actual Expense Statement (${monthlyAvgAnalysis.startDate} to ${monthlyAvgAnalysis.endMonth})`;
        }
        return lang === 'bn'
          ? `মাসভিত্তিক সর্বমোট কোম্পানির খরচ বিবরণী (${formatMonthDisplay(selectedMonth)})`
          : `Monthly Consolidated Company Expense Statement (${formatMonthDisplay(selectedMonth)})`;
    }
  };

  const getWhatsAppSummaryText = () => {
    let summaryText = `*${company.name}*\n📄 *${getTitle()}* - ${todayStr}\n────────────────────────\n`;

    if (type === 'stock') {
      summaryText += `📦 মোট পণ্য: ${stockView.length} টি\n🔢 ${t.totalPcs}: ${formatSheetNumber(stockViewPcs, lang)} ${t.pcsUnit}\n⚖️ ${t.totalKg}: ${formatSheetDecimal(stockViewKg, lang)} ${t.kgUnit}\n💰 মোট মজুদ স্টক মূল্য: ৳${stockValuation.toLocaleString()}\n`;
    } else if (type === 'party') {
      if (selectedPartyMember) {
        const partyInvoices = allInvoices.filter(
          (inv) =>
            inv.partyName?.toLowerCase() === selectedPartyMember.name.toLowerCase() ||
            inv.partyId === selectedPartyMember.id
        );
        const partyOpening = partyNaturalOpening(selectedPartyMember);
        const { start: periodStart } = getPeriodBounds();
        const periodOpening = filterMode === 'all' || !periodStart
          ? partyOpening
          : signedToNatural(selectedPartyMember, balanceBefore(selectedPartyMember, baseInvoices, periodStart));

        const totalSales = partyInvoices
          .filter((inv) => inv.mode === 'sales')
          .reduce((sum, inv) => sum + (Number(inv.netInvoiceAmount) || Number(inv.subtotal) || 0), 0);
        const totalPurchases = partyInvoices
          .filter((inv) => inv.mode === 'purchase')
          .reduce((sum, inv) => sum + (Number(inv.netInvoiceAmount) || Number(inv.subtotal) || 0), 0);
        const totalPaid = partyInvoices.reduce((sum, inv) => sum + (Number(inv.paidAmount) || 0), 0);
        const totalDue = selectedPartyMember.currentDue;
        const totalAdv = selectedPartyMember.currentAdvance;

        summaryText += `👤 *পার্টি:* ${selectedPartyMember.name} (${selectedPartyMember.type})\n📞 *মোবাইল:* ${selectedPartyMember.phone || '-'}\n📍 *ঠিকানা:* ${selectedPartyMember.address || '-'}\n────────────────────────\n🏦 *প্রারম্ভিক জের (Opening B/L):* ৳${periodOpening.toLocaleString()}\n📝 মোট চালান: ${partyInvoices.length} টি\n🛒 ক্রয় (Purchases): ৳${totalPurchases.toLocaleString()}\n🛍️ বিক্রয় (Sales): ৳${totalSales.toLocaleString()}\n💵 মোট পরিশোধ: ৳${totalPaid.toLocaleString()}\n────────────────────────\n${totalDue > 0 ? `🔴 *বর্তমান পাওনা বাকি (Due):* ৳${totalDue.toLocaleString()}` : totalAdv > 0 ? `🟢 *বর্তমান অগ্রিম জমা (Advance):* ৳${totalAdv.toLocaleString()}` : `⚪ *হিসাব সম্পূর্ণ পরিশোধিত (Settled)*`}\n`;
      } else {
        const totalDue = parties.reduce((s, p) => s + p.currentDue, 0);
        const totalAdv = parties.reduce((s, p) => s + p.currentAdvance, 0);
        summaryText += `👥 মোট পার্টি: ${partiesWithBalance(parties).length} জন\n🔴 মোট পাওনা বকেয়া (Receivable Due): ৳${totalDue.toLocaleString()}\n🟢 মোট অগ্রিম জমা (Party Advance): ৳${totalAdv.toLocaleString()}\n`;
      }
    } else if (type === 'financial') {
      const monthLabel = formatMonthDisplay(selectedMonth);
      const periodInvoices = activeInvoices;
      const periodConsignments = activeBranchConsignments;
      const allChinaDirect = storageService.getChinaDirectPayments() || [];
      const periodChinaDirect = allChinaDirect.filter((p) => isDateInPeriod(p.date));
      const totalChinaDirect = periodChinaDirect.reduce((s, p) => s + (Number(p.amountBdt) || 0), 0);
      const totalChinaExport = periodConsignments.reduce((sum, c) => sum + (Number(c.totalBdtValue) || 0), 0);
      const domesticSales = periodInvoices.filter((inv) => inv.mode === 'sales' || !inv.mode).reduce((s, i) => s + (i.netInvoiceAmount || i.subtotal || 0), 0);
      const totalSales = domesticSales + totalChinaExport + totalChinaDirect;
      const totalPurchases = periodInvoices.filter((inv) => inv.mode === 'purchase').reduce((s, i) => s + (i.netInvoiceAmount || i.subtotal || 0), 0);
      const partyPaymentsPaid = periodInvoices.filter((inv) => inv.mode === 'purchase').reduce((s, i) => s + (Number(i.paidAmount) || 0), 0);
      const periodExpenses = activeExpenses.filter((e) => e.type !== 'in').reduce((s, e) => s + e.amount, 0);
      
      let totalPaidSal = 0;
      staff.forEach((stf) => {
        if (storageService.getStaffPaymentStatus(selectedMonth, stf.id) === 'Paid') {
          const pc = computeStaffPayroll(stf, baseAttendance, selectedMonth);
          totalPaidSal += (pc.earnedBase + pc.totalOtAmount);
        }
      });

      const totalCostBase = totalPurchases + periodExpenses + totalPaidSal;
      const netProf = totalSales - totalCostBase;
      const roiPct = totalCostBase > 0 ? (netProf / totalCostBase) * 100 : 0;

      summaryText += `📅 *বেতনের/হিসাবের মাস:* ${monthLabel}
📈 *মোট বিক্রয় ও রপ্তানি আয় (Turnover):* ৳${totalSales.toLocaleString()}
   • লোকাল বিক্রয়: ৳${domesticSales.toLocaleString()}
   • চীন শাখা রপ্তানি: ৳${totalChinaExport.toLocaleString()}
   • চীন সরাসরি BDT: ৳${totalChinaDirect.toLocaleString()}
📉 *মোট ক্রয় খরচ (Purchases):* ৳${totalPurchases.toLocaleString()} (পরিশোধ: ৳${partyPaymentsPaid.toLocaleString()})
💸 *অফিস ও পরিচালন খরচ:* ৳${periodExpenses.toLocaleString()}
👔 *পরিশোধিত স্টাফ বেতন:* ৳${totalPaidSal.toLocaleString()}
💸 *মোট সার্বিক বিনিয়োগ (Total Outflow):* ৳${totalCostBase.toLocaleString()}
────────────────────────
💰 *নিট লাভ / ক্ষতি (Net P&L):* ৳${netProf.toLocaleString()} [${netProf >= 0 ? '🟢 PROFIT' : '🔴 LOSS'}]
📊 *রিটার্ন অন ইনভেস্টমেন্ট (ROI):* ${roiPct.toFixed(1)}%
`;
    } else if (type === 'payroll') {
      const monthLabel = formatMonthDisplay(selectedMonth);
      summaryText += `📅 *বেতনের মাস:* ${monthLabel}\n`;

      if (selectedStaffMember) {
        const pc = computeStaffPayroll(selectedStaffMember, baseAttendance, selectedMonth);
        const { isOffice, totalOtHours: totalOt, totalOtAmount: otMoney, totalAdvance: totalAdv, totalLateMinutes, damageDeduction, presentDays, dailyRate, lateDeduction, earnedBase, netPayable: net, paymentStatus } = pc;
        const gross = earnedBase + otMoney;

        summaryText += `👤 স্টাফ: ${selectedStaffMember.name} (${selectedStaffMember.designation})\n📞 ফোন: ${selectedStaffMember.phone}\n📂 ক্যাটাগরি: ${isOffice ? 'Office (৩০ দিন বেসিস, নো ওটি/লেট)' : 'Processing (২৬ দিন বেসিস, শুক্রবার ওটি)'}\n💵 মূল বেতন: ৳${selectedStaffMember.baseSalary.toLocaleString()} (দৈনিক: ৳${dailyRate}/${isOffice ? '৩০' : '২৬'} দিন)\n📅 মোট উপস্থিত: ${presentDays} দিন\n⏱️ ওভারটাইম: ${isOffice ? 'প্রযোজ্য নয় (০)' : `${totalOt} ঘণ্টা (৳${otMoney.toLocaleString()})`}\n💼 মোট মাসিক মূল বেতন ও ওটি (Gross): ৳${gross.toLocaleString()}\n🔻 মোট অগ্রিম গ্রহণ (Advance): ৳${totalAdv.toLocaleString()}${lateDeduction > 0 ? `\n⚠️ লেট কর্তন: ৳${lateDeduction.toLocaleString()} (${totalLateMinutes} মিনিট)` : ''}${damageDeduction > 0 ? `\n⚠️ ড্যামেজ কর্তন: ৳${damageDeduction.toLocaleString()}` : ''}\n💰 প্রদেয় নেট বেতন (Net Payable): ৳${net.toLocaleString()}\n📌 পেমেন্ট স্ট্যাটাস: ${paymentStatus === 'Paid' ? '✅ পরিশোধিত (Paid)' : '⏳ বকেয়া (Unpaid)'}\n`;
      } else {
        const staffComputed = staff.map((st) => {
          const pc = computeStaffPayroll(st, baseAttendance, selectedMonth);
          return {
            ...st,
            gross: (Number(pc.earnedBase) || 0) + (Number(pc.totalOtAmount) || 0),
            adv: Number(pc.totalAdvance) || 0,
            otherDed: (Number(pc.lateDeduction) || 0) + (Number(pc.damageDeduction) || 0),
            net: pc.netPayable,
            paymentStatus: pc.paymentStatus,
          };
        });

        const totalGross = staffComputed.reduce((s, st) => s + st.gross, 0);
        const totalAdv = staffComputed.reduce((s, st) => s + st.adv, 0);
        const totalOtherDed = staffComputed.reduce((s, st) => s + st.otherDed, 0);
        const totalSalary = staffComputed.reduce((s, st) => s + st.net, 0);
        const totalPaid = staffComputed.filter((s) => s.paymentStatus === 'Paid').reduce((s, st) => s + st.net, 0);
        const totalUnpaid = staffComputed.filter((s) => s.paymentStatus === 'Unpaid').reduce((s, st) => s + st.net, 0);

        summaryText += `👔 মোট স্টাফ: ${staff.length} জন (অফিস: ৩০ দিন, প্রসেসিং: ২৬ দিন)\n💼 মোট মাসিক মূল বেতন ও ওটি (Gross): ৳${totalGross.toLocaleString()}\n🔻 মোট অগ্রিম গ্রহণ (Total Advance): ৳${totalAdv.toLocaleString()}${totalOtherDed > 0 ? `\n⚠️ লেট/ড্যামেজ কর্তন: ৳${totalOtherDed.toLocaleString()}` : ''}\n💵 নিট প্রদেয় বেতন (Net Payable): ৳${totalSalary.toLocaleString()}\n✅ মোট পরিশোধিত (Paid): ৳${totalPaid.toLocaleString()}\n⏳ মোট অপরিশোধিত (Unpaid): ৳${totalUnpaid.toLocaleString()}\n\n*স্টাফ তালিকা ও স্ট্যাটাস:*\n`;
        staffComputed.forEach((st, idx) => {
          summaryText += `${idx + 1}. ${st.name} (${st.designation}): ৳${st.net.toLocaleString()} [${st.paymentStatus === 'Paid' ? '✅ Paid' : '⏳ Unpaid'}]\n`;
        });
      }
    } else if (type === 'expense') {
      const totalExp = activeExpenses.reduce((s, e) => s + e.amount, 0);
      summaryText += `💸 মোট অফিস খরচ: ৳${totalExp.toLocaleString()}\n📝 মোট এন্ট্রি: ${activeExpenses.length} টি\n`;
    } else if (type === 'car_expense') {
      const totalExp = activeCarExpenses.reduce((s, e) => s + e.amount, 0);
      const totalFuel = activeCarExpenses.filter(e => e.category === 'fuel' || e.category === 'fuel_gas').reduce((s, e) => s + e.amount, 0);
      const totalLiters = activeCarExpenses.reduce((s, e) => s + (Number(e.liter) || 0), 0);
      summaryText += `🚗 মোট গাড়ি ও পরিবহন খরচ: ৳${totalExp.toLocaleString()}\n⛽ জ্বালানি: ৳${totalFuel.toLocaleString()} (${totalLiters} লিটার)\n📝 মোট এন্ট্রি: ${activeCarExpenses.length} টি\n`;
    } else if (type === 'worker_tracking') {
      const workerTasks = activeWorkerTasks;
      const totalGiven = workerTasks.reduce((s, t) => s + t.givenPcs, 0);
      const totalCompleted = workerTasks.reduce((s, t) => s + t.completedPcs, 0);
      const totalDamaged = workerTasks.reduce((s, t) => s + t.damagedPcs, 0);
      const totalRemaining = Math.max(0, totalGiven - totalCompleted - totalDamaged);
      const rate = totalGiven > 0 ? ((totalDamaged / totalGiven) * 100).toFixed(1) : '0';

      summaryText += `👷‍♂️ মোট প্রসেসিং কর্মী কাজ: ${workerTasks.length} টি\n📦 মোট প্রদত্ত মাল (Given): ${totalGiven.toLocaleString()} PCS\n✅ মোট সম্পন্ন কাজ (Delivered): ${totalCompleted.toLocaleString()} PCS\n⏳ মোট বকেয়া কাজ (Remaining): ${totalRemaining.toLocaleString()} PCS\n⚠️ মোট নষ্ট / ড্যামেজ: ${totalDamaged.toLocaleString()} PCS (${rate}%)\n`;
    } else if (type === 'monthly_expense') {
      if (monthlyView === 'average') {
        const a = monthlyAvgAnalysis;
        summaryText += `📅 *হিসাবকাল:* ${formatDate(a.startDate, lang)} ➔ ${formatMonthDisplay(a.endMonth)} (${a.totalMonthsCount} মাস)\n📌 *ভিত্তি মাস:* ${a.refMonths.join(', ')}\n📊 রেকর্ডভুক্ত (${a.actualMonthsCount} মাস): ৳${a.actualGrandTotal.toLocaleString()}\n📋 পূর্ববর্তী মাস (${a.estimatedMonthsCount} মাস): ৳${a.estimatedGrandTotal.toLocaleString()}\n💰 সর্বমোট খরচ: ৳${a.cumulativeGrandTotal.toLocaleString()}\n────────────────────────\n☕ গড় পেটি ক্যাশ: ৳${a.avgMonthlyPetty.toLocaleString()}/মাস\n🚗 গড় গাড়ি খরচ: ৳${a.avgMonthlyCar.toLocaleString()}/মাস\n👥 গড় স্টাফ বেতন: ৳${a.avgMonthlyStaff.toLocaleString()}/মাস\n🔴 *গড় মাসিক সর্বমোট খরচ:* ৳${a.avgMonthlyGrandTotal.toLocaleString()} / মাস\n`;
      } else {
        const monthLabel = formatMonthDisplay(selectedMonth);
        const selMonth = selectedMonth || currentMonthStr;
        const monthlyPettyCashOut = (expenses || []).filter((e) => (e.type === 'out' || !e.type) && e.date && e.date.startsWith(selMonth)).reduce((s, e) => s + Number(e.amount || 0), 0);
        const monthlyCarOut = (carExpenses || []).filter((c) => c.date && c.date.startsWith(selMonth)).reduce((s, c) => s + Number(c.amount || 0), 0);
        let monthlyStaffSalaryOut = 0;
        (staff || []).forEach((stf) => {
          const calc = computeStaffPayroll(stf, baseAttendance || [], selMonth);
          monthlyStaffSalaryOut += (Number(calc.earnedBase) || 0) + (Number(calc.totalOtAmount) || 0);
        });
        const grandTotalCost = monthlyPettyCashOut + monthlyCarOut + monthlyStaffSalaryOut;

        summaryText += `📅 *মাসের খরচ হিসাব:* ${monthLabel}\n☕ অফিস পেটি ক্যাশ: ৳${monthlyPettyCashOut.toLocaleString()}\n🚗 গাড়ি ও পরিবহন খরচ: ৳${monthlyCarOut.toLocaleString()}\n👥 স্টাফ মাসিক বেতন বিল (গ্রস): ৳${monthlyStaffSalaryOut.toLocaleString()}\n────────────────────────\n🔴 *সর্বমোট মাসভিত্তিক খরচ:* ৳${grandTotalCost.toLocaleString()}\n`;
      }
    }
    summaryText += `────────────────────────\n_আরএসআর ভাই ভাই এন্টারপ্রাইজ_`;
    return summaryText;
  };

  const displayedStaff = selectedStaffId === 'all'
    ? staff
    : staff.filter((s) => s.id === selectedStaffId);

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs no-print">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{lang === 'bn' ? 'ফিরে যান' : 'Back'}</span>
          </button>

          {/* Month & Staff Selectors for All Statements */}
          <div className="flex flex-wrap items-center gap-2">
            {!(type === 'monthly_expense' && monthlyView === 'average') && (
              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700">
                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  {lang === 'bn' ? 'হিসাবের মাস:' : 'Month:'}
                </span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    if (e.target.value) setSelectedMonth(e.target.value);
                  }}
                  className="bg-transparent text-xs font-bold font-mono text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
                />
              </div>
            )}

            {type === 'monthly_expense' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-xs">
                  <button
                    type="button"
                    onClick={() => setMonthlyView('single')}
                    className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                      monthlyView === 'single'
                        ? 'bg-purple-600 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'একক মাস' : 'Single Month'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAvgConfig(loadMonthlyAvgConfig());
                      setMonthlyView('average');
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                      monthlyView === 'average'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lang === 'bn' ? 'গড় মাসিক ও বাস্তব খরচ' : 'Avg Monthly Cost'}
                  </button>
                </div>

                {monthlyView === 'average' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span className="font-bold text-slate-500">{lang === 'bn' ? 'শুরু:' : 'From:'}</span>
                      <input
                        type="date"
                        value={monthlyAvgAnalysis.startDate}
                        onChange={(e) => e.target.value && updateAvgConfig({ companyStartDate: e.target.value })}
                        className="bg-transparent font-mono font-bold text-slate-800 dark:text-slate-200 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span className="font-bold text-slate-500">{lang === 'bn' ? 'শেষ:' : 'To:'}</span>
                      <input
                        type="month"
                        value={monthlyAvgAnalysis.endMonth}
                        onChange={(e) => e.target.value && updateAvgConfig({ endMonth: e.target.value })}
                        className="bg-transparent font-mono font-bold text-slate-800 dark:text-slate-200 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {type === 'payroll' && (
              <div className="flex items-center gap-1.5">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{lang === 'bn' ? 'স্টাফ:' : 'Staff:'}</span>
                </label>
                <select
                  value={selectedStaffId}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                  className="px-3 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-emerald-500 cursor-pointer"
                >
                  <option value="all">
                    {lang === 'bn' ? '📋 সকল স্টাফের তালিকা (একত্রে)' : '📋 All Staff Members (Global)'}
                  </option>
                  {staff.map((st) => (
                    <option key={st.id} value={st.id}>
                      👤 {st.name} - {st.designation} ({st.category === 'office' ? 'Office' : 'Processing'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {type === 'party' && (
              <div className="flex items-center gap-1.5">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{lang === 'bn' ? 'পার্টি নির্বাচন:' : 'Party:'}</span>
                </label>
                <select
                  value={selectedPartyId}
                  onChange={(e) => setSelectedPartyId(e.target.value)}
                  className="px-3 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-emerald-500 cursor-pointer"
                >
                  <option value="all">
                    {lang === 'bn' ? '👥 সকল পার্টির তালিকা (একত্রে)' : '👥 All Parties (Global)'}
                  </option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      👤 {p.name} ({p.type}) - বাকি: ৳{p.currentDue.toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {type === 'stock' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {lang === 'bn' ? 'আইটেম প্যানেল:' : 'Item Panel:'}
              </label>
              <select
                value={stockPanel}
                onChange={(e) => setStockPanel(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
              >
                {Object.entries(stockPanelLabels).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <button
                onClick={() => setStockPanel('all')}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${stockPanel === 'all' ? 'bg-amber-500 text-white border-amber-500' : 'border-slate-300 dark:border-slate-700'}`}
              >
                {lang === 'bn' ? 'সকল প্যানেল প্রিন্ট/শেয়ার' : 'Print/Share All Panels'}
              </button>
            </div>
          )}
          <WhatsAppShareDropdown
            getText={getWhatsAppSummaryText}
            lang={lang}
            targetElementId="statement-print-area"
            fileName={`statement-${type}-${type === 'stock' ? stockPanel : type === 'party' ? (selectedPartyId !== 'all' ? selectedPartyId : 'all') : (selectedStaffId !== 'all' ? selectedStaffId : 'all')}-${todayStr}.png`}
            buttonLabel={lang === 'bn' ? 'হোয়াটসঅ্যাপে পাঠান (ছবি/টেক্সট)' : 'Share on WhatsApp'}
          />

          <button
            onClick={handleDownloadPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            title={lang === 'bn' ? '১-পেজ A4 PDF ডাউনলোড করুন' : 'Download 1-Page A4 PDF'}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExportingPdf ? (lang === 'bn' ? 'পিডিএফ তৈরি...' : 'Exporting...') : (lang === 'bn' ? 'PDF ডাউনলোড' : 'Download PDF')}</span>
          </button>

          <button
            onClick={handlePrint}
            disabled={isPrinting}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold shadow-md cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            <span>
              {isPrinting
                ? (lang === 'bn' ? 'প্রিন্ট ডায়ালগ খুলছে...' : 'Opening Print...')
                : selectedPartyMember
                ? (lang === 'bn' ? 'পার্টি বিবরণী প্রিন্ট (1-Page A4)' : 'Print Party Ledger (1-Page A4)')
                : selectedStaffMember
                ? (lang === 'bn' ? 'পে-স্লিপ প্রিন্ট করুন (1-Page A4)' : 'Print Payslip (1-Page A4)')
                : `${t.printNow} (1-Page A4 Sheet)`}
            </span>
          </button>
        </div>
      </div>

      {/* 1-Page Printable Statement Container with Company Logo */}
      <div
        id="statement-print-area"
        className="one-page-sheet max-w-4xl mx-auto bg-white text-slate-900 p-5 sm:p-7 rounded-2xl border border-slate-300 shadow-xl print:border-none print:shadow-none print:p-0"
      >
        {/* Centralized Framed Company Header Box */}
        <div className="mb-4 p-4 sm:p-5 rounded-2xl border-2 border-slate-900 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-950 text-white shadow-xl flex flex-col items-center justify-center text-center relative overflow-hidden">
          {/* Top Decorative Golden Accent Bar */}
          <div className="w-full h-1 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 rounded-t-full mb-3" />

          {/* Centralized Logo & Company Name */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 z-10">
            <div className="p-1.5 bg-white rounded-2xl shadow-md border-2 border-amber-400 shrink-0">
              <CompanyLogo customLogoUrl={company.logoUrl} className="w-12 h-12 sm:w-14 sm:h-14" />
            </div>
            <div className="space-y-1 text-center sm:text-left">
              <h1 className="text-2xl sm:text-3xl font-black text-amber-300 bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 bg-clip-text text-transparent tracking-tight leading-tight uppercase font-sans drop-shadow-md">
                {company.name}
              </h1>
              <div className="inline-block px-3 py-0.5 rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 text-white text-[11px] font-extrabold tracking-wide uppercase shadow-xs">
                {lang === 'bn' ? company.businessTypeBn : company.businessTypeEn}
              </div>
            </div>
          </div>

          {/* Centralized Contact Details Ribbon */}
          <div className="text-[11px] text-slate-200 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 mt-3 pt-2.5 border-t border-slate-800/80 w-full font-medium z-10">
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span><CompanyAddresses info={company} /></span>
            </span>
            <span className="flex items-center gap-1 font-mono text-cyan-300 font-bold">
              <Phone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>{company.phones.join(', ')}</span>
            </span>
            {company.email && (
              <span className="flex items-center gap-1 font-mono text-pink-300 font-bold">
                <Mail className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                <span>{company.email}</span>
              </span>
            )}
          </div>

          {/* Statement Badge & Date Line */}
          <div className="mt-2.5 pt-2 w-full flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-slate-800 text-xs font-mono z-10">
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-300 font-semibold">{lang === 'bn' ? 'রিপোর্ট বিষয়:' : 'Statement:'}</span>
              <span className={`inline-block px-3 py-0.5 text-xs font-black rounded-lg uppercase tracking-wider shadow-md ${sheetThemes[type].badgeBg}`}>
                {getTitle()}
              </span>
            </div>
            <div className="text-[11px] text-slate-300">
              {lang === 'bn' ? 'তারিখ: ' : 'Date: '}
              <strong className="text-cyan-300 font-bold">{formatDate(todayStr, lang)}</strong>
            </div>
          </div>
        </div>

        {/* 1. STOCK STATEMENT SHEET */}
        {type === 'stock' && (
          <div className="mt-4 space-y-3">
            {/* Top Key Stock Totals */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="p-2.5 bg-indigo-50/90 rounded-xl border border-indigo-300 text-center shadow-2xs">
                <span className="block text-[11px] uppercase text-indigo-900 font-extrabold">{t.totalPcs}</span>
                <span className="font-mono text-base font-black text-indigo-950">
                  {formatSheetNumber(stockViewPcs, lang)} {t.pcsUnit}
                </span>
              </div>
              <div className="p-2.5 bg-amber-50/90 rounded-xl border border-amber-300 text-center shadow-2xs">
                <span className="block text-[11px] uppercase text-amber-900 font-extrabold">{t.totalKg}</span>
                <span className="font-mono text-base font-black text-amber-950">
                  {formatSheetDecimal(stockViewKg, lang)} {t.kgUnit}
                </span>
              </div>
              <div className="p-2.5 bg-emerald-50/90 rounded-xl border border-emerald-300 text-center shadow-2xs">
                <span className="block text-[11px] uppercase text-emerald-900 font-extrabold">{lang === 'bn' ? 'মোট মজুদ মূল্য' : 'Stock Valuation'}</span>
                <span className="font-mono text-base font-black text-emerald-950">
                  {formatCurrency(stockValuation, lang)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 text-center text-xs">
              <div className="p-2 bg-emerald-50/80 rounded-xl border border-emerald-300">
                <span className="block text-[10px] uppercase text-emerald-800 font-extrabold">{t.codeItem}</span>
                <span className="font-mono font-black text-emerald-950">
                  {formatNumber(stockView.filter((s) => s.category === 'code').length, lang)} {lang === 'bn' ? 'আইটেম' : 'Items'}
                </span>
              </div>
              <div className="p-2 bg-teal-50/80 rounded-xl border border-teal-300">
                <span className="block text-[10px] uppercase text-teal-800 font-extrabold">{t.androidItem}</span>
                <span className="font-mono font-black text-teal-950">
                  {formatNumber(stockView.filter((s) => s.category === 'android').length, lang)} {lang === 'bn' ? 'আইটেম' : 'Items'}
                </span>
              </div>
              <div className="p-2 bg-cyan-50/80 rounded-xl border border-cyan-300">
                <span className="block text-[10px] uppercase text-cyan-800 font-extrabold">{t.kgItem}</span>
                <span className="font-mono font-black text-cyan-950">
                  {formatNumber(stockView.filter((s) => s.category === 'kg').length, lang)} {lang === 'bn' ? 'আইটেম' : 'Items'}
                </span>
              </div>
              <div className="p-2 bg-indigo-50/80 rounded-xl border border-indigo-300">
                <span className="block text-[10px] uppercase text-indigo-800 font-extrabold">{t.pcsBlankItem}</span>
                <span className="font-mono font-black text-indigo-950">
                  {formatNumber(stockView.filter((s) => s.category === 'pcs_blank').length, lang)} {lang === 'bn' ? 'আইটেম' : 'Items'}
                </span>
              </div>
              <div className="p-2 bg-purple-50/80 rounded-xl border border-purple-300">
                <span className="block text-[10px] uppercase text-purple-800 font-extrabold">{t.computerItem}</span>
                <span className="font-mono font-black text-purple-950">
                  {formatNumber(stockView.filter((s) => s.category === 'computer').length, lang)} {lang === 'bn' ? 'আইটেম' : 'Items'}
                </span>
              </div>
              <div className="p-2 bg-emerald-100/90 border border-emerald-400 rounded-xl">
                <span className="block text-[10px] uppercase text-emerald-900 font-black">{t.todayStockInTotal}</span>
                <span className="font-mono font-black text-emerald-800">
                  +{formatNumber(todayTotalIn, lang)}
                </span>
              </div>
              <div className="p-2 bg-blue-100/90 border border-blue-400 rounded-xl">
                <span className="block text-[10px] uppercase text-blue-900 font-black">{t.todayStockOutTotal}</span>
                <span className="font-mono font-black text-blue-800">
                  -{formatNumber(todayTotalOut, lang)}
                </span>
              </div>
            </div>

            <div className="sheet-freeze-wrapper">
              <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                <thead>
                  <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs">
                    <th className="py-2 px-1.5 border-r border-slate-700 text-center w-8 text-white font-bold">{t.sl}</th>
                    <th className="py-2 px-1.5 border-r border-slate-700 w-22 text-white font-bold">{t.itemCode}</th>
                    <th className="py-2 px-1.5 border-r border-slate-700 text-white font-bold">{t.itemDescription}</th>
                    <th className="py-2 px-1.5 border-r border-slate-700 w-18 text-center text-white font-bold">{t.category}</th>
                    <th className="py-2 px-1.5 border-r border-slate-700 text-center w-22 text-white font-bold">
                      {t.todayPurchase}
                    </th>
                    <th className="py-2 px-1.5 border-r border-slate-700 text-center w-22 text-white font-bold">
                      {t.todaySale}
                    </th>
                    <th className="py-2 px-1.5 border-r border-slate-700 text-center w-22 text-white font-bold">{t.inStock}</th>
                    <th className="py-2 px-1.5 border-r border-slate-700 text-right w-22 text-white font-bold">{t.purchaseRate}</th>
                    <th className="py-2 px-1.5 text-right w-28 text-white font-bold">{lang === 'bn' ? 'মোট মজুদ মূল্য' : 'Total'}</th>
                  </tr>
                </thead>
                <tbody>
                  {stockView.map((it, idx) => {
                    const effectiveRate = cleanStockRate(it.purchaseAvgRate ?? it.purchaseRate ?? it.manualRate ?? 0);
                    const { todayIn, todayOut } = getTodayItemStats(it.code, it.nameBn, it.nameEn, it.unit);
                    return (
                      <tr key={it.id} className="border-b border-emerald-100 hover:bg-emerald-50/40">
                        <td className="py-1 px-1.5 border-r border-emerald-100 text-center font-mono text-[11px] text-slate-500">
                          {formatNumber(idx + 1, lang)}
                        </td>
                        <td className="py-1 px-1.5 border-r border-emerald-100 font-mono font-black text-[11px] text-emerald-950">
                          {it.code}
                        </td>
                        <td className="py-1 px-1.5 border-r border-emerald-100 font-bold text-slate-900">
                          {lang === 'bn' ? it.nameBn : it.nameEn}
                        </td>
                        <td className="py-1 px-1.5 border-r border-emerald-100 text-center capitalize text-[10px] font-semibold text-slate-700">
                          {it.category}
                        </td>
                        <td className="py-1 px-1.5 border-r border-emerald-100 text-center font-mono font-black text-emerald-800 bg-emerald-50/60">
                          {todayIn > 0 ? `+${formatSheetNumber(todayIn, lang)} ${it.unit}` : '-'}
                        </td>
                        <td className="py-1 px-1.5 border-r border-emerald-100 text-center font-mono font-black text-blue-800 bg-blue-50/60">
                          {todayOut > 0 ? `-${formatSheetNumber(todayOut, lang)} ${it.unit}` : '-'}
                        </td>
                        <td className="py-1 px-1.5 border-r border-emerald-100 text-center font-mono font-black text-slate-950">
                          {formatSheetNumber(it.quantity, lang)} {it.unit}
                        </td>
                        <td className="py-1 px-1.5 border-r border-emerald-100 text-right font-mono font-bold text-slate-700">
                          {effectiveRate > 0 ? formatCurrency(effectiveRate, lang) : ''}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono font-black text-emerald-900">
                          {formatCurrency(it.quantity * effectiveRate, lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-gradient-to-r from-emerald-100 via-teal-100 to-emerald-200 text-emerald-950 font-black text-xs border-t-2 border-emerald-500">
                    <td colSpan={4} className="py-1.5 px-2 text-right uppercase border-r border-emerald-300 font-extrabold">
                      {lang === 'bn' ? 'সর্বমোট স্টক ও ক্রয়-বিক্রয়:' : 'Total Stock & Today In/Out:'}
                    </td>
                    <td className="py-1.5 px-1.5 text-center font-mono text-emerald-900 border-r border-emerald-300 font-bold">
                      {todayTotalIn > 0 ? `+${formatSheetNumber(todayTotalIn, lang)}` : '-'}
                    </td>
                    <td className="py-1.5 px-1.5 text-center font-mono text-blue-900 border-r border-emerald-300 font-bold">
                      {todayTotalOut > 0 ? `-${formatSheetNumber(todayTotalOut, lang)}` : '-'}
                    </td>
                    <td className="py-1.5 px-1.5 text-center font-mono border-r border-emerald-300 text-emerald-950 font-black leading-tight">
                      {stockViewPcs > 0 && (
                        <div>
                          {formatSheetNumber(stockViewPcs, lang)} {t.pcsUnit}
                        </div>
                      )}
                      {stockViewKg > 0 && (
                        <div className="text-amber-900">
                          {formatSheetDecimal(stockViewKg, lang)} {t.kgUnit}
                        </div>
                      )}
                      {stockViewPcs === 0 && stockViewKg === 0 && (
                        <div>0</div>
                      )}
                    </td>
                    <td className="border-r border-emerald-300"></td>
                    <td className="py-1.5 px-1.5 text-right font-mono text-emerald-950 text-sm font-black">
                      {formatCurrency(stockValuation, lang)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* 2. PARTY STATEMENT SHEET / INDIVIDUAL PARTY LEDGER (User Requirement) */}
        {type === 'party' && (
          <div className="mt-4 space-y-4">
            {selectedPartyMember ? (
              (() => {
                const partyInvoices = allInvoices.filter(
                  (inv) =>
                    inv.partyName?.toLowerCase() === selectedPartyMember.name.toLowerCase() ||
                    inv.partyId === selectedPartyMember.id
                ).sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || '').localeCompare(b.createdAt || ''));

                const partyOpening = partyNaturalOpening(selectedPartyMember);
                const { start: periodStart } = getPeriodBounds();
                const periodOpening = filterMode === 'all' || !periodStart
                  ? partyOpening
                  : signedToNatural(selectedPartyMember, balanceBefore(selectedPartyMember, baseInvoices, periodStart));

                // Running balance from opening balance across the party's full history (chronological)
                const runningMap = new Map<string, number>();
                computePartyLedger(selectedPartyMember, baseInvoices).rows.forEach((r) =>
                  runningMap.set(r.invoice.id, signedToNatural(selectedPartyMember, r.balance))
                );
                const totalSales = partyInvoices
                  .filter((inv) => inv.mode === 'sales')
                  .reduce((sum, inv) => sum + (Number(inv.netInvoiceAmount) || Number(inv.subtotal) || 0), 0);
                const totalPurchases = partyInvoices
                  .filter((inv) => inv.mode === 'purchase')
                  .reduce((sum, inv) => sum + (Number(inv.netInvoiceAmount) || Number(inv.subtotal) || 0), 0);
                const totalInvoiced = partyInvoices.reduce(
                  (sum, inv) => sum + (Number(inv.netInvoiceAmount) || Number(inv.subtotal) || 0),
                  0
                );
                const totalPaid = partyInvoices.reduce((sum, inv) => sum + (Number(inv.paidAmount) || 0), 0);
                const currentDue = selectedPartyMember.currentDue;
                const currentAdvance = selectedPartyMember.currentAdvance;

                return (
                  <div className="space-y-4">
                    {/* Party Profile Header Centralized Bordered Card */}
                    <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs border-2 border-indigo-400 shadow-xl relative overflow-hidden">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-2xl bg-indigo-600 text-white border border-indigo-400/80 shadow-xs shrink-0">
                          <Users className="w-5 h-5 text-cyan-300" />
                        </div>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black uppercase tracking-tight text-amber-300 text-base sm:text-lg drop-shadow-xs">
                              {selectedPartyMember.name}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-gradient-to-r from-emerald-500 to-teal-500 text-white uppercase shadow-xs">
                              {selectedPartyMember.type === 'supplier'
                                ? 'সাপ্লায়ার (Supplier)'
                                : selectedPartyMember.type === 'buyer'
                                ? 'ক্রেতা (Buyer)'
                                : 'উভয় (Both)'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-200 font-bold text-xs pt-0.5">
                            <span className="flex items-center gap-1 font-mono font-black text-cyan-300">
                              <Phone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                              <span>{selectedPartyMember.phone || '-'}</span>
                            </span>
                            {selectedPartyMember.address && (
                              <span className="flex items-center gap-1 text-slate-200 font-bold">
                                <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                <span>{selectedPartyMember.address}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800">
                        <div className="text-right">
                          <span className="text-[10px] uppercase font-bold text-rose-300 block">বর্তমান পাওনা বাকি</span>
                          <span className="text-xl font-black font-mono text-rose-400 drop-shadow-xs">
                            {formatCurrency(currentDue, lang)}
                          </span>
                        </div>
                        {currentAdvance > 0 && (
                          <div className="text-right pl-3 border-l border-white/20">
                            <span className="text-[10px] uppercase font-bold text-cyan-300 block">অগ্রিম জমা</span>
                            <span className="text-xl font-black font-mono text-cyan-300 drop-shadow-xs">
                              {formatCurrency(currentAdvance, lang)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Summary Ribbon (5 Columns with Vibrant Borders & Colors) */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono">
                      <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50/90 text-amber-950 shadow-2xs">
                        <span className="text-[9px] uppercase font-extrabold text-amber-800 block font-sans">প্রারম্ভিক জের (Opening)</span>
                        <strong className="text-amber-900 font-black">{formatCurrency(periodOpening, lang)}</strong>
                      </div>
                      <div className="p-2.5 rounded-xl border border-emerald-300 bg-emerald-50/90 text-emerald-950 shadow-2xs">
                        <span className="text-[9px] uppercase font-extrabold text-emerald-800 block font-sans">মোট ক্রয় (Purchase)</span>
                        <strong className="text-emerald-900 font-black">{formatCurrency(totalPurchases, lang)}</strong>
                      </div>
                      <div className="p-2.5 rounded-xl border border-blue-300 bg-blue-50/90 text-blue-950 shadow-2xs">
                        <span className="text-[9px] uppercase font-extrabold text-blue-800 block font-sans">মোট বিক্রয় (Sales)</span>
                        <strong className="text-blue-900 font-black">{formatCurrency(totalSales, lang)}</strong>
                      </div>
                      <div className="p-2.5 rounded-xl border border-purple-300 bg-purple-50/90 text-purple-950 shadow-2xs">
                        <span className="text-[9px] uppercase font-extrabold text-purple-800 block font-sans">মোট পরিশোধিত (Paid)</span>
                        <strong className="text-purple-900 font-black">{formatCurrency(totalPaid, lang)}</strong>
                      </div>
                      <div className={`p-2.5 rounded-xl border shadow-2xs ${currentDue > 0 ? 'border-rose-400 bg-rose-50/90 text-rose-950 ring-1 ring-rose-300' : currentAdvance > 0 ? 'border-emerald-400 bg-emerald-50/90 text-emerald-950 ring-1 ring-emerald-300' : 'border-slate-300 bg-slate-50 text-slate-800'}`}>
                        <span className="text-[9px] uppercase font-extrabold block font-sans">
                          {currentDue > 0 ? 'বর্তমান নিট বাকি' : currentAdvance > 0 ? 'বর্তমান অগ্রিম জমা' : 'হিসাব স্ট্যাটাস'}
                        </span>
                        <strong className={currentDue > 0 ? 'text-rose-700 font-black' : currentAdvance > 0 ? 'text-emerald-700 font-black' : 'text-slate-800 font-black'}>
                          {currentDue > 0 ? formatCurrency(currentDue, lang) : currentAdvance > 0 ? `${formatCurrency(currentAdvance, lang)} (অগ্রিম)` : '০ (পরিশোধিত)'}
                        </strong>
                      </div>
                    </div>

                    {/* Itemized Invoices / Transaction Table */}
                    <div className="sheet-freeze-wrapper">
                      <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                        <thead>
                          <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs">
                            <th className="py-2 px-2 border-r border-slate-700 text-center w-8 text-white font-bold">#</th>
                            <th className="py-2 px-2 border-r border-slate-700 w-24 text-white font-bold">তারিখ</th>
                            <th className="py-2 px-2 border-r border-slate-700 w-28 text-white font-bold">চালান নং</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-center w-20 text-white font-bold">ধরন</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-white font-bold">মালের বিবরণ ও পরিমাণ</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-right w-24 text-white font-bold">মোট বিল (৳)</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-right w-24 text-white font-bold">পরিশোধ (৳)</th>
                            <th className="py-2 px-2 text-right w-28 text-white font-bold">অবশিষ্ট বাকি / ব্যালেন্স</th>
                          </tr>
                        </thead>
                        <tbody>
                          {/* 1. Prominent Opening Balance Row */}
                          <tr className="bg-amber-100/80 font-black border-b border-indigo-200 text-amber-950">
                            <td className="py-1.5 px-2 border-r border-indigo-200 text-center font-mono text-slate-500">—</td>
                            <td className="py-1.5 px-2 border-r border-indigo-200 font-mono text-[11px] font-bold text-amber-900">{periodStart || '—'}</td>
                            <td className="py-1.5 px-2 border-r border-indigo-200 font-mono font-black text-amber-900">OPENING</td>
                            <td className="py-1.5 px-2 border-r border-indigo-200 text-center text-[10px] font-black uppercase text-amber-900">
                              {lang === 'bn' ? 'প্রারম্ভিক' : 'Opening'}
                            </td>
                            <td className="py-1.5 px-2 border-r border-indigo-200 text-[11px] font-black text-amber-950 italic">
                              {lang === 'bn' ? 'পূর্বের প্রারম্ভিক ব্যালেন্স (Opening Balance B/F)' : 'Opening Balance (brought forward)'}
                            </td>
                            <td className="py-1.5 px-2 border-r border-indigo-200 text-right font-mono font-black text-amber-950">
                              {periodOpening > 0 ? formatCurrency(periodOpening, lang) : '—'}
                            </td>
                            <td className="py-1.5 px-2 border-r border-indigo-200 text-right font-mono font-black text-amber-950">
                              {periodOpening < 0 ? formatCurrency(Math.abs(periodOpening), lang) : '—'}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono font-black text-amber-950 text-[13px]">
                              {periodOpening > 0 ? formatCurrency(periodOpening, lang) : periodOpening < 0 ? `${formatCurrency(Math.abs(periodOpening), lang)} (অগ্রিম)` : '০'}
                            </td>
                          </tr>

                          {/* 2. Invoices & Payments */}
                          {partyInvoices.map((inv, idx) => {
                            const isPur = inv.mode === 'purchase';
                            const isPaymentOnly = (Number(inv.netInvoiceAmount) || Number(inv.subtotal) || 0) === 0 && (Number(inv.paidAmount) || 0) > 0;
                            const billAmt = Number(inv.netInvoiceAmount) || Number(inv.subtotal) || 0;
                            const paidAmt = Number(inv.paidAmount) || 0;
                            const dueAmt = runningMap.has(inv.id) ? runningMap.get(inv.id)! : (Number(inv.remainingDue) || 0);

                            return (
                              <tr key={inv.id || idx} className={`border-b border-indigo-100 hover:bg-indigo-50/40 ${isPaymentOnly ? 'bg-purple-50/60' : ''}`}>
                                <td className="py-1.5 px-2 border-r border-indigo-100 text-center font-mono text-slate-500">{idx + 1}</td>
                                <td className="py-1.5 px-2 border-r border-indigo-100 font-mono text-[11px] font-semibold text-slate-700">{inv.date}</td>
                                <td className="py-1.5 px-2 border-r border-indigo-100 font-mono font-black text-slate-900">{inv.invoiceNo}</td>
                                <td className="py-1.5 px-2 border-r border-indigo-100 text-center text-[10px] font-black uppercase">
                                  {isPaymentOnly ? (
                                    <span className="text-purple-700 bg-purple-100 px-1.5 py-0.5 rounded font-black">
                                      {inv.mode === 'sales' ? (lang === 'bn' ? 'টাকা গ্রহণ' : 'Received') : (lang === 'bn' ? 'টাকা পরিশোধ' : 'Payment')}
                                    </span>
                                  ) : (
                                    <span className={`px-1.5 py-0.5 rounded font-black ${isPur ? 'text-emerald-800 bg-emerald-100' : 'text-blue-800 bg-blue-100'}`}>
                                      {isPur ? (lang === 'bn' ? 'ক্রয়' : 'Pur') : (lang === 'bn' ? 'বিক্রয়' : 'Sale')}
                                    </span>
                                  )}
                                </td>
                                <td className="py-1.5 px-2 border-r border-indigo-100 text-[11px] font-medium text-slate-900">
                                  {isPaymentOnly
                                    ? (inv.notes || (inv.mode === 'sales' ? (lang === 'bn' ? 'নগদ/ব্যাংক টাকা গ্রহণ (পেমেন্ট)' : 'Payment Received') : (lang === 'bn' ? 'পার্টি বিল পরিশোধ (টাকা প্রদান)' : 'Payment Given')))
                                    : (inv.items?.map((it) => `${it.name} (${it.quantity}${it.unit || ''})`).join(', ') || '-')}
                                </td>
                                <td className="py-1.5 px-2 border-r border-indigo-100 text-right font-mono font-black text-slate-900">
                                  {isPaymentOnly ? '-' : formatCurrency(billAmt, lang)}
                                </td>
                                <td className="py-1.5 px-2 border-r border-indigo-100 text-right font-mono font-black text-emerald-800">
                                  {formatCurrency(paidAmt, lang)}
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono font-black text-rose-700 text-[12px]">
                                  {dueAmt > 0 ? formatCurrency(dueAmt, lang) : dueAmt < 0 ? `${formatCurrency(Math.abs(dueAmt), lang)} (অগ্রিম)` : (lang === 'bn' ? '০ (পরিশোধিত)' : '0')}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-gradient-to-r from-sky-100 via-indigo-100 to-sky-200 text-indigo-950 font-black text-xs border-t-2 border-indigo-400">
                            <td colSpan={5} className="py-1.5 px-2 text-right uppercase border-r border-indigo-300 font-extrabold">
                              {lang === 'bn' ? 'মোট চালান ও পরিশোধ যোগফল:' : 'Total Invoiced & Paid:'}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono border-r border-indigo-300 text-indigo-950 font-black">
                              {formatCurrency(totalInvoiced, lang)}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono text-emerald-950 border-r border-indigo-300 font-black">
                              {formatCurrency(totalPaid, lang)}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono text-rose-700 text-sm font-black">
                              {currentDue > 0 ? formatCurrency(currentDue, lang) : currentAdvance > 0 ? `${formatCurrency(currentAdvance, lang)} (অগ্রিম)` : '০'}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* Unique Dynamic Signatures Section */}
                    <div className="grid grid-cols-2 gap-6 pt-10 text-center text-xs">
                      <div className="p-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 flex flex-col justify-between h-20">
                        <div className="w-full border-b border-dashed border-slate-300 pb-3 text-transparent select-none">.</div>
                        <div className="font-black text-slate-800 text-[11px] flex items-center justify-center gap-1">
                          <span>✍️ গ্রাহক / পার্টির স্বাক্ষর</span>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 flex flex-col justify-between h-20">
                        <div className="w-full border-b border-dashed border-indigo-200 pb-3 text-transparent select-none">.</div>
                        <div className="font-black text-indigo-900 text-[11px] flex items-center justify-center gap-1">
                          <span>🏛️ কর্তৃপক্ষের স্বাক্ষর ও সিলমোহর</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              /* Global All Parties Summary Table */
              <div className="sheet-freeze-wrapper">
                <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                  <thead>
                    <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs">
                      <th className="py-2 px-2 border-r border-slate-700 text-center w-8 text-white font-bold">{t.sl}</th>
                      <th className="py-2 px-2 border-r border-slate-700 text-white font-bold">{t.partyName}</th>
                      <th className="py-2 px-2 border-r border-slate-700 w-28 text-white font-bold">{t.partyPhone}</th>
                      <th className="py-2 px-2 border-r border-slate-700 w-20 text-center text-white font-bold">{t.partyType}</th>
                      <th className="py-2 px-2 border-r border-slate-700 text-right w-28 text-white font-bold">{t.totalDueReceivable}</th>
                      <th className="py-2 px-2 border-r border-slate-700 text-right w-28 text-white font-bold">{t.totalAdvancePayable}</th>
                      <th className="py-2 px-2 text-center w-20 text-white font-bold">{lang === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {partiesWithBalance(parties).map((p, idx) => (
                      <tr key={p.id} className="border-b border-blue-100 hover:bg-blue-50/40">
                        <td className="py-1.5 px-2 border-r border-blue-100 text-center font-mono text-slate-500">
                          {formatNumber(idx + 1, lang)}
                        </td>
                        <td className="py-1.5 px-2 border-r border-blue-100 font-bold text-slate-900">
                          {p.name}
                          {p.address && <span className="block text-[10px] text-slate-500 font-normal">{p.address}</span>}
                        </td>
                        <td className="py-1.5 px-2 border-r border-blue-100 font-mono text-[11px] font-semibold text-slate-700">
                          {p.phone || '-'}
                        </td>
                        <td className="py-1.5 px-2 border-r border-blue-100 text-center uppercase text-[10px] font-bold text-slate-700">
                          {p.type}
                        </td>
                        <td className="py-1.5 px-2 border-r border-blue-100 text-right font-mono font-black text-rose-700">
                          {p.currentDue > 0 ? formatCurrency(p.currentDue, lang) : '-'}
                        </td>
                        <td className="py-1.5 px-2 border-r border-blue-100 text-right font-mono font-black text-blue-700">
                          {p.currentAdvance > 0 ? formatCurrency(p.currentAdvance, lang) : '-'}
                        </td>
                        <td className="py-1.5 px-2 text-center text-[10px]">
                          <span className={`inline-block px-2 py-0.5 rounded font-black ${
                            p.currentDue > 0 ? 'bg-rose-100 text-rose-800' : p.currentAdvance > 0 ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {p.currentDue > 0 ? 'বাকি' : p.currentAdvance > 0 ? 'জমা' : 'ক্লিয়ার'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-sky-200 text-slate-950 font-black text-xs border-t-2 border-blue-400">
                      <td colSpan={4} className="py-1.5 px-2 text-right uppercase border-r border-blue-300 font-extrabold">
                        {lang === 'bn' ? 'মোট হিসাব সমষ্টী:' : 'Total Summary:'}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-rose-700 border-r border-blue-300 text-sm font-black">
                        {formatCurrency(parties.reduce((s, p) => s + p.currentDue, 0), lang)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-blue-700 border-r border-blue-300 text-sm font-black">
                        {formatCurrency(parties.reduce((s, p) => s + p.currentAdvance, 0), lang)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 3. PAYROLL STATEMENT SHEET / INDIVIDUAL STAFF PAYSLIP */}
        {type === 'payroll' && (
          <div className="mt-4 space-y-4">
            {/* If Single Staff Selected: Dedicated Beautiful 1-Page Payslip */}
            {selectedStaffMember ? (
              (() => {
                const stf = selectedStaffMember;
                const pc = computeStaffPayroll(stf, baseAttendance, selectedMonth);
                const { isOffice, records, totalOtHours, totalOtAmount: totalOtMoney, totalAdvance: totalAdv, damageDeduction, presentDays, leaveDays, lateDays, totalLateMinutes, absentDays, daysBase, dailyRate, lateDeduction, absentDeduction, earnedBase, netPayable, paymentStatus } = pc;
                const grossSalary = earnedBase + totalOtMoney;
                const totalDeductions = totalAdv + lateDeduction + damageDeduction;

                return (
                  <div className="space-y-4">
                    {/* Header Banner */}
                    <div className="p-3.5 bg-gradient-to-r from-purple-950 via-indigo-950 to-slate-950 text-white rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs border border-purple-500/60 shadow-lg">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black uppercase tracking-wider text-pink-300 text-sm sm:text-base drop-shadow-xs">
                            {lang === 'bn' ? 'ব্যক্তিগত স্টাফ পে-স্লিপ ও বেতন রসিদ' : 'Individual Staff Payslip & Salary Voucher'}
                          </span>
                        </div>
                        <p className="text-[11px] text-purple-200 mt-1">
                          {lang === 'bn' ? `বেতনের মাস: ${formatMonthDisplay(selectedMonth)} (${isOffice ? '৩০ দিন বেসিস, নো ওটি/লেট' : '২৬ দিন বেসিস, শুক্রবার ওটি'})` : `Salary Period: ${formatMonthDisplay(selectedMonth)} (${isOffice ? '30-Day Basis' : '26-Day Basis'})`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-black text-xs px-3 py-1 rounded-xl border shadow-xs ${
                            paymentStatus === 'Paid'
                              ? 'bg-emerald-500/30 text-emerald-300 border-emerald-400'
                              : 'bg-amber-500/30 text-amber-300 border-amber-400'
                          }`}
                        >
                          {paymentStatus === 'Paid'
                            ? lang === 'bn' ? '✓ পরিশোধ সম্পন্ন (PAID)' : '✓ PAID'
                            : lang === 'bn' ? '⏳ বকেয়া বেতন (UNPAID)' : '⏳ UNPAID'}
                        </span>
                        <span className="font-mono text-xs font-bold bg-purple-700/80 text-white px-2.5 py-1 rounded-xl border border-purple-400 shadow-xs">
                          ID: {stf.loginCode || stf.id}
                        </span>
                      </div>
                    </div>

                    {/* Staff Profile Card */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-gradient-to-r from-purple-50 via-indigo-50 to-pink-50 border border-purple-200 rounded-2xl text-xs shadow-2xs">
                      <div>
                        <span className="text-[10px] text-purple-800 font-bold block">{lang === 'bn' ? 'স্টাফের নাম:' : 'Staff Name:'}</span>
                        <strong className="text-purple-950 text-sm font-black">{stf.name}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-purple-800 font-bold block">{lang === 'bn' ? 'পদবী ও শাখা:' : 'Designation & Dept:'}</span>
                        <strong className="text-purple-900 font-bold">{stf.designation} ({stf.category === 'office' ? 'Office' : 'Processing'})</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-purple-800 font-bold block">{lang === 'bn' ? 'মোবাইল নম্বর:' : 'Phone:'}</span>
                        <strong className="text-purple-900 font-mono font-bold">{stf.phone}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-purple-800 font-bold block">{lang === 'bn' ? `দৈনিক রেট (${isOffice ? '৩০ দিন' : '২৬ দিন'}):` : `Daily Rate (${isOffice ? '30d' : '26d'}):`}</span>
                        <strong className="text-purple-950 font-mono font-black">৳{dailyRate.toLocaleString()} / দিন</strong>
                      </div>
                    </div>

                    {/* Summary Metric Boxes */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <div className="p-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/80 shadow-2xs">
                        <span className="text-[10px] text-indigo-900 font-extrabold block">{t.baseSalary}</span>
                        <div className="text-sm sm:text-base font-black font-mono text-indigo-950 mt-0.5">
                          {formatCurrency(stf.baseSalary, lang)}
                        </div>
                        {absentDays > 0 ? (
                          <span className="text-[9px] text-rose-700 font-bold block mt-0.5">
                            {lang === 'bn' ? `অর্জিত: ৳${earnedBase.toLocaleString()} (-৳${absentDeduction.toLocaleString()})` : `Earned: ৳${earnedBase} (-৳${absentDeduction})`}
                          </span>
                        ) : (
                          <span className="text-[9px] text-emerald-700 font-bold block mt-0.5">
                            {lang === 'bn' ? `পূর্ণ বেতন (${isOffice ? '৩০ দিন' : '২৬ দিন'} বেসিস)` : `Full (${isOffice ? '30' : '26'} Days Basis)`}
                          </span>
                        )}
                      </div>

                      <div className="p-2.5 rounded-2xl border border-teal-200 bg-teal-50/80 shadow-2xs">
                        <span className="text-[10px] text-teal-900 font-extrabold block">
                          {lang === 'bn' ? (isOffice ? 'ওভারটাইম (প্রযোজ্য নয়)' : 'ওভারটাইম আয় (৬০৳/ঘণ্টা)') : (isOffice ? 'OT (N/A)' : 'OT Earnings (60৳/hr)')}
                        </span>
                        <div className="text-sm sm:text-base font-black font-mono text-teal-950 mt-0.5">
                          {isOffice ? '-' : totalOtMoney > 0 ? `+${formatCurrency(totalOtMoney, lang)}` : '-'}
                        </div>
                        <span className="text-[9px] text-teal-700 font-bold block mt-0.5">
                          {isOffice
                            ? (lang === 'bn' ? 'অফিস স্টাফে ওটি নেই' : 'No OT for office staff')
                            : totalOtHours > 0
                            ? `${formatNumber(totalOtHours, lang)} ${lang === 'bn' ? 'ঘণ্টা ওটি' : 'hrs total OT'}`
                            : (lang === 'bn' ? 'কোনো ওটি নেই' : 'No OT recorded')}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-2xl border border-purple-200 bg-purple-50/80 shadow-2xs">
                        <span className="text-[10px] text-purple-900 font-extrabold block">
                          {lang === 'bn' ? 'মোট মূল বেতন ও ওটি (Gross Salary)' : 'Gross Salary (Base + OT)'}
                        </span>
                        <div className="text-sm sm:text-base font-black font-mono text-purple-950 mt-0.5">
                          {formatCurrency(grossSalary, lang)}
                        </div>
                        <span className="text-[9px] text-purple-700 font-bold block mt-0.5">
                          {lang === 'bn' ? `মূল ৳${earnedBase.toLocaleString()} + ওটি ৳${totalOtMoney.toLocaleString()}` : `Earned ৳${earnedBase} + OT ৳${totalOtMoney}`}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-2xl border border-rose-200 bg-rose-50/80 shadow-2xs">
                        <span className="text-[10px] text-rose-900 font-extrabold block">
                          {lang === 'bn' ? 'মোট অগ্রিম ও কর্তন (Total Advance)' : 'Total Advance & Deductions'}
                        </span>
                        <div className="text-sm sm:text-base font-black font-mono text-rose-950 mt-0.5">
                          {totalDeductions > 0 ? `-${formatCurrency(totalDeductions, lang)}` : '-'}
                        </div>
                        <span className="text-[9px] text-rose-700 font-bold block mt-0.5">
                          {lang === 'bn'
                            ? `অগ্রিম: ৳${totalAdv.toLocaleString()}${lateDeduction > 0 ? ` | লেট: ৳${lateDeduction.toLocaleString()}` : ''}${damageDeduction > 0 ? ` | ড্যামেজ: ৳${damageDeduction.toLocaleString()}` : ''}`
                            : `Adv: ৳${totalAdv}${lateDeduction > 0 ? ` | Late: ৳${lateDeduction}` : ''}${damageDeduction > 0 ? ` | Dmg: ৳${damageDeduction}` : ''}`}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/90 shadow-2xs ring-1 ring-emerald-300">
                        <span className="text-[10px] text-emerald-950 font-black block">
                          {lang === 'bn' ? 'নিট প্রদেয় বেতন (Net Payable)' : 'Net Payable Salary'}
                        </span>
                        <div className={`text-sm sm:text-base font-black font-mono mt-0.5 ${netPayable < 0 ? 'text-rose-700' : 'text-emerald-950'}`}>
                          {netPayable < 0 ? `-${formatCurrency(Math.abs(netPayable), lang)}` : formatCurrency(netPayable, lang)}
                        </div>
                        <span className="text-[9px] text-emerald-800 font-extrabold block mt-0.5">
                          {paymentStatus === 'Paid'
                            ? lang === 'bn' ? '✅ পরিশোধ সম্পন্ন' : '✅ Paid in Full'
                            : lang === 'bn' ? '⏳ পরিশোধযোগ্য বকেয়া' : '⏳ Pending Payment'}
                        </span>
                      </div>
                    </div>

                    {/* Attendance Logs Table for this specific staff */}
                    <div className="space-y-1.5 pt-2">
                      <div className="flex items-center justify-between text-xs">
                        <strong className="text-purple-950 font-black">
                          {lang === 'bn' ? `${formatMonthDisplay(selectedMonth)} বিস্তারিত হাজিরার তালিকা:` : `${formatMonthDisplay(selectedMonth)} Detailed Attendance Log:`}
                        </strong>
                        <span className="text-[11px] text-purple-900 font-bold">
                          {lang === 'bn'
                            ? `উপস্থিত: ${presentDays} দিন | ছুটি (পেইড): ${leaveDays} দিন | অনুপস্থিত: ${absentDays} দিন`
                            : `Present: ${presentDays}d | Leave (Paid): ${leaveDays}d | Absent: ${absentDays}d`}
                        </span>
                      </div>

                      <div className="sheet-freeze-wrapper">
                        <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                          <thead className="sticky top-0 z-20">
                            <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs">
                              <th className="py-2 px-2 border-r border-slate-700 text-center w-8 sticky top-0 text-white font-bold">{t.sl}</th>
                              <th className="py-2 px-2 border-r border-slate-700 w-24 sticky top-0 text-white font-bold">{t.invoiceDate}</th>
                              <th className="py-2 px-2 border-r border-slate-700 text-center w-24 sticky top-0 text-white font-bold">{t.attendanceStatus}</th>
                              <th className="py-2 px-2 border-r border-slate-700 text-center w-16 sticky top-0 text-white font-bold">{t.inTime}</th>
                              <th className="py-2 px-2 border-r border-slate-700 text-center w-16 sticky top-0 text-white font-bold">{t.outTime}</th>
                              <th className="py-2 px-2 border-r border-slate-700 text-center w-16 sticky top-0 text-white font-bold">{t.lateMinutes}</th>
                              <th className="py-2 px-2 border-r border-slate-700 text-center w-14 sticky top-0 text-white font-bold">{t.otHours}</th>
                              <th className="py-2 px-2 border-r border-slate-700 text-right w-20 sticky top-0 text-white font-bold">{lang === 'bn' ? 'ওটি টাকা (৬০x)' : 'OT Amount'}</th>
                              <th className="py-2 px-2 border-r border-slate-700 text-right w-20 sticky top-0 text-white font-bold">{lang === 'bn' ? 'অগ্রিম' : 'Advance'}</th>
                              <th className="py-2 px-2 sticky top-0 text-white font-bold">{lang === 'bn' ? 'মন্তব্য' : 'Notes'}</th>
                            </tr>
                          </thead>
                        <tbody>
                          {records.length > 0 ? (
                            records.map((rec, rIdx) => {
                              const isLeave =
                                rec.status === 'full_day_leave' ||
                                rec.status === 'half_day_leave' ||
                                rec.status === 'leave' ||
                                rec.status === 'holiday';

                              return (
                                <tr key={rec.id} className="border-b border-slate-200">
                                  <td className="py-1 px-2 border-r border-slate-200 text-center font-mono">
                                    {formatNumber(rIdx + 1, lang)}
                                  </td>
                                  <td className="py-1 px-2 border-r border-slate-200 font-mono text-[11px]">
                                    {formatDate(rec.date, lang)}
                                  </td>
                                  <td className="py-1 px-2 border-r border-slate-200 text-center font-semibold text-[10px]">
                                    {rec.status === 'present'
                                      ? (lang === 'bn' ? 'উপস্থিত' : 'Present')
                                      : rec.status === 'full_day_leave'
                                      ? (lang === 'bn' ? 'ফুল ডে ছুটি (পেইড)' : 'Full Day Leave (Paid)')
                                      : rec.status === 'half_day_leave'
                                      ? (lang === 'bn' ? 'হাফ ডে ছুটি (পেইড)' : 'Half Day Leave (Paid)')
                                      : rec.status === 'leave'
                                      ? (lang === 'bn' ? 'ছুটি (পেইড)' : 'Leave (Paid)')
                                      : rec.status === 'holiday'
                                      ? (lang === 'bn' ? 'ছুটি (সাপ্তাহিক)' : 'Weekly Holiday')
                                      : rec.status === 'absent'
                                      ? (lang === 'bn' ? 'অনুপস্থিত' : 'Absent')
                                      : rec.status === 'late'
                                      ? (lang === 'bn' ? 'বিলম্ব (লেট)' : 'Late')
                                      : rec.status}
                                  </td>
                                  <td className="py-1 px-2 border-r border-slate-200 text-center font-mono">
                                    {isLeave || rec.status === 'absent' ? '-' : rec.inTime || '-'}
                                  </td>
                                  <td className="py-1 px-2 border-r border-slate-200 text-center font-mono">
                                    {isLeave || rec.status === 'absent' ? '-' : rec.outTime || '-'}
                                  </td>
                                  <td className="py-1 px-2 border-r border-slate-200 text-center font-mono text-[10px]">
                                    {isOffice ? '-' : rec.lateMinutes > 0 ? `${rec.lateMinutes}m` : '0'}
                                  </td>
                                   <td className="py-1 px-2 border-r border-slate-200 text-center font-mono font-bold text-teal-700">
                                    {rec.otHours > 0 ? `${rec.otHours}h` : '-'}
                                  </td>
                                  <td className="py-1 px-2 border-r border-slate-200 text-right font-mono font-bold text-emerald-800">
                                    {rec.otAmount > 0 ? formatCurrency(rec.otAmount, lang) : '-'}
                                  </td>
                                  <td className="py-1 px-2 border-r border-slate-200 text-right font-mono text-rose-700">
                                    {rec.advanceDeduction > 0 ? `-${formatCurrency(rec.advanceDeduction, lang)}` : '-'}
                                  </td>
                                  <td className="py-1 px-2 text-[10px] text-slate-500 truncate max-w-[120px]">
                                    {rec.notes || '-'}
                                  </td>
                                </tr>
                              );
                            })
                          ) : (
                            <tr>
                              <td colSpan={10} className="py-4 text-center text-slate-400 text-xs">
                                {lang === 'bn' ? `${formatMonthDisplay(selectedMonth)} এ কোনো হাজিরার রেকর্ড নেই` : 'No attendance logs recorded for this month'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-gradient-to-r from-purple-100 via-pink-100 to-indigo-100 text-purple-950 font-black text-xs border-t-2 border-purple-400">
                            <td colSpan={6} className="py-1.5 px-2 text-right uppercase border-r border-purple-300 font-extrabold">
                              {lang === 'bn' ? 'মোট উপার্জিত ও কর্তন:' : 'Total OT & Deductions:'}
                            </td>
                            <td className="py-1.5 px-2 text-center font-mono text-purple-900 border-r border-purple-300 font-bold">
                              {totalOtHours > 0 ? `${formatNumber(totalOtHours, lang)} hrs` : '-'}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono text-emerald-800 border-r border-purple-300 font-black">
                              {totalOtMoney > 0 ? formatCurrency(totalOtMoney, lang) : '-'}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono text-rose-700 border-r border-purple-300 font-black">
                              {totalAdv > 0 ? `-${formatCurrency(totalAdv, lang)}` : '-'}
                            </td>
                            <td className="py-1.5 px-2 text-purple-950 font-black font-mono text-sm">
                              = {formatCurrency(netPayable, lang)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                </div>
                );
              })()
            ) : (
              /* All Staff Members Table with Executive Summary */
              (() => {
                const staffComputedList = displayedStaff.map((stf) => {
                  const pc = computeStaffPayroll(stf, baseAttendance, selectedMonth);
                  const { totalOtHours: totalOt, totalOtAmount: otMoney, totalAdvance: totalAdv, lateDeduction, damageDeduction, absentDays, absentDeduction, earnedBase, dailyRate, netPayable: net, paymentStatus } = pc;

                  return {
                    ...stf,
                    dailyRate,
                    totalOt,
                    otMoney,
                    totalAdv,
                    lateDeduction,
                    damageDeduction,
                    absentDays,
                    absentDeduction,
                    earnedBase,
                    grossSalary: earnedBase + otMoney,
                    net,
                    paymentStatus,
                  };
                });

                const totalBaseSalary = staffComputedList.reduce((s, st) => s + (Number(st.baseSalary) || 0), 0);
                const totalEarnedBase = staffComputedList.reduce((s, st) => s + (Number(st.earnedBase) || 0), 0);
                const totalOtHours = staffComputedList.reduce((s, st) => s + (Number(st.totalOt) || 0), 0);
                const totalOtAmount = staffComputedList.reduce((s, st) => s + (Number(st.otMoney) || 0), 0);
                const totalGrossSalary = staffComputedList.reduce((s, st) => s + (Number(st.grossSalary) || 0), 0);
                const totalAdvance = staffComputedList.reduce((s, st) => s + (Number(st.totalAdv) || 0), 0);
                const totalLateDeduction = staffComputedList.reduce((s, st) => s + (Number(st.lateDeduction) || 0), 0);
                const totalDamageDeduction = staffComputedList.reduce((s, st) => s + (Number(st.damageDeduction) || 0), 0);
                const totalOtherDeductions = totalLateDeduction + totalDamageDeduction;
                const totalDeductions = totalAdvance + totalOtherDeductions;
                const totalPayroll = staffComputedList.reduce((s, st) => s + st.net, 0);
                const totalPaid = staffComputedList
                  .filter((st) => st.paymentStatus === 'Paid')
                  .reduce((s, st) => s + st.net, 0);
                const totalUnpaid = staffComputedList
                  .filter((st) => st.paymentStatus === 'Unpaid')
                  .reduce((s, st) => s + st.net, 0);
                const paidCount = staffComputedList.filter((st) => st.paymentStatus === 'Paid').length;
                const unpaidCount = staffComputedList.filter((st) => st.paymentStatus === 'Unpaid').length;

                return (
                  <>
                    {/* Header Banner with Month */}
                    <div className="p-3 bg-gradient-to-r from-purple-950 via-indigo-950 to-slate-950 text-white rounded-2xl text-xs flex flex-wrap justify-between items-center gap-2 border border-purple-500/60 shadow-lg">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-pink-300 font-mono text-sm drop-shadow-xs">
                          {lang === 'bn' ? `বেতনের মাস: ${formatMonthDisplay(selectedMonth)}` : `Salary Month: ${formatMonthDisplay(selectedMonth)}`}
                        </span>
                        <span className="text-[11px] text-purple-200 bg-white/10 px-2.5 py-0.5 rounded-lg border border-white/20">
                          ({staffComputedList.length} {lang === 'bn' ? 'জন স্টাফ' : 'staff'})
                        </span>
                      </div>
                      <span className="text-[11px] text-purple-200">
                        {t.otRateNotice} | অফিস: ১০AM-১০PM, প্রসেসিং: ৯AM-৭PM
                      </span>
                    </div>

                    {/* Executive Summary Cards on Print Sheet */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 print:grid-cols-5 gap-2">
                      <div className="p-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/80 shadow-2xs">
                        <span className="text-[10px] text-indigo-900 font-extrabold block leading-tight">
                          {lang === 'bn' ? 'মোট মাসিক মূল বেতন ও ওটি (Gross Salary)' : 'Total Gross Salary (Base + OT)'}
                        </span>
                        <strong className="text-sm sm:text-base font-black font-mono text-indigo-950 block mt-0.5">
                          {formatCurrency(totalGrossSalary, lang)}
                        </strong>
                        <span className="text-[9px] text-indigo-700 font-bold block mt-0.5">
                          {lang === 'bn'
                            ? `মূল ৳${totalEarnedBase.toLocaleString()} + ওটি ৳${totalOtAmount.toLocaleString()}`
                            : `Base ৳${totalEarnedBase.toLocaleString()} + OT ৳${totalOtAmount.toLocaleString()}`}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-2xl border border-rose-200 bg-rose-50/80 shadow-2xs">
                        <span className="text-[10px] text-rose-900 font-extrabold block leading-tight">
                          {lang === 'bn' ? 'মোট অগ্রিম গ্রহণ (Total Advance)' : 'Total Advance Taken'}
                        </span>
                        <strong className="text-sm sm:text-base font-black font-mono text-rose-950 block mt-0.5">
                          {formatCurrency(totalAdvance, lang)}
                        </strong>
                        <span className="text-[9px] text-rose-700 font-bold block mt-0.5">
                          {totalOtherDeductions > 0
                            ? (lang === 'bn' ? `লেট/ড্যামেজ: ৳${totalOtherDeductions.toLocaleString()}` : `Late/Dmg: ৳${totalOtherDeductions.toLocaleString()}`)
                            : (lang === 'bn' ? 'মাসিক সর্বমোট অগ্রিম' : 'Monthly Total Advance')}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-2xl border border-purple-300 bg-purple-50/80 shadow-2xs">
                        <span className="text-[10px] text-purple-900 font-extrabold block leading-tight">
                          {lang === 'bn' ? 'নিট প্রদেয় বেতন (Net Payable):' : 'Net Payable Salary:'}
                        </span>
                        <strong className={`text-sm sm:text-base font-black font-mono block mt-0.5 ${totalPayroll < 0 ? 'text-rose-700' : 'text-purple-950'}`}>
                          {totalPayroll < 0 ? `-${formatCurrency(Math.abs(totalPayroll), lang)}` : formatCurrency(totalPayroll, lang)}
                        </strong>
                        <span className="text-[9px] text-purple-700 font-bold block mt-0.5">
                          {staffComputedList.length} {lang === 'bn' ? 'জন স্টাফ' : 'staff'}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/80 shadow-2xs">
                        <span className="text-[10px] text-emerald-900 font-extrabold block leading-tight">
                          {lang === 'bn' ? `মোট পরিশোধিত (${paidCount} জন):` : `Total Paid (${paidCount} staff):`}
                        </span>
                        <strong className="text-sm sm:text-base font-black font-mono text-emerald-950 block mt-0.5">
                          {formatCurrency(totalPaid, lang)}
                        </strong>
                      </div>

                      <div className="p-2.5 rounded-2xl border border-amber-300 bg-amber-50/80 shadow-2xs">
                        <span className="text-[10px] text-amber-900 font-extrabold block leading-tight">
                          {lang === 'bn' ? `মোট বকেয়া (${unpaidCount} জন):` : `Total Unpaid (${unpaidCount} staff):`}
                        </span>
                        <strong className="text-sm sm:text-base font-black font-mono text-amber-950 block mt-0.5">
                          {formatCurrency(totalUnpaid, lang)}
                        </strong>
                      </div>
                    </div>

                    <div className="sheet-freeze-wrapper">
                      <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                        <thead className="sticky top-0 z-20">
                          <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs">
                            <th className="py-2 px-2 border-r border-slate-700 text-center w-8 sticky top-0 text-white font-bold">{t.sl}</th>
                            <th className="py-2 px-2 border-r border-slate-700 sticky top-0 text-white font-bold">{t.staffName}</th>
                            <th className="py-2 px-2 border-r border-slate-700 w-20 sticky top-0 text-center text-white font-bold">{t.category}</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-right w-24 sticky top-0 text-white font-bold">{t.baseSalary}</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-center w-14 sticky top-0 text-white font-bold">{t.otHours}</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-right w-20 sticky top-0 text-white font-bold">{lang === 'bn' ? 'ওটি টাকা' : 'OT (60x)'}</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-right w-24 sticky top-0 text-white font-bold">{lang === 'bn' ? 'অগ্রিম ও কর্তন' : 'Adv / Ded'}</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-right w-24 sticky top-0 text-white font-bold">{t.netSalary}</th>
                            <th className="py-2 px-2 border-r border-slate-700 text-center w-20 sticky top-0 text-white font-bold">{lang === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                            <th className="py-2 px-2 text-center w-28 sticky top-0 text-white font-bold">{lang === 'bn' ? 'স্বাক্ষর' : 'Signature'}</th>
                          </tr>
                        </thead>
                      <tbody>
                        {staffComputedList.map((stf, idx) => {
                          const rowDeduction = stf.totalAdv + stf.lateDeduction + stf.damageDeduction;

                          return (
                            <tr key={stf.id} className="border-b border-purple-100 hover:bg-purple-50/40">
                              <td className="py-1.5 px-2 border-r border-purple-100 text-center font-mono text-slate-500">
                                {formatNumber(idx + 1, lang)}
                              </td>
                              <td className="py-1.5 px-2 border-r border-purple-100 font-bold text-slate-900">
                                {stf.name}
                                <span className="block text-[10px] text-purple-700 font-normal">
                                  {stf.designation} ({stf.phone}) • ID: <strong className="text-purple-950">{stf.loginCode || stf.id}</strong>
                                </span>
                              </td>
                              <td className="py-1.5 px-2 border-r border-purple-100 capitalize text-[10px] text-center font-bold text-slate-700">
                                {stf.category}
                              </td>
                              <td className="py-1.5 px-2 border-r border-purple-100 text-right font-mono font-bold text-slate-900">
                                <div>{formatCurrency(stf.baseSalary, lang)}</div>
                                {stf.absentDays > 0 && (
                                  <span className="block text-[9px] text-indigo-700 font-semibold">
                                    {lang === 'bn' ? `অর্জিত: ${formatCurrency(stf.earnedBase, lang)}` : `Earned: ${formatCurrency(stf.earnedBase, lang)}`}
                                  </span>
                                )}
                              </td>
                              <td className="py-1.5 px-2 border-r border-purple-100 text-center font-mono font-bold text-teal-700">
                                {stf.totalOt > 0 ? `${formatNumber(stf.totalOt, lang)} hrs` : '-'}
                              </td>
                              <td className="py-1.5 px-2 border-r border-purple-100 text-right font-mono font-bold text-emerald-800">
                                {stf.otMoney > 0 ? formatCurrency(stf.otMoney, lang) : '-'}
                              </td>
                              <td className="py-1.5 px-2 border-r border-purple-100 text-right font-mono font-bold text-rose-700">
                                {rowDeduction > 0 ? (
                                  <>
                                    <div>-{formatCurrency(rowDeduction, lang)}</div>
                                    {(stf.lateDeduction > 0 || stf.damageDeduction > 0) && stf.totalAdv > 0 && (
                                      <span className="block text-[9px] text-rose-600 font-semibold">
                                        {lang === 'bn' ? `অগ্রিম: ৳${stf.totalAdv.toLocaleString()}` : `Adv: ৳${stf.totalAdv.toLocaleString()}`}
                                      </span>
                                    )}
                                  </>
                                ) : '-'}
                              </td>
                              <td className={`py-1.5 px-2 border-r border-purple-100 text-right font-mono font-black text-[13px] ${stf.net < 0 ? 'text-rose-700' : 'text-purple-950'}`}>
                                {stf.net < 0 ? `-${formatCurrency(Math.abs(stf.net), lang)}` : formatCurrency(stf.net, lang)}
                              </td>
                              <td className="py-1.5 px-2 border-r border-purple-100 text-center">
                                <span
                                  className={`inline-block px-2.5 py-0.5 rounded-lg text-[10px] font-black ${
                                    stf.paymentStatus === 'Paid'
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                      : 'bg-amber-100 text-amber-800 border border-amber-300'
                                  }`}
                                >
                                  {stf.paymentStatus === 'Paid'
                                    ? lang === 'bn' ? '✓ Paid' : '✓ Paid'
                                    : lang === 'bn' ? '⏳ Unpaid' : '⏳ Unpaid'}
                                </span>
                              </td>
                              <td className="py-1.5 px-2 h-10 align-bottom">
                                <div className="border-b border-dotted border-slate-400 w-full mb-1"></div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-gradient-to-r from-purple-100 via-pink-100 to-indigo-100 text-purple-950 font-black text-xs border-t-2 border-purple-400">
                          <td colSpan={3} className="py-1.5 px-2 text-right uppercase border-r border-purple-300 font-extrabold">
                            {lang === 'bn' ? 'মোট পে-রোল হিসাব:' : 'Total Payroll:'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono border-r border-purple-300 text-purple-950 font-bold">
                            <div>{formatCurrency(totalBaseSalary, lang)}</div>
                            {totalEarnedBase !== totalBaseSalary && (
                              <span className="block text-[9px] text-indigo-800 font-bold">
                                {lang === 'bn' ? `অর্জিত: ${formatCurrency(totalEarnedBase, lang)}` : `Earned: ${formatCurrency(totalEarnedBase, lang)}`}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 text-center font-mono border-r border-purple-300 text-teal-900 font-bold">
                            {totalOtHours > 0 ? `${formatNumber(totalOtHours, lang)} hrs` : '-'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono border-r border-purple-300 text-emerald-900 font-bold">
                            {totalOtAmount > 0 ? formatCurrency(totalOtAmount, lang) : '-'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono border-r border-purple-300 text-rose-800 font-bold">
                            <div>{totalDeductions > 0 ? `-${formatCurrency(totalDeductions, lang)}` : '-'}</div>
                            {totalAdvance > 0 && (
                              <span className="block text-[9px] text-rose-900 font-extrabold">
                                {lang === 'bn' ? `মোট অগ্রিম: ${formatCurrency(totalAdvance, lang)}` : `Advance: ${formatCurrency(totalAdvance, lang)}`}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-purple-950 font-black border-r border-purple-300 text-sm">
                            {totalPayroll < 0 ? `-${formatCurrency(Math.abs(totalPayroll), lang)}` : formatCurrency(totalPayroll, lang)}
                          </td>
                          <td className="py-1.5 px-2 border-r border-purple-300 text-center text-[10px] font-mono text-purple-900 font-bold">
                            {paidCount}P / {unpaidCount}U
                          </td>
                          <td className="py-1.5 px-2"></td>
                        </tr>
                        <tr className="bg-slate-900 text-white text-[11px] font-bold">
                          <td colSpan={10} className="py-2 px-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                              <span className="text-indigo-200">
                                {lang === 'bn' ? 'মোট মাসিক মূল বেতন ও ওটি (Gross Salary):' : 'Total Gross Salary (Base + OT):'}{' '}
                                <strong className="text-white">{formatCurrency(totalGrossSalary, lang)}</strong>
                              </span>
                              <span className="text-amber-300">
                                {lang === 'bn' ? 'মোট অগ্রিম গ্রহণ (Total Advance):' : 'Total Advance:'}{' '}
                                <strong className="text-amber-200">-{formatCurrency(totalAdvance, lang)}</strong>
                              </span>
                              {totalOtherDeductions > 0 && (
                                <span className="text-rose-300">
                                  {lang === 'bn' ? 'লেট/ড্যামেজ কর্তন:' : 'Late/Dmg:'}{' '}
                                  <strong>-{formatCurrency(totalOtherDeductions, lang)}</strong>
                                </span>
                              )}
                              <span className="text-emerald-300">
                                {lang === 'bn' ? 'নিট প্রদেয় বেতন (Net Payable):' : 'Net Payable:'}{' '}
                                <strong className="text-emerald-200 text-xs">
                                  {totalPayroll < 0 ? `-${formatCurrency(Math.abs(totalPayroll), lang)}` : formatCurrency(totalPayroll, lang)}
                                </strong>
                              </span>
                            </div>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  </>
                );
              })()
            )}
          </div>
        )}

        {/* 4. EXPENSE STATEMENT SHEET */}
        {type === 'expense' && (
          <div className="mt-4 space-y-4">
            {(() => {
              const monthExpenses = activeExpenses;
              const { start: periodStart } = getPeriodBounds();
              const openingBalance = periodStart
                ? (storageService.getPettyCashExpenses() || []).reduce((bal, e) => {
                    if (e.date && e.date < periodStart) {
                      return e.type === 'in' ? bal + e.amount : bal - e.amount;
                    }
                    return bal;
                  }, 0)
                : 0;

              const cashInList = monthExpenses.filter((e) => e.type === 'in');
              const cashOutList = monthExpenses.filter((e) => e.type !== 'in');
              const totalCashIn = cashInList.reduce((s, e) => s + e.amount, 0);
              const totalCashOut = cashOutList.reduce((s, e) => s + e.amount, 0);
              const closingBalance = openingBalance + totalCashIn - totalCashOut;

              return (
                <div className="space-y-4">
                  {/* Executive Header Banner */}
                  <div className="p-3.5 bg-gradient-to-r from-amber-950 via-orange-950 to-slate-950 text-white rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs border border-amber-500/60 shadow-lg">
                    <div>
                      <span className="font-black uppercase tracking-wider text-amber-300 text-sm sm:text-base block drop-shadow-xs">
                        {lang === 'bn' ? 'অফিস পেটি ক্যাশ ও পরিচালন খরচ বিবরণী' : 'Office Petty Cash & Expense Statement'}
                      </span>
                      <p className="text-[11px] text-amber-200 mt-0.5">
                        {lang === 'bn' ? `হিসাবের মাস/সময়কাল: ${formatMonthDisplay(selectedMonth)}` : `Statement Period: ${formatMonthDisplay(selectedMonth)}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-xs font-bold bg-amber-700/80 text-white px-3 py-1 rounded-xl border border-amber-400 shadow-xs">
                        {lang === 'bn' ? 'মোট এন্ট্রি:' : 'Total Entries:'} {monthExpenses.length}
                      </span>
                    </div>
                  </div>

                  {/* 4 Executive Summary KPI Cards (Opening, In, Out, Closing) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-2xl border border-amber-200 bg-amber-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-amber-900 font-extrabold block">
                        {lang === 'bn' ? 'প্রারম্ভিক ব্যালেন্স (Opening O/B)' : 'Opening Balance (O/B)'}
                      </span>
                      <div className="text-base font-black font-mono text-amber-950 mt-0.5">
                        {formatCurrency(openingBalance, lang)}
                      </div>
                      <span className="text-[9px] text-amber-700 font-bold">
                        {lang === 'bn' ? 'শুরুর স্থিতি' : 'Start of period'}
                      </span>
                    </div>

                    <div className="p-3 rounded-2xl border border-teal-200 bg-teal-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-teal-900 font-extrabold block">
                        {lang === 'bn' ? 'ফান্ড জমা (Cash In)' : 'Cash In (+)'}
                      </span>
                      <div className="text-base font-black font-mono text-teal-950 mt-0.5">
                        +{formatCurrency(totalCashIn, lang)}
                      </div>
                      <span className="text-[9px] text-teal-700 font-bold">
                        {lang === 'bn' ? 'মেয়াদকালীন জমা' : 'Period refill'}
                      </span>
                    </div>

                    <div className="p-3 rounded-2xl border border-rose-200 bg-rose-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-rose-900 font-extrabold block">
                        {lang === 'bn' ? 'অফিস খরচ (Cash Out)' : 'Cash Out (-)'}
                      </span>
                      <div className="text-base font-black font-mono text-rose-950 mt-0.5">
                        -{formatCurrency(totalCashOut, lang)}
                      </div>
                      <span className="text-[9px] text-rose-700 font-bold">
                        {lang === 'bn' ? 'মেয়াদকালীন খরচ' : 'Period expenses'}
                      </span>
                    </div>

                    <div className={`p-3 rounded-2xl border text-xs shadow-2xs ${closingBalance >= 0 ? 'border-emerald-300 bg-emerald-50/90 ring-1 ring-emerald-300' : 'border-rose-400 bg-rose-50/90 ring-1 ring-rose-300'}`}>
                      <span className="text-[10px] font-black block text-slate-800">
                        {lang === 'bn' ? 'সমাপনী ব্যালেন্স (Closing C/B)' : 'Closing Balance (C/B)'}
                      </span>
                      <div className={`text-base font-black font-mono mt-0.5 ${closingBalance >= 0 ? 'text-emerald-950' : 'text-rose-950'}`}>
                        {formatCurrency(closingBalance, lang)}
                      </div>
                      <span className={`text-[9px] font-bold ${closingBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {closingBalance >= 0 ? (lang === 'bn' ? 'উদ্বৃত্ত ক্যাশ' : 'Net balance') : (lang === 'bn' ? 'ঘাটতি' : 'Deficit')}
                      </span>
                    </div>
                  </div>

                  {/* Category-wise Expenditure Breakdown Table (খাত ভিত্তিক খরচের বিবরণী) */}
                  {(() => {
                    const categoryBreakdownMap: Record<string, { label: string; count: number; total: number }> = {};
                    cashOutList.forEach((e) => {
                      const catLabel =
                        e.category === 'tea_snacks' || e.category === 'food_tea' || e.category === 'tea_food'
                          ? (lang === 'bn' ? 'আপ্যায়ন, চা ও নাস্তা' : 'Tea & Snacks')
                          : e.category === 'courier_bill'
                          ? (lang === 'bn' ? 'কুরিয়ার বিল' : 'Courier Bill')
                          : e.category === 'transport_allowance' || e.category === 'transport'
                          ? (lang === 'bn' ? 'যাতায়াত ও লোকাল ভাড়া' : 'Transport Allowance')
                          : e.category === 'service_charge'
                          ? (lang === 'bn' ? 'সার্ভিস চার্জ ও ফি' : 'Service Charge')
                          : e.category === 'stationery'
                          ? (lang === 'bn' ? 'খাতা, কলম ও স্টেশনারি' : 'Stationery & Printing')
                          : e.category === 'utility' || e.category === 'utility_bills' || e.category === 'electricity'
                          ? (lang === 'bn' ? 'বিদ্যুৎ ও ইউটিলিটি বিল' : 'Electricity & Utility')
                          : e.category === 'maintenance' || e.category === 'repair' || e.category === 'cleaning_maint'
                          ? (lang === 'bn' ? 'অফিস পরিচ্ছন্নতা ও মেনটেনেন্স' : 'Office Maintenance')
                          : e.category === 'entertainment'
                          ? (lang === 'bn' ? 'আপ্যায়ন ও মেহমানদারি' : 'Entertainment')
                          : e.category === 'labor' || e.category === 'labour_coolie' || e.category === 'coolie_labor'
                          ? (lang === 'bn' ? 'কুলি ও লেবার মজুরি' : 'Coolie & Labor')
                          : e.category === 'rent' || e.category === 'godown_rent'
                          ? (lang === 'bn' ? 'বাড়ি / গোডাউন ভাড়া' : 'House / Godown Rent')
                          : (lang === 'bn' ? 'অন্যান্য পরিচালন ব্যয়' : 'Other Expenses');

                      if (!categoryBreakdownMap[catLabel]) {
                        categoryBreakdownMap[catLabel] = { label: catLabel, count: 0, total: 0 };
                      }
                      categoryBreakdownMap[catLabel].count += 1;
                      categoryBreakdownMap[catLabel].total += Number(e.amount) || 0;
                    });

                    const categoryBreakdownList = Object.values(categoryBreakdownMap).sort((a, b) => b.total - a.total);

                    return (
                      <div className="p-3.5 bg-amber-50/70 border border-amber-300 rounded-2xl space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-lg bg-amber-600 text-white font-black text-[11px]">
                              {lang === 'bn' ? 'খাত ভিত্তিক' : 'By Category'}
                            </span>
                            <h4 className="font-black text-amber-950 text-xs sm:text-sm">
                              {lang === 'bn' ? 'খাত-ভিত্তিক খরচের সংক্ষিপ্ত বিবরণী ও শতকরা অনুপাত' : 'Category-wise Expenditure Summary & % Share'}
                            </h4>
                          </div>
                          <span className="text-[11px] text-amber-900 font-mono font-bold">
                            {lang === 'bn' ? `মোট খাত: ${categoryBreakdownList.length} টি | মোট খরচ: ` : `Total Heads: ${categoryBreakdownList.length} | `}
                            <strong className="text-rose-700 font-black">{formatCurrency(totalCashOut, lang)}</strong>
                          </span>
                        </div>

                        <div className="overflow-x-auto border border-amber-200 rounded-xl bg-white shadow-2xs">
                          <table className="w-full text-left text-xs border-collapse print-compact">
                            <thead>
                              <tr className="bg-amber-100/90 text-amber-950 font-black text-[11px] border-b border-amber-300">
                                <th className="py-1.5 px-2.5 w-10 text-center border-r border-amber-200">#</th>
                                <th className="py-1.5 px-2.5 border-r border-amber-200">{lang === 'bn' ? 'খরচের খাত (Expense Head)' : 'Expense Head'}</th>
                                <th className="py-1.5 px-2.5 w-24 text-center border-r border-amber-200">{lang === 'bn' ? 'ভাউচার সংখ্যা' : 'Entries'}</th>
                                <th className="py-1.5 px-2.5 w-32 text-right border-r border-amber-200">{lang === 'bn' ? 'মোট ব্যয় (BDT)' : 'Total (BDT)'}</th>
                                <th className="py-1.5 px-2.5 w-36 text-center">{lang === 'bn' ? 'শতকরা অনুপাত (%)' : '% Share'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {categoryBreakdownList.length === 0 ? (
                                <tr>
                                  <td colSpan={5} className="py-3 text-center text-slate-400 text-xs">
                                    {lang === 'bn' ? 'কোনো খরচের এন্ট্রি নেই' : 'No expenses recorded in this period'}
                                  </td>
                                </tr>
                              ) : (
                                categoryBreakdownList.map((item, idx) => {
                                  const pct = totalCashOut > 0 ? ((item.total / totalCashOut) * 100).toFixed(1) : '0';
                                  return (
                                    <tr key={item.label} className="border-b border-amber-100 hover:bg-amber-50/50">
                                      <td className="py-1.5 px-2.5 text-center font-mono text-slate-500 border-r border-amber-100">{idx + 1}</td>
                                      <td className="py-1.5 px-2.5 font-bold text-slate-900 border-r border-amber-100">
                                        {item.label}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-center font-mono font-semibold text-slate-700 border-r border-amber-100">
                                        {formatNumber(item.count, lang)} {lang === 'bn' ? 'টি' : ''}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono font-black text-rose-700 border-r border-amber-100">
                                        {formatCurrency(item.total, lang)}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-center">
                                        <div className="flex items-center justify-center gap-2">
                                          <div className="w-16 bg-slate-200 rounded-full h-1.5 overflow-hidden hidden sm:block">
                                            <div
                                              className="bg-amber-600 h-1.5 rounded-full"
                                              style={{ width: `${Math.min(100, Number(pct))}%` }}
                                            />
                                          </div>
                                          <span className="font-mono text-[11px] font-bold text-amber-900">{pct}%</span>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                            <tfoot>
                              <tr className="bg-amber-100 text-amber-950 font-black text-xs border-t border-amber-300">
                                <td colSpan={2} className="py-1.5 px-2.5 text-right uppercase border-r border-amber-300 font-black">
                                  {lang === 'bn' ? 'সর্বমোট খাত খরচ:' : 'Total Category Outflow:'}
                                </td>
                                <td className="py-1.5 px-2.5 text-center font-mono border-r border-amber-300 font-bold">
                                  {formatNumber(cashOutList.length, lang)} {lang === 'bn' ? 'টি' : ''}
                                </td>
                                <td className="py-1.5 px-2.5 text-right font-mono text-rose-800 text-sm border-r border-amber-300 font-black">
                                  {formatCurrency(totalCashOut, lang)}
                                </td>
                                <td className="py-1.5 px-2.5 text-center font-mono font-black">
                                  100%
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Expense Ledger Table */}
                  <div className="sheet-freeze-wrapper">
                    <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                      <thead className="sticky top-0 z-20">
                        <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs">
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-8 sticky top-0 text-white font-bold">{t.sl}</th>
                          <th className="py-2 px-2 border-r border-slate-700 w-24 sticky top-0 text-white font-bold">{t.invoiceDate}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-20 sticky top-0 text-white font-bold">{lang === 'bn' ? 'ধরন' : 'Type'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 w-28 sticky top-0 text-white font-bold">{t.category}</th>
                          <th className="py-2 px-2 border-r border-slate-700 sticky top-0 text-white font-bold">{lang === 'bn' ? 'খরচ / জমার বিবরণ' : 'Description / Title'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 w-28 sticky top-0 text-white font-bold">{lang === 'bn' ? 'গ্রহীতা / পেয়ি' : 'Paid To'}</th>
                          <th className="py-2 px-2 text-right w-32 sticky top-0 text-white font-bold">{lang === 'bn' ? 'টাকার পরিমাণ' : 'Amount'}</th>
                        </tr>
                      </thead>
                    <tbody>
                      {monthExpenses.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400">
                            {lang === 'bn' ? 'এই মাসে কোনো খরচের রেকর্ড নেই' : 'No expense records found for this period'}
                          </td>
                        </tr>
                      ) : (
                        monthExpenses.map((e, idx) => {
                          const isCashIn = e.type === 'in';
                          return (
                            <tr key={e.id} className="border-b border-amber-100 hover:bg-amber-50/40">
                              <td className="py-1.5 px-2 border-r border-amber-100 text-center font-mono text-slate-500">
                                {formatNumber(idx + 1, lang)}
                              </td>
                              <td className="py-1.5 px-2 border-r border-amber-100 font-mono text-[11px] font-semibold text-slate-700">
                                {formatDate(e.date, lang)}
                              </td>
                              <td className="py-1.5 px-2 border-r border-amber-100 text-center">
                                <span className={`inline-block px-2.5 py-0.5 rounded-lg text-[10px] font-black ${
                                  isCashIn ? 'bg-teal-100 text-teal-800 border border-teal-300' : 'bg-rose-100 text-rose-800 border border-rose-300'
                                }`}>
                                  {isCashIn ? (lang === 'bn' ? 'জমা (+)' : 'IN (+)') : (lang === 'bn' ? 'খরচ (-)' : 'OUT (-)')}
                                </span>
                              </td>
                              <td className="py-1.5 px-2 border-r border-amber-100 capitalize text-[10px] font-bold text-slate-700">
                                {e.category === 'tea_snacks' || e.category === 'food_tea' || e.category === 'tea_food'
                                  ? (lang === 'bn' ? 'চা ও নাস্তা' : 'Tea & Snacks')
                                  : e.category === 'courier_bill'
                                  ? (lang === 'bn' ? 'কুরিয়ার বিল' : 'Courier Bill')
                                  : e.category === 'transport_allowance' || e.category === 'transport'
                                  ? (lang === 'bn' ? 'যাতায়াত ও ভাড়া' : 'Transport Allowance')
                                  : e.category === 'service_charge'
                                  ? (lang === 'bn' ? 'সার্ভিস চার্জ ও ফি' : 'Service Charge')
                                  : e.category === 'stationery'
                                  ? (lang === 'bn' ? 'স্টেশনারি' : 'Stationery')
                                  : e.category === 'utility' || e.category === 'utility_bills' || e.category === 'electricity'
                                  ? (lang === 'bn' ? 'বিদ্যুৎ/বিল' : 'Utility')
                                  : e.category === 'maintenance' || e.category === 'repair' || e.category === 'cleaning_maint'
                                  ? (lang === 'bn' ? 'মেরামত' : 'Maintenance')
                                  : e.category === 'entertainment'
                                  ? (lang === 'bn' ? 'আপ্যায়ন' : 'Entertainment')
                                  : e.category === 'labor' || e.category === 'labour_coolie' || e.category === 'coolie_labor'
                                  ? (lang === 'bn' ? 'কুলি ও লেবার' : 'Labor')
                                  : e.category === 'rent' || e.category === 'godown_rent'
                                  ? (lang === 'bn' ? 'বাড়ি / গোডাউন ভাড়া' : 'House / Godown Rent')
                                  : (lang === 'bn' ? 'অন্যান্য' : 'Other')}
                              </td>
                              <td className="py-1.5 px-2 border-r border-amber-100 font-medium text-slate-900">
                                <div className="font-bold">{e.title}</div>
                                {e.notes && <div className="text-[10px] text-slate-500 italic">{e.notes}</div>}
                              </td>
                              <td className="py-1.5 px-2 border-r border-amber-100 text-slate-700 font-medium">
                                {e.paidTo || '-'}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono font-black text-[12px]">
                                <span className={isCashIn ? 'text-teal-700' : 'text-rose-700'}>
                                  {isCashIn ? '+' : '-'}{formatCurrency(e.amount, lang)}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gradient-to-r from-amber-100 via-yellow-100 to-amber-200 text-amber-950 font-black text-xs border-t-2 border-amber-400">
                        <td colSpan={4} className="py-1.5 px-2 text-right uppercase border-r border-amber-300 font-extrabold">
                          {lang === 'bn' ? 'মোট হিসাব বিবরণী:' : 'Total Statement Summary:'}
                        </td>
                        <td colSpan={2} className="py-1.5 px-2 border-r border-amber-300 text-amber-950 text-[11px] font-bold">
                          <span>{lang === 'bn' ? 'ফান্ড জমা:' : 'Cash In:'} <strong className="text-teal-800 font-mono">+{formatCurrency(totalCashIn, lang)}</strong></span>
                          {' | '}
                          <span>{lang === 'bn' ? 'প্রকৃত মোট খরচ:' : 'Total Expense:'} <strong className="text-rose-800 font-mono">-{formatCurrency(totalCashOut, lang)}</strong></span>
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-sm font-black">
                          <span className={closingBalance >= 0 ? 'text-emerald-950' : 'text-rose-950'}>
                            = {formatCurrency(closingBalance, lang)}
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* 4.5. CAR / VEHICLE EXPENSE STATEMENT SHEET */}
        {type === 'car_expense' && (
          <div className="mt-4 space-y-4">
            {(() => {
              const carRecords = activeCarExpenses;
              const totalCarAmount = carRecords.reduce((s, e) => s + (Number(e.amount) || 0), 0);
              const totalFuelLiters = carRecords.reduce((s, e) => s + (Number(e.liter) || 0), 0);
              const totalKilometers = carRecords.reduce((s, e) => s + (Number(e.kilometers) || 0), 0);

              const fuelExpenses = carRecords.filter((e) => e.category === 'fuel' || e.category === 'fuel_gas');
              const repairExpenses = carRecords.filter((e) => e.category === 'maintenance' || e.category === 'repair_servicing');
              const driverExpenses = carRecords.filter((e) => e.category === 'driver_salary' || e.category === 'driver_salary_food');
              const tollExpenses = carRecords.filter((e) => e.category === 'toll' || e.category === 'toll_parking');

              const totalFuelAmount = fuelExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
              const totalRepairAmount = repairExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
              const totalDriverAmount = driverExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
              const totalTollAmount = tollExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

              // Vehicle Category Breakdown
              const carCategoryBreakdownMap: Record<string, { label: string; count: number; total: number; liters: number }> = {};
              carRecords.forEach((e) => {
                const catLabel =
                  e.category === 'fuel' || e.category === 'fuel_gas'
                    ? (lang === 'bn' ? 'জ্বালানি (তেল/গ্যাস/ডিজেল)' : 'Fuel & Gas')
                    : e.category === 'maintenance' || e.category === 'repair_servicing'
                    ? (lang === 'bn' ? 'গাড়ি মেরামত ও পার্টস সার্ভিসিং' : 'Repairs & Servicing')
                    : e.category === 'driver_salary' || e.category === 'driver_salary_food'
                    ? (lang === 'bn' ? 'ড্রাইভারের বেতন ও খোরাকি' : 'Driver Salary & Food')
                    : e.category === 'toll' || e.category === 'toll_parking'
                    ? (lang === 'bn' ? 'টোল ও পার্কিং' : 'Toll & Parking')
                    : e.category === 'papers' || e.category === 'papers_tax'
                    ? (lang === 'bn' ? 'গাড়ির ট্যাক্স ও কাগজপত্র' : 'Taxes & Documentation')
                    : e.category === 'truck_rent'
                    ? (lang === 'bn' ? 'পণ্য পরিবহন / ট্রাক-পিকআপ ভাড়া' : 'Truck/Pickup Rent')
                    : (lang === 'bn' ? 'অন্যান্য পরিবহন ব্যয়' : 'Other Transport');

                if (!carCategoryBreakdownMap[catLabel]) {
                  carCategoryBreakdownMap[catLabel] = { label: catLabel, count: 0, total: 0, liters: 0 };
                }
                carCategoryBreakdownMap[catLabel].count += 1;
                carCategoryBreakdownMap[catLabel].total += Number(e.amount) || 0;
                carCategoryBreakdownMap[catLabel].liters += Number(e.liter) || 0;
              });

              const carCategoryBreakdownList = Object.values(carCategoryBreakdownMap).sort((a, b) => b.total - a.total);

              return (
                <div className="space-y-4">
                  {/* Executive Header Banner */}
                  <div className="p-3.5 bg-gradient-to-r from-sky-950 via-blue-950 to-slate-950 text-white rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs border border-sky-500/60 shadow-lg">
                    <div>
                      <span className="font-black uppercase tracking-wider text-cyan-300 text-sm sm:text-base block drop-shadow-xs">
                        {lang === 'bn' ? 'গাড়ি ও পণ্য পরিবহন খরচ বিবরণী' : 'Vehicle & Goods Transport Expense Statement'}
                      </span>
                      <p className="text-[11px] text-sky-200 mt-0.5">
                        {lang === 'bn' ? `হিসাবের মাস/সময়কাল: ${formatMonthDisplay(selectedMonth)}` : `Statement Period: ${formatMonthDisplay(selectedMonth)}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-xs font-bold bg-sky-700/80 text-white px-3 py-1 rounded-xl border border-sky-400 shadow-xs">
                        {lang === 'bn' ? 'মোট এন্ট্রি:' : 'Total Entries:'} {carRecords.length}
                      </span>
                    </div>
                  </div>

                  {/* 4 Executive Summary KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-2xl border border-sky-200 bg-sky-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-sky-900 font-extrabold block">
                        {lang === 'bn' ? 'সর্বমোট গাড়ি খরচ' : 'Total Vehicle Expense'}
                      </span>
                      <div className="text-base font-black font-mono text-sky-950 mt-0.5">
                        {formatCurrency(totalCarAmount, lang)}
                      </div>
                      <span className="text-[9px] text-sky-700 font-bold">
                        {formatNumber(carRecords.length, lang)} {lang === 'bn' ? 'টি এন্ট্রি' : 'records'}
                      </span>
                    </div>

                    <div className="p-3 rounded-2xl border border-amber-200 bg-amber-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-amber-900 font-extrabold block">
                        {lang === 'bn' ? 'জ্বালানি (তেল ও গ্যাস)' : 'Fuel & Gas Outflow'}
                      </span>
                      <div className="text-base font-black font-mono text-amber-950 mt-0.5">
                        {formatCurrency(totalFuelAmount, lang)}
                      </div>
                      <span className="text-[9px] text-amber-700 font-bold">
                        {totalFuelLiters > 0 ? `${formatNumber(totalFuelLiters, lang)} ${lang === 'bn' ? 'লিটার' : 'Ltrs'}` : (lang === 'bn' ? 'জ্বালানি খরচ' : 'Fuel cost')}
                      </span>
                    </div>

                    <div className="p-3 rounded-2xl border border-rose-200 bg-rose-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-rose-900 font-extrabold block">
                        {lang === 'bn' ? 'মেরামত ও পার্টস সার্ভিসিং' : 'Repairs & Servicing'}
                      </span>
                      <div className="text-base font-black font-mono text-rose-950 mt-0.5">
                        {formatCurrency(totalRepairAmount, lang)}
                      </div>
                      <span className="text-[9px] text-rose-700 font-bold">
                        {lang === 'bn' ? 'গ্যারেজ ও মবিল' : 'Garage maintenance'}
                      </span>
                    </div>

                    <div className="p-3 rounded-2xl border border-indigo-200 bg-indigo-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-indigo-900 font-extrabold block">
                        {lang === 'bn' ? 'ড্রাইভার ও টোল খরচ' : 'Driver & Toll Outflow'}
                      </span>
                      <div className="text-base font-black font-mono text-indigo-950 mt-0.5">
                        {formatCurrency(totalDriverAmount + totalTollAmount, lang)}
                      </div>
                      <span className="text-[9px] text-indigo-700 font-bold">
                        {lang === 'bn' ? 'বেতন ও রোড টোল' : 'Salary & Road Toll'}
                      </span>
                    </div>
                  </div>

                  {/* Vehicle Category Breakdown Table */}
                  <div className="p-3.5 bg-sky-50/70 border border-sky-300 rounded-2xl space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-sky-600 text-white font-black text-[11px]">
                          {lang === 'bn' ? 'খাত ভিত্তিক' : 'By Category'}
                        </span>
                        <h4 className="font-black text-sky-950 text-xs sm:text-sm">
                          {lang === 'bn' ? 'গাড়ির খাত-ভিত্তিক খরচের সংক্ষিপ্ত বিবরণী ও শতকরা অনুপাত' : 'Vehicle Category-wise Cost Summary & % Share'}
                        </h4>
                      </div>
                      <span className="text-[11px] text-sky-900 font-mono font-bold">
                        {lang === 'bn' ? `মোট খাত: ${carCategoryBreakdownList.length} টি | মোট খরচ: ` : `Total Heads: ${carCategoryBreakdownList.length} | `}
                        <strong className="text-sky-800 font-black">{formatCurrency(totalCarAmount, lang)}</strong>
                      </span>
                    </div>

                    <div className="overflow-x-auto border border-sky-200 rounded-xl bg-white shadow-2xs">
                      <table className="w-full text-left text-xs border-collapse print-compact">
                        <thead>
                          <tr className="bg-sky-100/90 text-sky-950 font-black text-[11px] border-b border-sky-300">
                            <th className="py-1.5 px-2.5 w-10 text-center border-r border-sky-200">#</th>
                            <th className="py-1.5 px-2.5 border-r border-sky-200">{lang === 'bn' ? 'খরচের খাত (Vehicle Head)' : 'Vehicle Head'}</th>
                            <th className="py-1.5 px-2.5 w-24 text-center border-r border-sky-200">{lang === 'bn' ? 'এন্ট্রি সংখ্যা' : 'Entries'}</th>
                            <th className="py-1.5 px-2.5 w-28 text-center border-r border-sky-200">{lang === 'bn' ? 'তেল (লিটার)' : 'Liters'}</th>
                            <th className="py-1.5 px-2.5 w-32 text-right border-r border-sky-200">{lang === 'bn' ? 'মোট ব্যয় (BDT)' : 'Total (BDT)'}</th>
                            <th className="py-1.5 px-2.5 w-32 text-center">{lang === 'bn' ? 'শতকরা অনুপাত (%)' : '% Share'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {carCategoryBreakdownList.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-3 text-center text-slate-400 text-xs">
                                {lang === 'bn' ? 'কোনো গাড়ি খরচের এন্ট্রি নেই' : 'No vehicle expenses recorded in this period'}
                              </td>
                            </tr>
                          ) : (
                            carCategoryBreakdownList.map((item, idx) => {
                              const pct = totalCarAmount > 0 ? ((item.total / totalCarAmount) * 100).toFixed(1) : '0';
                              return (
                                <tr key={item.label} className="border-b border-sky-100 hover:bg-sky-50/50">
                                  <td className="py-1.5 px-2.5 text-center font-mono text-slate-500 border-r border-sky-100">{idx + 1}</td>
                                  <td className="py-1.5 px-2.5 font-bold text-slate-900 border-r border-sky-100">
                                    {item.label}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center font-mono font-semibold text-slate-700 border-r border-sky-100">
                                    {formatNumber(item.count, lang)} {lang === 'bn' ? 'টি' : ''}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center font-mono font-bold text-amber-700 border-r border-sky-100">
                                    {item.liters > 0 ? `${formatNumber(item.liters, lang)} L` : '-'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono font-black text-sky-800 border-r border-sky-100">
                                    {formatCurrency(item.total, lang)}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center">
                                    <div className="flex items-center justify-center gap-2">
                                      <div className="w-16 bg-slate-200 rounded-full h-1.5 overflow-hidden hidden sm:block">
                                        <div
                                          className="bg-sky-600 h-1.5 rounded-full"
                                          style={{ width: `${Math.min(100, Number(pct))}%` }}
                                        />
                                      </div>
                                      <span className="font-mono text-[11px] font-bold text-sky-900">{pct}%</span>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-sky-100 text-sky-950 font-black text-xs border-t border-sky-300">
                            <td colSpan={2} className="py-1.5 px-2.5 text-right uppercase border-r border-sky-300 font-black">
                              {lang === 'bn' ? 'সর্বমোট গাড়ি ব্যয়:' : 'Total Vehicle Outflow:'}
                            </td>
                            <td className="py-1.5 px-2.5 text-center font-mono border-r border-sky-300 font-bold">
                              {formatNumber(carRecords.length, lang)} {lang === 'bn' ? 'টি' : ''}
                            </td>
                            <td className="py-1.5 px-2.5 text-center font-mono font-bold text-amber-900 border-r border-sky-300">
                              {totalFuelLiters > 0 ? `${formatNumber(totalFuelLiters, lang)} L` : '-'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono text-sky-900 text-sm border-r border-sky-300 font-black">
                              {formatCurrency(totalCarAmount, lang)}
                            </td>
                            <td className="py-1.5 px-2.5 text-center font-mono font-black">
                              100%
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Detailed Vehicle Log Table */}
                  <div className="sheet-freeze-wrapper">
                    <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                      <thead className="sticky top-0 z-20">
                        <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs">
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-8 sticky top-0 text-white font-bold">{t.sl}</th>
                          <th className="py-2 px-2 border-r border-slate-700 w-24 sticky top-0 text-white font-bold">{t.invoiceDate}</th>
                          <th className="py-2 px-2 border-r border-slate-700 w-32 sticky top-0 text-white font-bold">{lang === 'bn' ? 'গাড়ির নাম্বার' : 'Vehicle No'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 w-28 sticky top-0 text-white font-bold">{lang === 'bn' ? 'ড্রাইভার' : 'Driver'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 w-28 sticky top-0 text-white font-bold">{t.category}</th>
                          <th className="py-2 px-2 border-r border-slate-700 sticky top-0 text-white font-bold">{lang === 'bn' ? 'রুট ও বিবরণ' : 'Route & Description'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-24 sticky top-0 text-white font-bold">{lang === 'bn' ? 'তেল / কি.মি' : 'Fuel / KM'}</th>
                          <th className="py-2 px-2 text-right w-28 sticky top-0 text-white font-bold">{lang === 'bn' ? 'টাকার পরিমাণ' : 'Amount'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {carRecords.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-6 text-center text-slate-400">
                              {lang === 'bn' ? 'এই মাসে কোনো গাড়ি খরচের রেকর্ড নেই' : 'No vehicle expense records found for this period'}
                            </td>
                          </tr>
                        ) : (
                          carRecords.map((c, idx) => (
                            <tr key={c.id || idx} className="border-b border-sky-100 hover:bg-sky-50/40">
                              <td className="py-1.5 px-2 border-r border-sky-100 text-center font-mono text-slate-500">
                                {formatNumber(idx + 1, lang)}
                              </td>
                              <td className="py-1.5 px-2 border-r border-sky-100 font-mono text-[11px] font-semibold text-slate-700">
                                {formatDate(c.date, lang)}
                              </td>
                              <td className="py-1.5 px-2 border-r border-sky-100 font-bold text-slate-900 font-mono text-[11px]">
                                {c.vehicleNo || '-'}
                              </td>
                              <td className="py-1.5 px-2 border-r border-sky-100 font-medium text-slate-700">
                                {c.driverName || '-'}
                              </td>
                              <td className="py-1.5 px-2 border-r border-sky-100 text-[10px] font-bold text-sky-800">
                                {c.category === 'fuel' || c.category === 'fuel_gas'
                                  ? (lang === 'bn' ? 'জ্বালানি' : 'Fuel')
                                  : c.category === 'maintenance' || c.category === 'repair_servicing'
                                  ? (lang === 'bn' ? 'মেরামত' : 'Repair')
                                  : c.category === 'driver_salary' || c.category === 'driver_salary_food'
                                  ? (lang === 'bn' ? 'ড্রাইভার' : 'Driver')
                                  : c.category === 'toll' || c.category === 'toll_parking'
                                  ? (lang === 'bn' ? 'টোল' : 'Toll')
                                  : c.category === 'papers' || c.category === 'papers_tax'
                                  ? (lang === 'bn' ? 'কাগজপত্র' : 'Papers')
                                  : c.category === 'truck_rent'
                                  ? (lang === 'bn' ? 'ট্রাক ভাড়া' : 'Truck Rent')
                                  : (lang === 'bn' ? 'অন্যান্য' : 'Other')}
                              </td>
                              <td className="py-1.5 px-2 border-r border-sky-100 text-slate-900">
                                <div className="font-bold">{c.title}</div>
                                {c.tripRoute && <div className="text-[10px] text-blue-700 font-semibold">📍 {c.tripRoute}</div>}
                                {c.notes && <div className="text-[10px] text-slate-500 italic">{c.notes}</div>}
                              </td>
                              <td className="py-1.5 px-2 border-r border-sky-100 text-center font-mono text-[11px] text-slate-700">
                                {c.liter ? `${c.liter} L` : ''}
                                {c.liter && c.kilometers ? ' | ' : ''}
                                {c.kilometers ? `${c.kilometers} km` : ''}
                                {!c.liter && !c.kilometers ? '-' : ''}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono font-black text-[12px] text-sky-900">
                                {formatCurrency(c.amount, lang)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-gradient-to-r from-sky-100 via-blue-100 to-indigo-100 text-sky-950 font-black text-xs border-t-2 border-sky-400">
                          <td colSpan={6} className="py-1.5 px-2 text-right uppercase border-r border-sky-300 font-extrabold">
                            {lang === 'bn' ? 'মোট গাড়ি খরচ:' : 'Total Vehicle Expenses:'}
                          </td>
                          <td className="py-1.5 px-2 text-center font-mono text-[11px] border-r border-sky-300 text-slate-800 font-bold">
                            {totalFuelLiters > 0 && `${totalFuelLiters} L`}
                            {totalFuelLiters > 0 && totalKilometers > 0 && ' | '}
                            {totalKilometers > 0 && `${totalKilometers} km`}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-sm font-black text-sky-950">
                            = {formatCurrency(totalCarAmount, lang)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* 5. FINANCIAL ANALYTICS, P&L & ROI STATEMENT SHEET */}
        {type === 'financial' && (
          <div className="mt-4 space-y-4">
            {(() => {
              const periodInvoices = activeInvoices;
              const periodConsignments = activeBranchConsignments;
              const allChinaDirect = storageService.getChinaDirectPayments() || [];
              const periodChinaDirect = allChinaDirect.filter((p) => isDateInPeriod(p.date));
              const totalChinaDirect = periodChinaDirect.reduce((s, p) => s + (Number(p.amountBdt) || 0), 0);
              const totalChinaExportRevenue = periodConsignments.reduce((sum, c) => sum + (Number(c.totalBdtValue) || 0), 0);
              const domesticSales = periodInvoices.filter((inv) => inv.mode === 'sales' || !inv.mode).reduce((s, i) => s + (i.netInvoiceAmount || i.subtotal || 0), 0);
              const totalSales = domesticSales + totalChinaExportRevenue + totalChinaDirect;
              const totalPurchases = periodInvoices.filter((inv) => inv.mode === 'purchase').reduce((s, i) => s + (i.netInvoiceAmount || i.subtotal || 0), 0);
              const partyPaymentsPaid = periodInvoices.filter((inv) => inv.mode === 'purchase').reduce((s, i) => s + (Number(i.paidAmount) || 0), 0);
              const partyDuePayable = periodInvoices.filter((inv) => inv.mode === 'purchase').reduce((s, i) => s + (Number(i.remainingDue) || 0), 0);
              const grossMargin = totalSales - totalPurchases;
              
              // All time China remaining balance (b/l receivables)
              const allConsignments = storageService.getBranchConsignments() || [];
              const allConversions = storageService.getRmbConversions() || [];
              const chinaTotalSent = allConsignments.reduce((s, c) => s + (Number(c.totalBdtValue) || 0), 0);
              const chinaTotalConverted = allConversions.reduce((s, cv) => s + (Number(cv.expectedBdtAmount || cv.receivedBdtAmount) || 0), 0);
              const chinaTotalDirectAll = allChinaDirect.reduce((s, p) => s + (Number(p.amountBdt) || 0), 0);
              const chinaRemainingBal = Math.max(0, chinaTotalSent - (chinaTotalConverted + chinaTotalDirectAll));

              const periodPettyCash = activeExpenses.filter((e) => e.type !== 'in').reduce((s, e) => s + e.amount, 0);
              
              let totalPaidSal = 0;
              staff.forEach((stf) => {
                if (storageService.getStaffPaymentStatus(selectedMonth, stf.id) === 'Paid') {
                  totalPaidSal += computeStaffPayroll(stf, baseAttendance, selectedMonth).netPayable;
                }
              });

              const totalInvestmentOutflow = totalPurchases + periodPettyCash + totalPaidSal;
              const netProf = totalSales - totalInvestmentOutflow;
              const isProf = netProf >= 0;
              const roiPct = totalInvestmentOutflow > 0 ? (netProf / totalInvestmentOutflow) * 100 : 0;
              const profitMarginPct = totalSales > 0 ? (netProf / totalSales) * 100 : 0;
              const stockValuation = stock.reduce((s, st) => s + st.quantity * cleanStockRate(st.purchaseAvgRate ?? st.purchaseRate ?? st.manualRate ?? 0), 0);

              return (
                <div className="space-y-4">
                  {/* Banner */}
                  <div className="p-3.5 bg-gradient-to-r from-teal-950 via-cyan-950 to-slate-950 text-white rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs border border-teal-500/60 shadow-lg">
                    <div>
                      <span className="font-black uppercase tracking-wider text-cyan-300 text-sm sm:text-base block drop-shadow-xs">
                        {lang === 'bn' ? 'আর্থিক হিসাব বিবরণী, লাভ-ক্ষতি (P&L) ও ROI রিপোর্ট' : 'Financial Statement, P&L & ROI Report'}
                      </span>
                      <p className="text-[11px] text-cyan-200 mt-0.5">
                        {lang === 'bn' ? `হিসাবের সময়কাল: ${formatMonthDisplay(selectedMonth)}` : `Accounting Month: ${formatMonthDisplay(selectedMonth)}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`font-black text-xs px-3.5 py-1.5 rounded-xl border shadow-xs ${
                          isProf
                            ? 'bg-emerald-600/90 text-white border-emerald-400'
                            : 'bg-rose-600/90 text-white border-rose-400'
                        }`}
                      >
                        {isProf
                          ? lang === 'bn' ? '🟢 নিট লাভজনক (NET PROFIT)' : '🟢 NET PROFIT'
                          : lang === 'bn' ? '🔴 নিট লোকসান (NET LOSS)' : '🔴 NET LOSS'}
                      </span>
                    </div>
                  </div>

                  {/* 4 Executive KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-2xl border border-emerald-300 bg-emerald-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-emerald-900 font-extrabold block">{t.totalSalesRevenue}</span>
                      <div className="text-base font-black font-mono text-emerald-950 mt-0.5">
                        {formatCurrency(totalSales, lang)}
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl border border-blue-300 bg-blue-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-blue-900 font-extrabold block">{t.totalPurchaseCost}</span>
                      <div className="text-base font-black font-mono text-blue-950 mt-0.5">
                        {formatCurrency(totalPurchases, lang)}
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl border border-amber-300 bg-amber-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-amber-900 font-extrabold block">{lang === 'bn' ? 'মোট পরিচালন ব্যয় (Outflow)' : 'Total Outflow'}</span>
                      <div className="text-base font-black font-mono text-amber-950 mt-0.5">
                        {formatCurrency(totalInvestmentOutflow, lang)}
                      </div>
                    </div>

                    <div className={`p-3 rounded-2xl border text-xs shadow-2xs ${isProf ? 'border-emerald-400 bg-emerald-50/90 ring-1 ring-emerald-300' : 'border-rose-400 bg-rose-50/90 ring-1 ring-rose-300'}`}>
                      <span className="text-[10px] font-black block text-slate-800">{t.netProfitLoss}</span>
                      <div className={`text-base font-black font-mono mt-0.5 ${isProf ? 'text-emerald-950' : 'text-rose-950'}`}>
                        {formatCurrency(netProf, lang)}
                      </div>
                    </div>
                  </div>

                  {/* Detailed P&L Ledger Breakdown Table */}
                  <div className="space-y-1.5 pt-1">
                    <strong className="text-xs text-teal-950 font-black block">
                      {lang === 'bn' ? 'লাভ-ক্ষতি (P&L) বিস্তারিত হিসাব বিবরণী:' : 'Detailed Profit & Loss (P&L) Ledger Waterfall:'}
                    </strong>

                    <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                      <thead>
                        <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs">
                          <th className="py-2 px-2 border-r border-slate-700 text-white font-bold">{lang === 'bn' ? 'হিসাবের খাত / বিবরণ' : 'Financial Revenue & Expense Head'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-28 text-white font-bold">{lang === 'bn' ? 'ধরন' : 'Type'}</th>
                          <th className="py-2 px-2 text-right w-36 text-white font-bold">{lang === 'bn' ? 'টাকা (পরিমাণ)' : 'Amount (BDT)'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-b border-teal-100 hover:bg-teal-50/40">
                          <td className="py-1.5 px-2 border-r border-teal-100 font-black text-emerald-900">
                            (+) {lang === 'bn' ? 'মোট বিক্রয়, চীন শাখা রপ্তানি ও প্রাপ্তি আয়' : 'Total Sales & China Export Turnover'}
                            <div className="text-[10px] text-emerald-700 font-semibold space-y-0.5 mt-0.5">
                              <div>• {lang === 'bn' ? 'লোকাল ইনভয়েস বিক্রয়:' : 'Local Invoices:'} {formatCurrency(domesticSales, lang)}</div>
                              {totalChinaExportRevenue > 0 && (
                                <div>• {lang === 'bn' ? 'চীন শাখা রপ্তানি চালান:' : 'China Export:'} {formatCurrency(totalChinaExportRevenue, lang)}</div>
                              )}
                              {totalChinaDirect > 0 && (
                                <div>• {lang === 'bn' ? 'চীন অফিস সরাসরি BDT পেমেন্ট:' : 'China Direct BDT:'} {formatCurrency(totalChinaDirect, lang)}</div>
                              )}
                              {chinaRemainingBal > 0 && (
                                <div className="font-bold text-indigo-700">• {lang === 'bn' ? 'চীন অফিস অবশিষ্ট পাওনা (B/L):' : 'China Office Balance (B/L):'} {formatCurrency(chinaRemainingBal, lang)}</div>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 border-r border-teal-100 text-center text-emerald-700 font-black text-[10px]">
                            {lang === 'bn' ? 'আয় (Revenue)' : 'Revenue'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-black text-emerald-800 text-[13px]">
                            {formatCurrency(totalSales, lang)}
                          </td>
                        </tr>

                        <tr className="border-b border-teal-100 hover:bg-teal-50/40">
                          <td className="py-1.5 px-2 border-r border-teal-100 font-black text-blue-900">
                            (-) {lang === 'bn' ? 'মোট সার্কিট ও মাদারবোর্ড ক্রয় খরচ (Cost of Goods Purchased)' : 'Total Cost of Goods Purchased'}
                            <div className="text-[10px] text-blue-700 font-semibold space-y-0.5 mt-0.5">
                              <div>• {lang === 'bn' ? 'পার্টি পরিশোধিত বিল (Paid):' : 'Party Bills Paid:'} {formatCurrency(partyPaymentsPaid, lang)}</div>
                              {partyDuePayable > 0 && (
                                <div>• {lang === 'bn' ? 'বকেয়া বিল পাওনা (Due):' : 'Pending Due Payables:'} {formatCurrency(partyDuePayable, lang)}</div>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 border-r border-teal-100 text-center text-rose-700 font-black text-[10px]">
                            {lang === 'bn' ? 'ক্রয় খরচ' : 'Purchase Cost'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-black text-rose-700 text-[13px]">
                            -{formatCurrency(totalPurchases, lang)}
                          </td>
                        </tr>

                        <tr className="border-b border-teal-100 bg-purple-50/60 font-bold">
                          <td className="py-1.5 px-2 border-r border-teal-100 text-purple-950 font-black">
                            (=) {lang === 'bn' ? 'গ্রস পারচেজ ও সেলস মার্জিন (Gross Sales Balance)' : 'Gross Sales Margin'}
                          </td>
                          <td className="py-1.5 px-2 border-r border-teal-100 text-center text-[10px] text-purple-900 font-black">
                            {lang === 'bn' ? 'গ্রস মার্জিন' : 'Gross Margin'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-black text-purple-950 text-[13px]">
                            = {formatCurrency(grossMargin, lang)}
                          </td>
                        </tr>

                        <tr className="border-b border-teal-100 hover:bg-teal-50/40">
                          <td className="py-1.5 px-2 border-r border-teal-100 font-bold text-amber-950">
                            (-) {lang === 'bn' ? 'মোট দৈনন্দিন অফিস ও গাড়ি খরচ (Petty Cash & Transport)' : 'Office Petty Cash & Vehicle Transport Expenses'}
                          </td>
                          <td className="py-1.5 px-2 border-r border-teal-100 text-center text-amber-700 font-black text-[10px]">
                            {lang === 'bn' ? 'অফিস খরচ' : 'Office Expense'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-black text-rose-700">
                            -{formatCurrency(periodPettyCash, lang)}
                          </td>
                        </tr>

                        <tr className="border-b border-teal-100 hover:bg-teal-50/40">
                          <td className="py-1.5 px-2 border-r border-teal-100 font-bold text-indigo-950">
                            (-) {lang === 'bn' ? 'পরিশোধিত স্টাফ বেতন (Total Paid Staff Salary)' : 'Total Paid Staff Salary'}
                          </td>
                          <td className="py-1.5 px-2 border-r border-teal-100 text-center text-indigo-700 font-black text-[10px]">
                            {lang === 'bn' ? 'পে-রোল খরচ' : 'Payroll Expense'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-black text-rose-700">
                            -{formatCurrency(totalPaidSal, lang)}
                          </td>
                        </tr>
                      </tbody>
                      <tfoot>
                        <tr className={`font-black text-xs border-t-2 text-black ${isProf ? 'bg-gradient-to-r from-emerald-200 via-teal-100 to-emerald-200 border-emerald-500' : 'bg-gradient-to-r from-rose-200 via-pink-100 to-rose-200 border-rose-500'}`}>
                          <td colSpan={2} className="py-2 px-2 text-right uppercase border-r border-teal-300 text-black font-black">
                            (=) {t.netProfitLoss} (NET PROFIT / LOSS):
                          </td>
                          <td className={`py-2 px-2 text-right font-mono text-base font-black ${isProf ? 'text-emerald-950' : 'text-rose-950'}`}>
                            {formatCurrency(netProf, lang)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Company ROI & Asset Valuation Summary Box */}
                  <div className="grid grid-cols-3 gap-2.5 p-3.5 bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border border-teal-200 rounded-2xl text-xs shadow-2xs">
                    <div>
                      <span className="text-[10px] text-teal-800 font-bold block">{t.roiPercentage}</span>
                      <strong className={`text-base font-black font-mono block mt-0.5 ${roiPct >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
                        {roiPct >= 0 ? `+${roiPct.toFixed(1)}%` : `${roiPct.toFixed(1)}%`}
                      </strong>
                    </div>

                    <div>
                      <span className="text-[10px] text-teal-800 font-bold block">{t.profitMargin}</span>
                      <strong className="text-base font-black font-mono block text-teal-950 mt-0.5">
                        {profitMarginPct.toFixed(1)}%
                      </strong>
                    </div>

                    <div>
                      <span className="text-[10px] text-teal-800 font-bold block">{lang === 'bn' ? 'বর্তমান মজুদ মাল মূল্য:' : 'Current Stock Asset Value:'}</span>
                      <strong className="text-base font-black font-mono block text-indigo-900 mt-0.5">
                        {formatCurrency(stockValuation, lang)}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* 6. Processing Worker Tracking & Damage Statement */}
        {type === 'worker_tracking' && (
          <div className="space-y-4">
            {(() => {
              const workerTasks = activeWorkerTasks;
              const totalGiven = workerTasks.reduce((s, t) => s + t.givenPcs, 0);
              const totalCompleted = workerTasks.reduce((s, t) => s + t.completedPcs, 0);
              const totalDamaged = workerTasks.reduce((s, t) => s + t.damagedPcs, 0);
              const totalRemaining = Math.max(0, totalGiven - totalCompleted - totalDamaged);
              const rate = totalGiven > 0 ? ((totalDamaged / totalGiven) * 100).toFixed(1) : '0';

              return (
                <div className="space-y-4">
                  {/* Banner */}
                  <div className="p-3.5 bg-gradient-to-r from-rose-950 via-pink-950 to-slate-950 text-white rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs border border-rose-500/60 shadow-lg">
                    <div>
                      <span className="font-black uppercase tracking-wider text-pink-300 text-sm sm:text-base block drop-shadow-xs">
                        {lang === 'bn' ? 'প্রসেসিং কর্মী কাজ, ডেলিভারি ও ড্যামেজ বিবরণী' : 'Processing Worker Output & Damage Statement'}
                      </span>
                      <p className="text-[11px] text-pink-200 mt-0.5">
                        {lang === 'bn' ? `হিসাবের সময়কাল: ${formatMonthDisplay(selectedMonth)}` : `Statement Period: ${formatMonthDisplay(selectedMonth)}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-xs font-bold bg-rose-700/80 text-white px-3 py-1 rounded-xl border border-rose-400 shadow-xs">
                        {lang === 'bn' ? 'মোট টাস্ক:' : 'Total Tasks:'} {workerTasks.length}
                      </span>
                    </div>
                  </div>

                  {/* Summary Metric Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
                    <div className="p-3 border border-blue-200 rounded-2xl bg-blue-50/80 shadow-2xs">
                      <span className="text-[10px] text-blue-900 font-extrabold block">{lang === 'bn' ? 'মোট মাল দেওয়া (Given)' : 'Total Given'}</span>
                      <strong className="text-base font-black font-mono text-blue-950 mt-0.5 block">{formatNumber(totalGiven, lang)} PCS</strong>
                    </div>
                    <div className="p-3 border border-emerald-200 rounded-2xl bg-emerald-50/80 shadow-2xs">
                      <span className="text-[10px] text-emerald-900 font-extrabold block">{lang === 'bn' ? 'মোট কাজ সম্পন্ন (Delivered)' : 'Total Completed'}</span>
                      <strong className="text-base font-black font-mono text-emerald-950 mt-0.5 block">{formatNumber(totalCompleted, lang)} PCS</strong>
                    </div>
                    <div className="p-3 border border-amber-200 rounded-2xl bg-amber-50/80 shadow-2xs">
                      <span className="text-[10px] text-amber-900 font-extrabold block">{lang === 'bn' ? 'বকেয়া কাজ (Remaining)' : 'Total Remaining'}</span>
                      <strong className="text-base font-black font-mono text-amber-950 mt-0.5 block">{formatNumber(totalRemaining, lang)} PCS</strong>
                    </div>
                    <div className="p-3 border border-rose-300 rounded-2xl bg-rose-50/90 shadow-2xs ring-1 ring-rose-300">
                      <span className="text-[10px] text-rose-950 font-black block">{lang === 'bn' ? 'নষ্ট / ড্যামেজ (Damage)' : 'Total Damaged'}</span>
                      <strong className="text-base font-black font-mono text-rose-950 mt-0.5 block">{formatNumber(totalDamaged, lang)} PCS ({rate}%)</strong>
                    </div>
                  </div>

                  {/* Worker Breakdown Table */}
                  <div className="sheet-freeze-wrapper">
                    <table className="w-full text-xs border-collapse border border-slate-300 print-compact">
                      <thead className="sticky top-0 z-20">
                        <tr className="bg-slate-900 text-white text-[11px] font-bold border-b-2 border-slate-950 shadow-xs text-left">
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-8 sticky top-0 text-white font-bold">#</th>
                          <th className="py-2 px-2 border-r border-slate-700 w-24 sticky top-0 text-white font-bold">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 sticky top-0 text-white font-bold">{lang === 'bn' ? 'কর্মী (Worker)' : 'Worker'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 sticky top-0 text-white font-bold">{lang === 'bn' ? 'পণ্যের বিবরণ / ব্যাচ' : 'Product / Batch'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-right w-24 sticky top-0 text-white font-bold">{lang === 'bn' ? 'মাল প্রদান' : 'Given'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-right w-24 sticky top-0 text-white font-bold">{lang === 'bn' ? 'ডেলিভারি' : 'Delivered'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-right w-24 sticky top-0 text-white font-bold">{lang === 'bn' ? 'বাকি' : 'Remaining'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-right w-24 sticky top-0 text-white font-bold">{lang === 'bn' ? 'ড্যামেজ' : 'Damaged'}</th>
                          <th className="py-2 px-2 text-center w-20 sticky top-0 text-white font-bold">{lang === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workerTasks.map((t, idx) => {
                          const rem = Math.max(0, t.givenPcs - t.completedPcs - t.damagedPcs);
                          return (
                            <tr key={t.id || idx} className="border-b border-rose-100 hover:bg-rose-50/40">
                              <td className="py-1.5 px-2 border-r border-rose-100 text-slate-500 text-center font-mono">{idx + 1}</td>
                              <td className="py-1.5 px-2 border-r border-rose-100 font-mono text-[11px] font-semibold text-slate-700">{formatDate(t.date, lang)}</td>
                              <td className="py-1.5 px-2 border-r border-rose-100 font-bold text-slate-900">{t.workerName}</td>
                              <td className="py-1.5 px-2 border-r border-rose-100">
                                <span className="font-bold text-slate-900">{t.productName}</span>
                                {t.batchNo && <span className="text-[10px] text-rose-800 font-semibold block">Batch: {t.batchNo}</span>}
                                {t.extractedItems && t.extractedItems.length > 0 ? (
                                  <div className="text-[9px] text-emerald-800 font-bold mt-0.5">
                                    ➔ {t.extractedItems.map((it) => `${it.name}: ${it.quantity} ${it.unit}`).join(', ')}
                                  </div>
                                ) : t.extractedProductSummary ? (
                                  <div className="text-[9px] text-emerald-800 font-bold mt-0.5">
                                    ➔ {t.extractedProductSummary}
                                  </div>
                                ) : null}
                              </td>
                              <td className="py-1.5 px-2 border-r border-rose-100 text-right font-mono font-bold text-blue-900">{t.givenPcs}</td>
                              <td className="py-1.5 px-2 border-r border-rose-100 text-right font-mono font-bold text-emerald-800">{t.completedPcs}</td>
                              <td className="py-1.5 px-2 border-r border-rose-100 text-right font-mono font-bold text-amber-800">{rem}</td>
                              <td className="py-1.5 px-2 border-r border-rose-100 text-right font-mono font-black text-rose-700">{t.damagedPcs}</td>
                              <td className="py-1.5 px-2 text-center">
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 border border-rose-300">
                                  {t.status}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-gradient-to-r from-rose-100 via-pink-100 to-rose-200 text-rose-950 font-black text-xs border-t-2 border-rose-400">
                          <td colSpan={4} className="py-1.5 px-2 text-right border-r border-rose-300 uppercase font-black">
                            {lang === 'bn' ? 'মোট:' : 'Total:'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-blue-950 border-r border-rose-300 font-black">{totalGiven}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-emerald-950 border-r border-rose-300 font-black">{totalCompleted}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-amber-950 border-r border-rose-300 font-black">{totalRemaining}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-rose-700 border-r border-rose-300 font-black">{totalDamaged}</td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* 7. Monthly Consolidated Company Expense Statement Sheet */}
        {type === 'monthly_expense' && monthlyView === 'average' && (
          <div className="space-y-3.5">
            {(() => {
              const a = monthlyAvgAnalysis;
              return (
                <div className="space-y-3.5">
                  {/* Executive Banner */}
                  <div className="p-3.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-slate-950 text-white rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs border border-indigo-500/60 shadow-lg">
                    <div>
                      <span className="font-black uppercase tracking-wider text-amber-300 text-sm sm:text-base block">
                        {lang === 'bn'
                          ? 'গড় মাসিক ও বাস্তব কোম্পানির পরিচালন খরচ বিবরণী'
                          : 'Average Monthly Actual Operating Cost Statement'}
                      </span>
                      <p className="text-[11px] text-indigo-200 mt-0.5">
                        {lang === 'bn'
                          ? `হিসাবকাল: ${formatDate(a.startDate, lang)} ➔ ${formatMonthDisplay(a.endMonth)} (${a.totalMonthsCount} মাস) | ভিত্তি মাস: ${a.refMonths.map((m) => formatMonthDisplay(m)).join(' + ')}`
                          : `Period: ${a.startDate} to ${a.endMonth} (${a.totalMonthsCount} mos) | Reference: ${a.refMonths.join(' + ')}`}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono text-xs font-black bg-amber-400 text-slate-950 px-3 py-1.5 rounded-xl shadow-xs">
                        {lang === 'bn' ? 'গড় মাসিক খরচ:' : 'Avg/Month:'} {formatCurrency(a.avgMonthlyGrandTotal, lang)}
                      </span>
                    </div>
                  </div>

                  {/* 4 Average Monthly KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2.5 rounded-xl border border-amber-200 bg-amber-50/80 text-xs">
                      <span className="text-[10px] text-amber-900 font-extrabold block">
                        {lang === 'bn' ? 'গড় অফিস পেটি ক্যাশ/মাস' : 'Avg Petty Cash/Mo'}
                      </span>
                      <div className="text-sm font-black font-mono text-amber-950 mt-0.5">
                        {formatCurrency(a.avgMonthlyPetty, lang)}
                      </div>
                      <span className="text-[9px] text-amber-700 font-bold">
                        {a.pettyPct}% | {lang === 'bn' ? 'মোট:' : 'Tot:'} {formatCurrency(a.cumulativePetty, lang)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl border border-sky-200 bg-sky-50/80 text-xs">
                      <span className="text-[10px] text-sky-900 font-extrabold block">
                        {lang === 'bn' ? 'গড় গাড়ি ও পরিবহন/মাস' : 'Avg Car Cost/Mo'}
                      </span>
                      <div className="text-sm font-black font-mono text-sky-950 mt-0.5">
                        {formatCurrency(a.avgMonthlyCar, lang)}
                      </div>
                      <span className="text-[9px] text-sky-700 font-bold">
                        {a.carPct}% | {lang === 'bn' ? 'মোট:' : 'Tot:'} {formatCurrency(a.cumulativeCar, lang)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl border border-purple-200 bg-purple-50/80 text-xs">
                      <span className="text-[10px] text-purple-900 font-extrabold block">
                        {lang === 'bn' ? 'গড় স্টাফ বেতন/মাস' : 'Avg Staff Salary/Mo'}
                      </span>
                      <div className="text-sm font-black font-mono text-purple-950 mt-0.5">
                        {formatCurrency(a.avgMonthlyStaff, lang)}
                      </div>
                      <span className="text-[9px] text-purple-700 font-bold">
                        {a.staffPct}% | {lang === 'bn' ? 'মোট:' : 'Tot:'} {formatCurrency(a.cumulativeStaff, lang)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl border border-rose-300 bg-rose-50/90 text-xs ring-1 ring-rose-300">
                      <span className="text-[10px] text-rose-950 font-black block">
                        {lang === 'bn' ? 'সর্বমোট গড় মাসিক খরচ' : 'Overall Avg Monthly Cost'}
                      </span>
                      <div className="text-sm font-black font-mono text-rose-950 mt-0.5">
                        {formatCurrency(a.avgMonthlyGrandTotal, lang)}
                      </div>
                      <span className="text-[9px] text-rose-700 font-bold">
                        {lang === 'bn' ? `দৈনিক গড় ~${formatCurrency(a.dailyAvgCost, lang)}` : `~${formatCurrency(a.dailyAvgCost, lang)}/day`}
                      </span>
                    </div>
                  </div>

                  {/* Cumulative Summary Strip */}
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                      <span className="font-bold text-emerald-900">
                        {lang === 'bn' ? `সমন্বিত বাস্তব হিসাব (${a.actualMonthsCount} মাস):` : `Actual (${a.actualMonthsCount} mos):`}
                      </span>
                      <strong className="font-mono text-emerald-950">{formatCurrency(a.actualGrandTotal, lang)}</strong>
                    </div>
                    <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                      <span className="font-bold text-amber-900">
                        {lang === 'bn' ? `অন্যান্য মাস (${a.estimatedMonthsCount} মাস):` : `Other Months (${a.estimatedMonthsCount} mos):`}
                      </span>
                      <strong className="font-mono text-amber-950">{formatCurrency(a.estimatedGrandTotal, lang)}</strong>
                    </div>
                    <div className="p-2 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-between">
                      <span className="font-bold text-indigo-900">
                        {lang === 'bn' ? `সর্বমোট (${a.totalMonthsCount} মাস):` : `Grand Total (${a.totalMonthsCount} mos):`}
                      </span>
                      <strong className="font-mono text-indigo-950">{formatCurrency(a.cumulativeGrandTotal, lang)}</strong>
                    </div>
                  </div>

                  {/* Table 1: Month-by-Month Schedule */}
                  <div className="space-y-1.5">
                    <h4 className="font-black text-xs text-slate-900 flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-900 text-white text-[10px] font-black uppercase">
                        {lang === 'bn' ? 'মাসভিত্তিক তালিকা' : 'Monthly Schedule'}
                      </span>
                      <span>
                        {lang === 'bn'
                          ? `কোম্পানি শুরুর তারিখ (${formatDate(a.startDate, lang)}) থেকে সমন্বিত মাসিক হিসাব ও গড়:`
                          : `Combined Monthly Schedule & Average Since ${a.startDate}:`}
                      </span>
                    </h4>
                    <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                      <thead>
                        <tr className="bg-slate-900 text-white text-[10px] font-bold">
                          <th className="py-1.5 px-2 border-r border-slate-700 text-center w-7">#</th>
                          <th className="py-1.5 px-2 border-r border-slate-700">{lang === 'bn' ? 'মাস' : 'Month'}</th>
                          <th className="py-1.5 px-2 border-r border-slate-700 text-center w-36">{lang === 'bn' ? 'হিসাবের ধরন' : 'Basis'}</th>
                          <th className="py-1.5 px-2 border-r border-slate-700 text-right">{lang === 'bn' ? 'পেটি ক্যাশ ৳' : 'Petty ৳'}</th>
                          <th className="py-1.5 px-2 border-r border-slate-700 text-right">{lang === 'bn' ? 'গাড়ি খরচ ৳' : 'Car ৳'}</th>
                          <th className="py-1.5 px-2 border-r border-slate-700 text-right">{lang === 'bn' ? 'স্টাফ বেতন ৳' : 'Salary ৳'}</th>
                          <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'মোট খরচ ৳' : 'Total ৳'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {a.monthRows.map((row, idx) => (
                          <tr
                            key={row.month}
                            className={`border-b border-slate-200 ${
                              row.hasManualOverride ? 'bg-sky-50/40' : row.isRefMonth ? 'bg-emerald-50/40' : ''
                            }`}
                          >
                            <td className="py-1 px-2 text-center border-r border-slate-200 font-mono text-slate-500">{idx + 1}</td>
                            <td className="py-1 px-2 border-r border-slate-200 font-bold text-slate-900">
                              {row.monthLabel}
                            </td>
                            <td className="py-1 px-2 text-center border-r border-slate-200">
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                  row.isRefMonth
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                    : row.hasManualOverride
                                    ? 'bg-sky-100 text-sky-900 border-sky-300'
                                    : 'bg-indigo-100 text-indigo-900 border-indigo-300'
                                }`}
                              >
                                {row.isRefMonth
                                  ? (lang === 'bn' ? 'বাস্তব হিসাব (ভিত্তি মাস)' : 'Actual (Ref)')
                                  : row.hasManualOverride
                                  ? (lang === 'bn' ? 'বাস্তব হিসাব (সেটকৃত)' : 'Actual (Custom)')
                                  : (lang === 'bn' ? 'বাস্তব হিসাব' : 'Actual')}
                              </span>
                            </td>
                            <td className="py-1 px-2 text-right border-r border-slate-200 font-mono text-slate-800">
                              {formatCurrency(row.petty, lang)}
                            </td>
                            <td className="py-1 px-2 text-right border-r border-slate-200 font-mono text-slate-800">
                              {formatCurrency(row.car, lang)}
                            </td>
                            <td className="py-1 px-2 text-right border-r border-slate-200 font-mono text-slate-800">
                              {formatCurrency(row.staffCost, lang)}
                            </td>
                            <td className="py-1 px-2 text-right font-mono font-black text-slate-950">
                              {formatCurrency(row.total, lang)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 text-slate-950 font-black text-[11px] border-t-2 border-slate-400">
                          <td colSpan={3} className="py-1.5 px-2 text-right border-r border-slate-300">
                            {lang === 'bn'
                              ? `শুরু থেকে সর্বমোট খরচ (${a.totalMonthsCount} মাস):`
                              : `Cumulative Grand Total (${a.totalMonthsCount} mos):`}
                          </td>
                          <td className="py-1.5 px-2 text-right border-r border-slate-300 font-mono">{formatCurrency(a.cumulativePetty, lang)}</td>
                          <td className="py-1.5 px-2 text-right border-r border-slate-300 font-mono">{formatCurrency(a.cumulativeCar, lang)}</td>
                          <td className="py-1.5 px-2 text-right border-r border-slate-300 font-mono">{formatCurrency(a.cumulativeStaff, lang)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-rose-950">{formatCurrency(a.cumulativeGrandTotal, lang)}</td>
                        </tr>
                        <tr className="bg-indigo-950 text-white font-black text-xs">
                          <td colSpan={3} className="py-2 px-2 text-right border-r border-indigo-800 text-amber-300">
                            {lang === 'bn'
                              ? `প্রতি মাসের গড় খরচ (মোট ÷ ${Number(a.totalMonthsWeight.toFixed(2))} মাস):`
                              : `Average Monthly Cost (Total ÷ ${Number(a.totalMonthsWeight.toFixed(2))} mos):`}
                          </td>
                          <td className="py-2 px-2 text-right border-r border-indigo-800 font-mono text-amber-300">{formatCurrency(a.avgMonthlyPetty, lang)}</td>
                          <td className="py-2 px-2 text-right border-r border-indigo-800 font-mono text-sky-300">{formatCurrency(a.avgMonthlyCar, lang)}</td>
                          <td className="py-2 px-2 text-right border-r border-indigo-800 font-mono text-purple-300">{formatCurrency(a.avgMonthlyStaff, lang)}</td>
                          <td className="py-2 px-2 text-right font-mono text-sm text-white">{formatCurrency(a.avgMonthlyGrandTotal, lang)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Table 2: Category-wise Average Cost */}
                  {a.categoryBreakdown.length > 0 && (
                    <div className="space-y-1.5">
                      <h4 className="font-black text-xs text-slate-900 flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-purple-900 text-white text-[10px] font-black uppercase">
                          {lang === 'bn' ? 'খাতভিত্তিক গড়' : 'By Category'}
                        </span>
                        <span>{lang === 'bn' ? 'খরচের খাত অনুযায়ী গড় মাসিক ব্যয় ও অংশ:' : 'Category-wise Average Monthly Cost:'}</span>
                      </h4>
                      <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                        <thead>
                          <tr className="bg-slate-800 text-white text-[10px] font-bold">
                            <th className="py-1.5 px-2 border-r border-slate-700 text-center w-7">#</th>
                            <th className="py-1.5 px-2 border-r border-slate-700 w-32">{lang === 'bn' ? 'বিভাগ' : 'Scope'}</th>
                            <th className="py-1.5 px-2 border-r border-slate-700">{lang === 'bn' ? 'খরচের খাত' : 'Expense Head'}</th>
                            <th className="py-1.5 px-2 border-r border-slate-700 text-right">{lang === 'bn' ? 'সর্বমোট খরচ ৳' : 'Cumulative ৳'}</th>
                            <th className="py-1.5 px-2 border-r border-slate-700 text-right">{lang === 'bn' ? 'গড় মাসিক খরচ ৳' : 'Monthly Avg ৳'}</th>
                            <th className="py-1.5 px-2 text-right w-16">{lang === 'bn' ? 'অংশ %' : 'Share %'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {a.categoryBreakdown.map((cat, idx) => (
                            <tr key={cat.id} className="border-b border-slate-200">
                              <td className="py-1 px-2 text-center border-r border-slate-200 font-mono text-slate-500">{idx + 1}</td>
                              <td className="py-1 px-2 border-r border-slate-200">
                                <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold border ${cat.badgeColor}`}>
                                  {cat.scope}
                                </span>
                              </td>
                              <td className="py-1 px-2 border-r border-slate-200 font-bold text-slate-900">{cat.head}</td>
                              <td className="py-1 px-2 text-right border-r border-slate-200 font-mono text-slate-800">{formatCurrency(cat.cumulativeTotal, lang)}</td>
                              <td className="py-1 px-2 text-right border-r border-slate-200 font-mono font-black text-indigo-950">{formatCurrency(cat.avgMonthlyCost, lang)}</td>
                              <td className="py-1 px-2 text-right font-mono font-bold text-purple-900">{cat.pct.toFixed(1)}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <p className="text-[10px] text-slate-600 italic border-t border-slate-200 pt-2">
                    {lang === 'bn'
                      ? `* নোট: কোম্পানি চালুর তারিখ (${formatDate(a.startDate, lang)}) থেকে সকল মাসের অফিস পেটি ক্যাশ, গাড়ি খরচ ও স্টাফ বেতনের সমন্বিত বাস্তব হিসাবের ভিত্তিতে গড় মাসিক ব্যয় নির্ণীত।`
                      : `* Note: Average monthly cost derived from the combined actual monthly expenses since company launch (${a.startDate}).`}
                  </p>
                </div>
              );
            })()}
          </div>
        )}

        {type === 'monthly_expense' && monthlyView === 'single' && (
          <div className="space-y-4">
            {(() => {
              const selMonth = selectedMonth || currentMonthStr;
              const monthlyPettyList = (expenses || []).filter((e) => (e.type === 'out' || !e.type) && e.date && e.date.startsWith(selMonth));
              const monthlyPettyCashOut = monthlyPettyList.reduce((s, e) => s + Number(e.amount || 0), 0);
              const monthlyCarList = (carExpenses || []).filter((c) => c.date && c.date.startsWith(selMonth));
              const monthlyCarOut = monthlyCarList.reduce((s, c) => s + Number(c.amount || 0), 0);
              let monthlyStaffSalaryOut = 0;
              (staff || []).forEach((stf) => {
                const calc = computeStaffPayroll(stf, baseAttendance || [], selMonth);
                const gross = (Number(calc.earnedBase) || 0) + (Number(calc.totalOtAmount) || 0);
                monthlyStaffSalaryOut += gross;
              });
              const grandTotalCost = monthlyPettyCashOut + monthlyCarOut + monthlyStaffSalaryOut;
              const pettyPct = grandTotalCost > 0 ? Math.round((monthlyPettyCashOut / grandTotalCost) * 100) : 0;
              const carPct = grandTotalCost > 0 ? Math.round((monthlyCarOut / grandTotalCost) * 100) : 0;
              const staffPct = grandTotalCost > 0 ? Math.round((monthlyStaffSalaryOut / grandTotalCost) * 100) : 0;

              // Helper for Petty Cash category names
              const getPettyKhatName = (cat?: string) => {
                if (!cat) return lang === 'bn' ? 'অন্যান্য পরিচালন ব্যয়' : 'Other Expenses';
                if (cat === 'tea_snacks' || cat === 'tea' || cat === 'food_tea' || cat === 'tea_food') return lang === 'bn' ? 'আপ্যায়ন, চা ও নাস্তা' : 'Tea & Snacks';
                if (cat === 'courier_bill') return lang === 'bn' ? 'কুরিয়ার বিল' : 'Courier Bill';
                if (cat === 'transport_allowance' || cat === 'transport') return lang === 'bn' ? 'যাতায়াত ও লোকাল ভাড়া' : 'Transport Allowance';
                if (cat === 'service_charge') return lang === 'bn' ? 'সার্ভিস চার্জ ও ফি' : 'Service Charge';
                if (cat === 'stationery') return lang === 'bn' ? 'খাতা, কলম ও স্টেশনারি' : 'Stationery & Printing';
                if (cat === 'utility' || cat === 'utility_bills' || cat === 'electricity') return lang === 'bn' ? 'বিদ্যুৎ ও ইউটিলিটি বিল' : 'Electricity & Utility';
                if (cat === 'maintenance' || cat === 'repair' || cat === 'cleaning_maint') return lang === 'bn' ? 'অফিস পরিচ্ছন্নতা ও মেনটেনেন্স' : 'Office Maintenance';
                if (cat === 'entertainment') return lang === 'bn' ? 'আপ্যায়ন ও মেহমানদারি' : 'Entertainment';
                if (cat === 'labor' || cat === 'labour_coolie' || cat === 'coolie_labor') return lang === 'bn' ? 'কুলি ও লেবার মজুরি' : 'Coolie & Labor';
                if (cat === 'rent' || cat === 'godown_rent') return lang === 'bn' ? 'বাড়ি / গোডাউন ভাড়া' : 'House / Godown Rent';
                return lang === 'bn' ? 'অন্যান্য পরিচালন ব্যয়' : 'Other Expenses';
              };

              // Helper for Car Expense category names
              const getCarKhatName = (cat?: string) => {
                if (!cat) return lang === 'bn' ? 'অন্যান্য পরিবহন খরচ' : 'Other Transport Cost';
                if (cat === 'fuel' || cat === 'fuel_gas') return lang === 'bn' ? 'গাড়ির জ্বালানি তেল ও গ্যাস' : 'Fuel & Gas';
                if (cat === 'maintenance' || cat === 'repair_servicing') return lang === 'bn' ? 'গাড়ি মেরামত ও পার্টস সার্ভিসিং' : 'Vehicle Repair & Maintenance';
                if (cat === 'driver_salary' || cat === 'driver_salary_food') return lang === 'bn' ? 'ড্রাইভারের বেতন ও খোরাকি' : 'Driver Salary & Food';
                if (cat === 'toll' || cat === 'toll_parking') return lang === 'bn' ? 'টোল ও পার্কিং ফি' : 'Toll & Parking';
                if (cat === 'papers' || cat === 'papers_tax') return lang === 'bn' ? 'গাড়ির কাগজপত্র ও ট্যাক্স' : 'Vehicle Papers & Tax';
                if (cat === 'truck_rent' || cat === 'garage') return lang === 'bn' ? 'ট্রাক / পিকআপ ভাড়া ও গ্যারেজ' : 'Truck Rent & Garage';
                return lang === 'bn' ? 'অন্যান্য পরিবহন খরচ' : 'Other Transport Cost';
              };

              // Consolidated Khat breakdown items
              const khatMap: Record<string, { scope: string; head: string; count: number; total: number; badgeColor: string }> = {};

              // 1. Staff Payroll as a major expense head
              if (monthlyStaffSalaryOut > 0 || (staff && staff.length > 0)) {
                khatMap['head_staff_payroll'] = {
                  scope: lang === 'bn' ? 'কোম্পানি পে-রোল' : 'Company Payroll',
                  head: lang === 'bn' ? 'স্টাফদের মাসিক মোট বেতন বিল (গ্রস)' : 'Staff Monthly Payroll Bill (Gross)',
                  count: (staff || []).length,
                  total: monthlyStaffSalaryOut,
                  badgeColor: 'bg-purple-100 text-purple-800 border-purple-300',
                };
              }

              // 2. Petty cash categories
              monthlyPettyList.forEach((e) => {
                const head = getPettyKhatName(e.category);
                const key = `petty_${head}`;
                if (!khatMap[key]) {
                  khatMap[key] = {
                    scope: lang === 'bn' ? 'অফিস পেটি ক্যাশ' : 'Office Petty Cash',
                    head,
                    count: 0,
                    total: 0,
                    badgeColor: 'bg-amber-100 text-amber-900 border-amber-300',
                  };
                }
                khatMap[key].count += 1;
                khatMap[key].total += Number(e.amount || 0);
              });

              // 3. Car expenses
              monthlyCarList.forEach((c) => {
                const head = getCarKhatName(c.category);
                const key = `car_${head}`;
                if (!khatMap[key]) {
                  khatMap[key] = {
                    scope: lang === 'bn' ? 'গাড়ি ও পরিবহন' : 'Car & Transport',
                    head,
                    count: 0,
                    total: 0,
                    badgeColor: 'bg-sky-100 text-sky-900 border-sky-300',
                  };
                }
                khatMap[key].count += 1;
                khatMap[key].total += Number(c.amount || 0);
              });

              const khatList = Object.entries(khatMap)
                .map(([id, item]) => ({
                  id,
                  scope: item.scope,
                  head: item.head,
                  count: item.count,
                  total: item.total,
                  badgeColor: item.badgeColor,
                  pct: grandTotalCost > 0 ? (item.total / grandTotalCost) * 100 : 0,
                }))
                .sort((a, b) => b.total - a.total);

              return (
                <div className="space-y-4">
                  {/* Executive Header Banner */}
                  <div className="p-3.5 bg-gradient-to-r from-purple-950 via-indigo-950 to-slate-950 text-white rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs border border-purple-500/60 shadow-lg">
                    <div>
                      <span className="font-black uppercase tracking-wider text-purple-300 text-sm sm:text-base block drop-shadow-xs">
                        {lang === 'bn' ? 'মাসভিত্তিক সর্বমোট কোম্পানির পরিচালন খরচ বিবরণী' : 'Monthly Consolidated Company Expense Statement'}
                      </span>
                      <p className="text-[11px] text-purple-200 mt-0.5">
                        {lang === 'bn' ? `হিসাবের মাস: ${formatMonthDisplay(selMonth)}` : `Accounting Month: ${formatMonthDisplay(selMonth)}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-xs font-bold bg-purple-700/80 text-white px-3 py-1 rounded-xl border border-purple-400 shadow-xs">
                        {lang === 'bn' ? 'সর্বমোট খরচ:' : 'Total Cost:'} {formatCurrency(grandTotalCost, lang)}
                      </span>
                    </div>
                  </div>

                  {/* 4 KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-2xl border border-amber-200 bg-amber-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-amber-900 font-extrabold block">{lang === 'bn' ? 'অফিস পেটি ক্যাশ খরচ' : 'Office Petty Cash'}</span>
                      <div className="text-base font-black font-mono text-amber-950 mt-0.5">{formatCurrency(monthlyPettyCashOut, lang)}</div>
                      <span className="text-[9px] text-amber-700 font-bold">{pettyPct}% {lang === 'bn' ? 'অনুপাত' : 'share'}</span>
                    </div>
                    <div className="p-3 rounded-2xl border border-sky-200 bg-sky-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-sky-900 font-extrabold block">{lang === 'bn' ? 'গাড়ি ও পরিবহন খরচ' : 'Car & Transport'}</span>
                      <div className="text-base font-black font-mono text-sky-950 mt-0.5">{formatCurrency(monthlyCarOut, lang)}</div>
                      <span className="text-[9px] text-sky-700 font-bold">{carPct}% {lang === 'bn' ? 'অনুপাত' : 'share'}</span>
                    </div>
                    <div className="p-3 rounded-2xl border border-purple-200 bg-purple-50/80 text-xs shadow-2xs">
                      <span className="text-[10px] text-purple-900 font-extrabold block">{lang === 'bn' ? 'স্টাফ মাসিক বেতন বিল' : 'Staff Monthly Payroll'}</span>
                      <div className="text-base font-black font-mono text-purple-950 mt-0.5">{formatCurrency(monthlyStaffSalaryOut, lang)}</div>
                      <span className="text-[9px] text-purple-700 font-bold">{staffPct}% {lang === 'bn' ? 'অনুপাত' : 'share'}</span>
                    </div>
                    <div className="p-3 rounded-2xl border border-rose-300 bg-rose-50/90 text-xs shadow-2xs ring-1 ring-rose-300">
                      <span className="text-[10px] text-rose-950 font-black block">{lang === 'bn' ? 'সর্বমোট মাসিক পরিচালন খরচ' : 'Grand Total Cost'}</span>
                      <div className="text-base font-black font-mono text-rose-950 mt-0.5">{formatCurrency(grandTotalCost, lang)}</div>
                      <span className="text-[9px] text-rose-700 font-bold">100%</span>
                    </div>
                  </div>

                  {/* Section 1: Consolidated Khat/Category Breakdown Table */}
                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <h4 className="font-black text-xs text-slate-900 flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-purple-900 text-white text-[10px] font-black uppercase">
                          {lang === 'bn' ? 'খাতভিত্তিক সারসংক্ষেপ' : 'By Category'}
                        </span>
                        <span>{lang === 'bn' ? 'মাসিক সকল পরিচালন খরচের খাতভিত্তিক তালিকা ও অনুপাত:' : 'Monthly Consolidated Operating Expenses by Head:'}</span>
                      </h4>
                      <span className="text-[11px] font-mono text-slate-600 font-bold">
                        {lang === 'bn' ? `মোট খরচের খাত: ${khatList.length} টি` : `Total Expense Heads: ${khatList.length}`}
                      </span>
                    </div>
                    <table className="w-full text-left border-collapse border border-slate-300 text-xs print-compact">
                      <thead>
                        <tr className="bg-slate-900 text-white text-[11px] font-bold">
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-8">#</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-36">{lang === 'bn' ? 'খরচের বিভাগ' : 'Expense Scope'}</th>
                          <th className="py-2 px-2 border-r border-slate-700">{lang === 'bn' ? 'খরচের খাত / হেড' : 'Expense Category / Head'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-center w-28">{lang === 'bn' ? 'ভাউচার / সংখ্যা' : 'Voucher / Count'}</th>
                          <th className="py-2 px-2 border-r border-slate-700 text-right w-36">{lang === 'bn' ? 'মোট খরচ ৳' : 'Total Amount ৳'}</th>
                          <th className="py-2 px-2 text-right w-24">{lang === 'bn' ? 'অনুপাত (%)' : '% Share'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {khatList.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-4 text-center text-slate-400">
                              {lang === 'bn' ? 'এই মাসে কোনো খরচের রেকর্ড পাওয়া যায়নি' : 'No expense records found for this month'}
                            </td>
                          </tr>
                        ) : (
                          khatList.map((khat, idx) => (
                            <tr key={khat.id} className="border-b border-slate-200 hover:bg-slate-50/60">
                              <td className="py-1.5 px-2 text-center border-r border-slate-200 font-mono text-slate-500">{idx + 1}</td>
                              <td className="py-1.5 px-2 text-center border-r border-slate-200">
                                <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${khat.badgeColor}`}>
                                  {khat.scope}
                                </span>
                              </td>
                              <td className="py-1.5 px-2 border-r border-slate-200 font-black text-slate-900">
                                {khat.head}
                              </td>
                              <td className="py-1.5 px-2 text-center border-r border-slate-200 font-mono font-bold text-slate-700">
                                {khat.count} {lang === 'bn' ? 'টি' : ''}
                              </td>
                              <td className="py-1.5 px-2 text-right border-r border-slate-200 font-mono font-bold text-slate-950">
                                {formatCurrency(khat.total, lang)}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono font-black text-purple-900">
                                {khat.pct.toFixed(1)}%
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 text-slate-950 font-black text-xs border-t-2 border-slate-400">
                          <td colSpan={3} className="py-2 px-2 text-right border-r border-slate-300 uppercase font-black">
                            {lang === 'bn' ? 'সর্বমোট মাসিক পরিচালন খরচ:' : 'Grand Total Operating Cost:'}
                          </td>
                          <td className="py-2 px-2 text-center border-r border-slate-300 font-mono font-black text-slate-800">
                            {khatList.reduce((s, k) => s + k.count, 0)} {lang === 'bn' ? 'টি' : ''}
                          </td>
                          <td className="py-2 px-2 text-right border-r border-slate-300 font-mono text-sm font-black text-rose-950">
                            {formatCurrency(grandTotalCost, lang)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-black text-purple-950">
                            100%
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* 1-Page Signatures */}
        <div className="mt-14 pt-4 border-t border-slate-300 grid grid-cols-3 text-center text-xs text-slate-700">
          <div>
            <div className="border-t border-slate-400 w-32 mx-auto pt-1 font-semibold">
              {t.preparedBy}
            </div>
          </div>
          <div>
            <div className="border-t border-slate-400 w-32 mx-auto pt-1 font-semibold">
              {lang === 'bn' ? 'অডিট অফিসার' : 'Audit Officer'}
            </div>
          </div>
          <div>
            <div className="border-t border-slate-400 w-32 mx-auto pt-1 font-semibold">
              {t.companySealSignature}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
