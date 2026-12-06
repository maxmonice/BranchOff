import { sanitizeDraft } from '../services/context';
import { DRAFT_KEY, type OpenBranchRequest, type Reply } from '../types/messages';

// Clicking the toolbar icon opens the side panel.
chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

// Content script -> "open the panel with this draft". sidePanel.open() must be
// called synchronously inside the handler to keep the user-gesture permission.
chrome.runtime.onMessage.addListener((msg: Partial<OpenBranchRequest>, sender, sendResponse: (r: Reply) => void) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'branchoff/open-branch' || sender.tab?.id === undefined) return;
  const draft = sanitizeDraft(msg.draft);
  if (!draft) {
    sendResponse({ ok: false, error: 'Invalid selection.' });
    return;
  }
  const opened = chrome.sidePanel.open({ tabId: sender.tab.id });
  const saved = chrome.storage.session.set({ [DRAFT_KEY]: draft });
  Promise.all([opened, saved]).then(
    () => sendResponse({ ok: true }),
    (e: Error) => sendResponse({ ok: false, error: e.message }),
  );
  return true; // async response
});
