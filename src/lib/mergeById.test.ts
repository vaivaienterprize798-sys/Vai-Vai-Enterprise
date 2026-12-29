import { describe, it, expect, mock } from 'bun:test';

const mem: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => (k in mem ? mem[k] : null),
  setItem: (k: string, v: string) => { mem[k] = String(v); },
  removeItem: (k: string) => { delete mem[k]; },
};

const noopAsync = async () => {};
const noop = () => {};
mock.module('./firebase', () => ({
  cloudDbService: {
    saveDocument: noopAsync,
    deleteDocument: noopAsync,
    saveCompany: noopAsync,
    incrementStockQuantity: noopAsync,
    reorderStockSortOrders: noopAsync,
    getCollectionDocs: async () => [],
    subscribeToCollection: () => noop,
    onAuthChanged: () => noop,
  },
  auth: { currentUser: null },
  db: {},
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
  },
  handleFirestoreError: (err: unknown) => { throw err; },
  ensureCloudAccess: async () => false,
  withTimeout: <T>(p: Promise<T>) => p,
  queuePendingWrites: noop,
  flushPendingWrites: noopAsync,
  clearPendingIncrement: noop,
  clearPendingWrite: noop,
}));

describe('cloud download never removes restored local data', () => {
  it('keeps local-only records and takes cloud version for the same id', async () => {
    const { mergeById } = await import('./storage');
    const local = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }];
    const cloud = [{ id: 'a', v: 2 }];
    const out = mergeById(local, cloud);
    expect(out).toHaveLength(2);
    expect(out.find((r: any) => r.id === 'a').v).toBe(2);
    expect(out.find((r: any) => r.id === 'b').v).toBe(1);
  });
});
