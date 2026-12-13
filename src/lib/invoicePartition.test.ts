import { describe, expect, it } from 'bun:test';
import { isPaymentVoucher, resolveInvoiceType } from './invoiceUtils';
import seedData from '../seed-data.json';
import type { Invoice } from '../types';

describe('invoice type resolution & payment/product partitioning', () => {
  it('resolves explicit invoice types and recovers from invoiceNo prefixes', () => {
    expect(resolveInvoiceType({ type: 'processing', invoiceNo: 'VVT-PROC-001' })).toBe('processing');
    expect(resolveInvoiceType({ type: 'dokan', invoiceNo: 'RSR-DOK-005' })).toBe('dokan');
    expect(resolveInvoiceType({ type: 'commercial', invoiceNo: 'RSR-COM-002' })).toBe('commercial');
    expect(resolveInvoiceType({ type: 'general', invoiceNo: 'VVT-PROC-009' })).toBe('processing');
    expect(resolveInvoiceType({ type: 'general', invoiceNo: 'RSR-DOK-012' })).toBe('dokan');
    expect(resolveInvoiceType({ type: 'general', invoiceNo: 'RSR-COM-003' })).toBe('commercial');
    expect(resolveInvoiceType({ type: 'general', invoiceNo: 'RSR-PUR-001' })).toBe('general');
  });

  it('cleanly separates product invoices from payment vouchers in seed data', () => {
    const invoices = (seedData as { invoices: Invoice[] }).invoices;
    const products = invoices.filter((inv) => !isPaymentVoucher(inv));
    const payments = invoices.filter((inv) => isPaymentVoucher(inv));

    expect(products.length).toBe(18);
    expect(payments.length).toBe(41);
    expect(products.length + payments.length).toBe(invoices.length);
    expect(products.some((p) => resolveInvoiceType(p) === 'dokan')).toBe(true);
    expect(products.some((p) => resolveInvoiceType(p) === 'processing')).toBe(true);
    expect(products.some((p) => resolveInvoiceType(p) === 'general')).toBe(true);
  });
});
