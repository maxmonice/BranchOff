import { describe, expect, it } from 'vitest';
import { CURRENT_VERSION, SchemaError, migrate } from './schema';
import { StorageError, loadState, saveState, type StorageArea } from './store';

const fakeArea = (initial: Record<string, unknown> = {}, failSet = false): StorageArea => {
  const data = { ...initial };
  return {
    get: async (k) => ({ [k]: data[k] }),
    set: async (items) => {
      if (failSet) throw new Error('QUOTA_BYTES exceeded');
      Object.assign(data, items);
    },
  };
};

describe('migrate', () => {
  it('returns an empty current-version state for no data', () => {
    expect(migrate(undefined)).toEqual({ version: CURRENT_VERSION, branches: {} });
  });

  it('upgrades unversioned array data to keyed branches', () => {
    const out = migrate({ branches: [{ id: 'a', name: 'A' }] });
    expect(out.version).toBe(CURRENT_VERSION);
    expect(Object.keys(out.branches)).toEqual(['a']);
  });

  it('upgrades v1 branches by adding a null chat link and keeping everything else', () => {
    const out = migrate({ version: 1, branches: { a: { id: 'a', name: 'A', messages: [{ id: 'm', text: 'hi' }] } } });
    expect(out.version).toBe(CURRENT_VERSION);
    expect(out.branches.a).toMatchObject({ name: 'A', chat: null, messages: [{ id: 'm', text: 'hi' }] });
  });

  it('leaves current data untouched', () => {
    const state = { version: CURRENT_VERSION, branches: {} };
    expect(migrate(state)).toEqual(state);
  });

  it('refuses data from a newer version', () => {
    expect(() => migrate({ version: CURRENT_VERSION + 1, branches: {} })).toThrow(SchemaError);
  });
});

describe('store', () => {
  it('round-trips state', async () => {
    const area = fakeArea();
    const state = { version: CURRENT_VERSION, branches: {} };
    await saveState(state, area);
    expect(await loadState(area)).toEqual(state);
  });

  it('wraps write failures in StorageError', async () => {
    await expect(saveState({ version: CURRENT_VERSION, branches: {} }, fakeArea({}, true))).rejects.toBeInstanceOf(
      StorageError,
    );
  });

  it('wraps newer-version data in StorageError on load', async () => {
    const area = fakeArea({ branchoff: { version: 99, branches: {} } });
    await expect(loadState(area)).rejects.toBeInstanceOf(StorageError);
  });
});
