import { sanitizeDraft } from '../services/context';
import { DRAFT_KEY, type OpenBranchRequest, type Reply } from '../types/messages';
import { watchSidePanel } from './panel';
import { onDeleteBranch, onHello, onLinkTab, onOpenChat, onSeedResult, onSend, onShowTab, onSnapshot, onStartup, onStatus, onSyncNow, onSyncState, onTabRemoved } from './sidechat';

// Clicking the toolbar icon opens the side panel.
chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
chrome.runtime.onStartup.addListener(() => void onStartup());
watchSidePanel();
chrome.tabs.onRemoved.addListener((tabId) => void onTabRemoved(tabId));

type Msg = { type?: string } & Record<string, unknown>;

// Single router. Only our own extension (content scripts and the side panel) may talk to it.
chrome.runtime.onMessage.addListener((msg: Msg, sender, sendResponse: (r: unknown) => void) => {
  if (sender.id !== chrome.runtime.id || typeof msg?.type !== 'string') return;
  const tabId = sender.tab?.id; // set for content scripts, undefined for the side panel

  // Content script: "open the side panel with this draft". sidePanel.open() must be called
  // synchronously inside the handler to keep the user-gesture permission.
  if (msg.type === 'branchoff/open-branch' && tabId !== undefined) {
    const draft = sanitizeDraft((msg as Partial<OpenBranchRequest>).draft);
    if (!draft) return void sendResponse({ ok: false, error: 'Invalid selection.' } satisfies Reply);
    const opened = chrome.sidePanel.open({ tabId });
    const saved = chrome.storage.session.set({ [DRAFT_KEY]: draft });
    Promise.all([opened, saved]).then(
      () => sendResponse({ ok: true }),
      (e: Error) => sendResponse({ ok: false, error: e.message }),
    );
    return true;
  }

  const run = (p: Promise<unknown>) => {
    p.then(sendResponse, (e: Error) => sendResponse({ ok: false, error: e.message }));
    return true; // async response
  };

  // Content script (bound ChatGPT tab) messages.
  if (tabId !== undefined) {
    switch (msg.type) {
      case 'branchoff/hello': return run(onHello(tabId, msg as never));
      case 'branchoff/snapshot': return run(onSnapshot(tabId, msg as never));
      case 'branchoff/sync-state': return run(onSyncState(tabId, msg as never));
      case 'branchoff/seed-result': return run(onSeedResult(tabId, msg as never));
      case 'branchoff/status': return run(onStatus(tabId, msg as never));
    }
    return;
  }

  // Side panel messages.
  switch (msg.type) {
    case 'branchoff/open-chat': return run(onOpenChat(msg as never));
    case 'branchoff/sync-now': return run(onSyncNow(msg as never));
    case 'branchoff/link-tab': return run(onLinkTab(msg as never));
    case 'branchoff/delete-branch': return run(onDeleteBranch(msg as never));
    case 'branchoff/send': return run(onSend(msg as never));
    case 'branchoff/show-tab': return run(onShowTab(msg as never));
  }
});
