import { migrate, type StoredState } from './schema';

const KEY = 'branchoff';

/** The subset of chrome.storage.StorageArea we use; lets tests inject a fake. */
export interface StorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export class StorageError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
  }
}

export async function loadState(area: StorageArea = chrome.storage.local): Promise<StoredState> {
  try {
    return migrate((await area.get(KEY))[KEY]);
  } catch (e) {
    throw new StorageError('Could not read BranchOff data. Nothing was changed.', e);
  }
}

export async function saveState(state: StoredState, area: StorageArea = chrome.storage.local): Promise<void> {
  try {
    await area.set({ [KEY]: state });
  } catch (e) {
    // Quota or write failure: surface it, the caller keeps its in-memory state.
    throw new StorageError('Could not save BranchOff data. Your changes were not stored.', e);
  }
}

/**
 * Read-modify-write under a cross-context lock. The side panel and the background
 * worker both write branches; without the lock one could overwrite the other's change.
 */
export async function updateState(
  update: (s: StoredState) => StoredState,
  area: StorageArea = chrome.storage.local,
): Promise<StoredState> {
  const run = async () => {
    const next = update(await loadState(area));
    await saveState(next, area);
    return next;
  };
  return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('branchoff-storage', run) : run();
}
