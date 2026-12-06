import type { Binding } from '../types/messages';

/**
 * Which ChatGPT tab belongs to which branch. Kept in session storage so it survives the
 * service worker being stopped, and is cleared when the browser closes (tabs are gone then).
 */
const KEY = 'branchoff:tabs';

type Table = Record<string, Binding>;

const read = async (): Promise<Table> => ((await chrome.storage.session.get(KEY))[KEY] as Table | undefined) ?? {};

export async function getBinding(tabId: number): Promise<Binding | undefined> {
  return (await read())[tabId];
}

export async function setBinding(tabId: number, binding: Binding): Promise<void> {
  await chrome.storage.session.set({ [KEY]: { ...(await read()), [tabId]: binding } });
}

export async function clearSeed(tabId: number): Promise<void> {
  const table = await read();
  const b = table[tabId];
  if (b?.seed !== undefined) await chrome.storage.session.set({ [KEY]: { ...table, [tabId]: { branchId: b.branchId, branchName: b.branchName } } });
}

export async function removeBinding(tabId: number): Promise<Binding | undefined> {
  const table = await read();
  const b = table[tabId];
  if (b) {
    delete table[tabId];
    await chrome.storage.session.set({ [KEY]: table });
  }
  return b;
}

/** The tab bound to a branch, if any (the most recently bound one wins). */
export async function tabForBranch(branchId: string): Promise<number | undefined> {
  const entries = Object.entries(await read()).filter(([, b]) => b.branchId === branchId);
  const last = entries[entries.length - 1];
  return last ? Number(last[0]) : undefined;
}
