import { describe, expect, test } from 'bun:test';
import { computeMonthlyAverageAnalysis, listMonthsBetween } from './monthlyAverageCost';
import type { CarExpense, PettyCashExpense, Staff, AttendanceRecord } from '../types';

describe('monthlyAverageCost', () => {
  test('listMonthsBetween enumerates inclusive calendar months', () => {
    expect(listMonthsBetween('2026-05', '2026-11')).toEqual([
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
    ]);
  });

  test('estimates missing months since 01-05-2026 from last 2 recorded months and computes accurate monthly average', () => {
    const expenses: PettyCashExpense[] = [
      { id: 'p1', date: '2026-10-10', category: 'tea_snacks', type: 'out', title: 'Tea', amount: 40000 },
      { id: 'p2', date: '2026-11-12', category: 'tea_snacks', type: 'out', title: 'Tea', amount: 50000 },
    ];
    const carExpenses: CarExpense[] = [
      { id: 'c1', date: '2026-10-15', category: 'fuel', title: 'Fuel', amount: 20000 },
      { id: 'c2', date: '2026-11-15', category: 'fuel', title: 'Fuel', amount: 30000 },
    ];
    const staff: Staff[] = [];
    const attendance: AttendanceRecord[] = [];

    const analysis = computeMonthlyAverageAnalysis({
      expenses,
      carExpenses,
      staff,
      attendance,
      todayStr: '2026-12-02',
      lang: 'bn',
      configOverride: {
        companyStartDate: '2026-05-01',
      },
    });

    expect(analysis.startMonth).toBe('2026-05');
    expect(analysis.endMonth).toBe('2026-11');
    expect(analysis.refMonths).toEqual(['2026-10', '2026-11']);
    expect(analysis.totalMonthsCount).toBe(7);
    expect(analysis.actualMonthsCount).toBe(2);
    expect(analysis.estimatedMonthsCount).toBe(5);
    // Ref monthly avg: Petty 45,000 + Car 25,000 = 70,000
    expect(analysis.refAvgTotal).toBe(70000);
    // 5 estimated months * 70,000 + 60,000 + 80,000 = 490,000
    expect(analysis.estimatedGrandTotal).toBe(350000);
    expect(analysis.actualGrandTotal).toBe(140000);
    expect(analysis.cumulativeGrandTotal).toBe(490000);
    expect(analysis.avgMonthlyGrandTotal).toBe(70000);
    expect(analysis.avgMonthlyPetty).toBe(45000);
    expect(analysis.avgMonthlyCar).toBe(25000);
  });

  test('applies custom estimation scale % on estimated earlier months', () => {
    const expenses: PettyCashExpense[] = [
      { id: 'p1', date: '2026-10-10', category: 'rent', type: 'out', title: 'Rent', amount: 100000 },
      { id: 'p2', date: '2026-11-10', category: 'rent', type: 'out', title: 'Rent', amount: 100000 },
    ];
    const analysis = computeMonthlyAverageAnalysis({
      expenses,
      carExpenses: [],
      staff: [],
      attendance: [],
      todayStr: '2026-12-02',
      lang: 'en',
      configOverride: {
        companyStartDate: '2026-05-01',
        estimationScalePct: 80,
      },
    });

    // 5 estimated months @ 80,000 = 400,000; 2 actual months @ 100,000 = 200,000 -> total 600,000 / 7 = 85,714
    expect(analysis.estimatedGrandTotal).toBe(400000);
    expect(analysis.actualGrandTotal).toBe(200000);
    expect(analysis.cumulativeGrandTotal).toBe(600000);
    expect(analysis.avgMonthlyGrandTotal).toBe(85714);
  });

  test('supports per-month custom manual amounts via monthlyOverrides', () => {
    const expenses: PettyCashExpense[] = [
      { id: 'p1', date: '2026-10-10', category: 'rent', type: 'out', title: 'Rent', amount: 100000 },
      { id: 'p2', date: '2026-11-10', category: 'rent', type: 'out', title: 'Rent', amount: 100000 },
    ];
    const analysis = computeMonthlyAverageAnalysis({
      expenses,
      carExpenses: [],
      staff: [],
      attendance: [],
      todayStr: '2026-12-02',
      lang: 'bn',
      configOverride: {
        companyStartDate: '2026-05-01',
        monthlyOverrides: {
          '2026-05': { petty: 50000, car: 10000, staffCost: 20000 },
          '2026-06': { petty: 60000 },
        },
      },
    });

    const may = analysis.monthRows.find((r) => r.month === '2026-05')!;
    const jun = analysis.monthRows.find((r) => r.month === '2026-06')!;
    expect(may.hasManualOverride).toBe(true);
    expect(may.total).toBe(80000);
    expect(jun.petty).toBe(60000);
    // Remaining 3 auto months (Jul, Aug, Sep) = 3 * 100,000 = 300,000
    // Actual Oct + Nov = 200,000
    // May = 80,000, Jun = 60,000
    // Cumulative = 640,000 -> Avg = round(640,000 / 7) = 91,429
    expect(analysis.cumulativeGrandTotal).toBe(640000);
    expect(analysis.avgMonthlyGrandTotal).toBe(91429);
  });
});
