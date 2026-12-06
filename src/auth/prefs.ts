/** Device-local account preferences. `sync` is the user's consent for what may leave this device. */
export type SyncConsent = 'off' | 'structure' | 'content';

const KEY = 'branchoff:prefs';
export interface Prefs { sync: SyncConsent }
export const DEFAULT_PREFS: Prefs = { sync: 'off' }; // nothing is uploaded until the user chooses

export async function loadPrefs(): Promise<Prefs> {
  const raw = (await chrome.storage.local.get(KEY))[KEY] as Partial<Prefs> | undefined;
  return { sync: raw?.sync === 'structure' || raw?.sync === 'content' ? raw.sync : 'off' };
}
export const savePrefs = (p: Prefs) => chrome.storage.local.set({ [KEY]: p });

export const CONSENT_COPY: Record<SyncConsent, { title: string; body: string }> = {
  off: { title: 'This device only', body: 'Nothing leaves your browser.' },
  structure: { title: 'Branches only', body: 'Names, descriptions, structure and ChatGPT links. No message text.' },
  content: { title: 'Branches and messages', body: 'Also message text and the context captured from your conversations.' },
};
