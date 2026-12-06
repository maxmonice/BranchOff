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
