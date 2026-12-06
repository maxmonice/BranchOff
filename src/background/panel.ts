import { KEY, loadSettings } from '../settings/store';

/**
 * Where the side panel is available. The panel is registered globally (manifest `side_panel.default_path`), so
 * "ChatGPT only" is done with the Side Panel API's own switch: the global default is turned off and each tab
 * that is on chatgpt.com gets a tab-specific "enabled". A disabled panel closes by itself and the toolbar icon
 * cannot open it. Tab-specific options do not follow a tab to a new page, so every navigation is re-evaluated.
 */
const PATH = 'sidepanel.html';

export const isChatGpt = (url: string | undefined): boolean => {
  try { return new URL(url ?? '').hostname === 'chatgpt.com'; } catch { return false; }
};

/** Pure rule: may the panel be used on this tab? */
export const panelAllowed = (everywhere: boolean, url: string | undefined) => everywhere || isChatGpt(url);

async function applyToTab(tab: chrome.tabs.Tab, everywhere: boolean): Promise<void> {
  if (tab.id === undefined) return;
  const enabled = panelAllowed(everywhere, tab.url);
  await chrome.sidePanel.setOptions({ tabId: tab.id, path: PATH, enabled });
  void chrome.action.setTitle({ tabId: tab.id, title: enabled ? 'BranchOff' : 'BranchOff only works on ChatGPT (change this in Settings, General)' });
}

/** Re-applies the setting to the default and to every open tab. Safe to run repeatedly. */
export async function applyEverywhere(): Promise<void> {
  const { panelEverywhere } = await loadSettings();
  await chrome.sidePanel.setOptions({ path: PATH, enabled: panelEverywhere });
  for (const tab of await chrome.tabs.query({})) await applyToTab(tab, panelEverywhere).catch(() => {});
}

export function watchSidePanel(): void {
  const run = () => void applyEverywhere().catch(() => {});
  chrome.runtime.onInstalled.addListener(run);
  chrome.runtime.onStartup.addListener(run);
  run(); // the service worker can be started by any event; the options are not guaranteed to survive its restarts
  chrome.storage.onChanged.addListener((c, area) => area === 'local' && KEY in c && run());

  const one = async (tabId: number) => {
    const [tab, s] = await Promise.all([chrome.tabs.get(tabId), loadSettings()]);
    await applyToTab(tab, s.panelEverywhere);
  };
  chrome.tabs.onActivated.addListener(({ tabId }) => void one(tabId).catch(() => {}));
  chrome.tabs.onUpdated.addListener((tabId, info) => (info.url || info.status === 'loading') && void one(tabId).catch(() => {}));
  chrome.tabs.onCreated.addListener((tab) => tab.id !== undefined && void one(tab.id).catch(() => {}));
}
