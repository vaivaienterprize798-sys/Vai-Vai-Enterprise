import { describe, expect, it, mock } from 'bun:test';
import type { AttendanceRecord, Staff } from '../types';

mock.module('./storage', () => ({
  storageService: {
    getWorkerDamagePenaltyForMonth: () => 0,
    getStaffPaymentStatus: () => 'Unpaid',
  },
}));

const { computeStaffPayroll } = await import('./payrollCalc');

const makeStaff = (overrides: Partial<Staff> = {}): Staff => ({
  id: 'stf-1',
  name: 'Test Staff',
  category: 'processing',
  designation: 'Worker',
  phone: '01700000000',
  joiningDate: '2026-01-01',
  baseSalary: 13000,
  otRatePerHour: 60,
  status: 'active',
  ...overrides,
});

const makeRecords = (
  staffId: string,
  month: string,
  presentCount: number,
  absentCount: number,
  category: 'processing' | 'office' = 'processing'
): AttendanceRecord[] => {
  const list: AttendanceRecord[] = [];
  let day = 1;
  for (let i = 0; i < absentCount; i++, day++) {
    const d = `${month}-${String(day).padStart(2, '0')}`;
    list.push({
      id: `att-${staffId}-${d}`,
      staffId,
      staffName: 'Test Staff',
      category,
      date: d,
      status: 'absent',
      inTime: '',
      outTime: '',
      lateMinutes: 0,
      otHours: 0,
      otAmount: 0,
      advanceDeduction: 0,
    });
  }
  for (let i = 0; i < presentCount; i++, day++) {
    const d = `${month}-${String(day).padStart(2, '0')}`;
    list.push({
      id: `att-${staffId}-${d}`,
      staffId,
      staffName: 'Test Staff',
      category,
      date: d,
      status: 'present',
      inTime: '09:00',
      outTime: '19:00',
      lateMinutes: 0,
      otHours: 0,
      otAmount: 0,
      advanceDeduction: 0,
    });
  }
  // Reverse order to verify sorting
  return list.reverse();
};

describe('computeStaffPayroll absent days & date sorting', () => {
  it('counts 3 absent days (not 2) when 27 working days are logged for processing staff', () => {
    const stf = makeStaff({ id: 'stf-ratna', baseSalary: 13000 });
    const recs = makeRecords('stf-ratna', '2026-12', 24, 3, 'processing');
    const pc = computeStaffPayroll(stf, recs, '2026-12');

    expect(pc.absentDays).toBe(3);
    expect(pc.absentDeduction).toBe(Math.round((3 * 13000) / 26)); // 1500
    expect(pc.earnedBase).toBe(11500);
    expect(pc.netPayable).toBe(11500);
    // Date-wise ascending serial
    expect(pc.records[0].date).toBe('2026-12-01');
    expect(pc.records[pc.records.length - 1].date).toBe('2026-12-27');
  });

  it('counts 7 absent days (not 6) when 27 working days are logged for processing staff', () => {
    const stf = makeStaff({ id: 'stf-fahmida', baseSalary: 13000 });
    const recs = makeRecords('stf-fahmida', '2026-12', 20, 7, 'processing');
    const pc = computeStaffPayroll(stf, recs, '2026-12');

    expect(pc.absentDays).toBe(7);
    expect(pc.absentDeduction).toBe(Math.round((7 * 13000) / 26)); // 3500
    expect(pc.earnedBase).toBe(9500);
    expect(pc.netPayable).toBe(9500);
  });

  it('counts 1 absent day (not 0) when 26 present + 1 absent in a 27-day month', () => {
    const stf = makeStaff({ id: 'stf-sonia', baseSalary: 13000 });
    const recs = makeRecords('stf-sonia', '2026-12', 26, 1, 'processing');
    const pc = computeStaffPayroll(stf, recs, '2026-12');

    expect(pc.absentDays).toBe(1);
    expect(pc.absentDeduction).toBe(500);
    expect(pc.netPayable).toBe(12500);
  });

  it('still deducts missing unlogged days below the 26-day base', () => {
    const stf = makeStaff({ id: 'stf-reshana', baseSalary: 13000 });
    const recs = makeRecords('stf-reshana', '2026-12', 9, 16, 'processing');
    const pc = computeStaffPayroll(stf, recs, '2026-12');

    expect(pc.absentDays).toBe(17); // 16 explicit absent + 1 missing working day below 26
    expect(pc.absentDeduction).toBe(8500);
    expect(pc.netPayable).toBe(4500);
  });

  it('counts 3 absent days (not 2) for office staff in a 31-day month', () => {
    const stf = makeStaff({ id: 'stf-office', category: 'office', baseSalary: 15000 });
    const recs = makeRecords('stf-office', '2026-12', 28, 3, 'office');
    const pc = computeStaffPayroll(stf, recs, '2026-12');

    expect(pc.absentDays).toBe(3);
    expect(pc.absentDeduction).toBe(1500);
    expect(pc.netPayable).toBe(13500);
  });
});
