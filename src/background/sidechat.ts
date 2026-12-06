import { applySnapshot, branchByChatUrl, dropSession, markIdle, patchChat, sanitizeSnapshot, setChatState, setDelivery, startChat, startSession, queueMessage } from '../services/chat';
import { loadState, updateState } from '../storage/store';
import type {
  Binding, CaptureRequest, DeleteBranchRequest, HelloReply, HelloRequest, LinkTabRequest, OpenChatRequest, PingReply, PingRequest, Reply,
  SeedResultRequest, SendPromptRequest, SendRequest, ShowTabRequest, SnapshotRequest, StatusRequest, SyncNowRequest, SyncStateRequest,
} from '../types/messages';
import { cancelDeletion, runDeletion, removeLocally, type DeletionDeps } from '../services/deletion';
import { conversationUrlOf } from '../utils/url';
import { clearSeed, getBinding, removeBinding, setBinding, tabForBranch } from './bindings';

/** Background handlers for the ChatGPT side-chat flow. */

const NEW_CHAT_URL = 'https://chatgpt.com/';
const fail = (e: unknown): Reply => ({ ok: false, error: e instanceof Error ? e.message : String(e) });
const uid = () => crypto.randomUUID();

/** Which branch (if any) a tab belongs to: its stored binding if still valid, else by conversation URL. */
export async function resolveBinding(tabId: number, url: string): Promise<Binding | null> {
  const state = await loadState();
  const page = conversationUrlOf(url);
  const bound = await getBinding(tabId);
  if (bound) {
    const b = state.branches[bound.branchId];
    // A tab that moved to another conversation no longer belongs to the branch.
    if (b && (!b.chat?.url || b.chat.url === page || !page)) return bound;
    await removeBinding(tabId);
  }
  const owner = page ? branchByChatUrl(state, page) : undefined;
  if (!owner) return null;
  const binding: Binding = { branchId: owner.id, branchName: owner.name };
  await setBinding(tabId, binding);
  return binding;
}

export async function onHello(tabId: number, req: HelloRequest): Promise<HelloReply> {
  let binding = await resolveBinding(tabId, req.url);
  if (!binding) {
    // The tab may have loaded before open-chat finished writing its binding.
    await new Promise((r) => setTimeout(r, 400));
    binding = await resolveBinding(tabId, req.url);
  }
  if (binding) {
    await updateState((s) => setChatState(s, binding!.branchId, 'syncing', undefined, Date.now()));
  }
  return { ok: true, binding };
}

export async function onSnapshot(tabId: number, req: SnapshotRequest): Promise<Reply> {
  const binding = await getBinding(tabId);
  const snap = sanitizeSnapshot(req.messages);
  if (!binding || !snap) return { ok: false, error: 'Not bound to a branch.' };
  try {
    await updateState((s) => applySnapshot(s, binding.branchId, req.url, snap, Date.now(), uid).state);
    return { ok: true };
  } catch (e) {
    await updateState((s) => setChatState(s, binding.branchId, 'attention', (e as Error).message, Date.now())).catch(() => {});
    return fail(e);
  }
}

export async function onSyncState(tabId: number, req: SyncStateRequest): Promise<Reply> {
  const binding = await getBinding(tabId);
  if (!binding) return { ok: false };
  await updateState((s) => patchChat(setChatState(s, binding.branchId, req.state, req.reason, Date.now()), binding.branchId, req.needsUser === undefined ? {} : { needsUser: req.needsUser }));
  return { ok: true };
}

export async function onSeedResult(tabId: number, req: SeedResultRequest): Promise<Reply> {
  const binding = await getBinding(tabId);
  if (!binding) return { ok: false };
  await clearSeed(tabId);
  const now = Date.now();
  await updateState((s) => {
    if (binding.messageId) s = setDelivery(s, binding.branchId, binding.messageId, req.ok && req.sent ? 'sent' : req.ok ? 'sending' : 'failed', req.error, now);
    return req.ok ? s : setChatState(s, binding.branchId, 'attention', req.error ?? 'The starter message was not sent. Use Retry.', now);
  });
  return { ok: true };
}

export async function onStatus(tabId: number, req: StatusRequest): Promise<Reply> {
  const binding = await getBinding(tabId);
  if (!binding) return { ok: false };
  await updateState((s) =>
    patchChat(s, binding.branchId, {
      generating: req.generating,
      preview: req.generating ? req.preview?.slice(-8000) : undefined,
      ...(req.needsUser === undefined ? {} : { needsUser: req.needsUser }),
    }),
  );
  return { ok: true };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ping = (tabId: number) => chrome.tabs.sendMessage(tabId, { type: 'branchoff/ping' } satisfies PingRequest).then((r) => r as PingReply, () => undefined);
const CONNECT_TIMEOUT_MS = 45_000;

/**
 * Make sure the branch has a live ChatGPT tab that answers and has its message box, without taking focus.
 * Tab ids are never trusted: a missing/discarded tab is reloaded, or the stored conversation URL is reopened.
 */
export async function ensureSession(branchId: string): Promise<number> {
  const branch = (await loadState()).branches[branchId];
  if (!branch) throw new Error('That branch no longer exists.');
  let tabId = await tabForBranch(branchId);
  if (tabId !== undefined && !(await chrome.tabs.get(tabId).catch(() => undefined))) {
    await removeBinding(tabId);
    tabId = undefined;
  }
  if (tabId !== undefined) {
    const p = await ping(tabId);
    if (p?.ok && p.bound && p.ready) return tabId;
    if (!p?.ok) await chrome.tabs.reload(tabId); // discarded or stale content script
  } else {
    const tab = await chrome.tabs.create({ url: branch.chat?.url ?? NEW_CHAT_URL, active: false });
    if (tab.id === undefined) throw new Error('Could not open a background tab.');
    tabId = tab.id;
    await setBinding(tabId, { branchId, branchName: branch.name });
  }
  const id = tabId;
  await updateState((s) => patchChat(s, branchId, { tabId: id, connection: 'connecting' }));
  for (const end = Date.now() + CONNECT_TIMEOUT_MS; Date.now() < end; await sleep(700)) {
    const p = await ping(id);
    if (p?.ok && !p.bound) await chrome.tabs.sendMessage(id, { type: 'branchoff/bind', binding: { branchId, branchName: branch.name } }).catch(() => {});
    if (p?.ok && p.bound && p.ready) {
      await updateState((s) => patchChat(s, branchId, { tabId: id, connection: 'connected' }));
      return id;
    }
  }
  await updateState((s) => patchChat(setChatState(s, branchId, 'attention', 'ChatGPT did not become ready. It may need you to sign in. Use “Show ChatGPT tab”.', Date.now()), branchId, { connection: 'disconnected', needsUser: true }));
  throw new Error('ChatGPT did not become ready. It may need you to sign in or complete a check.');
}

/** Start the branch's session (sending the starter once) or reconnect it. Never takes focus. */
export async function onOpenChat(req: OpenChatRequest): Promise<Reply> {
  try {
    const before = (await loadState()).branches[req.branchId];
    if (!before) return { ok: false, error: 'That branch no longer exists.' };
    if (before.chat?.url) {
      await updateState((s) => startChat(s, req.branchId, Date.now()));
      await ensureSession(req.branchId);
      return { ok: true };
    }
    if (!req.message?.trim()) return { ok: false, error: 'Write a message to send to ChatGPT.' };
    const messageId = uid();
    const now = Date.now();
    // Always a brand-new tab (never reuse one); the page verifies it is a genuinely fresh conversation before sending.
    let starter = '';
    const state = await updateState((s) => {
      const r = startSession(s, req.branchId, { id: messageId, message: req.message! }, now);
      starter = r.text;
      return r.state;
    });
    const branch = state.branches[req.branchId]!;
    const tab = await chrome.tabs.create({ url: NEW_CHAT_URL, active: false });
    if (tab.id === undefined) return { ok: false, error: 'Could not open a background tab.' };
    await setBinding(tab.id, { branchId: branch.id, branchName: branch.name, seed: starter, messageId });
    await updateState((s) => patchChat(s, branch.id, { tabId: tab.id! }));
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Send a message from BranchOff to this branch's own session. A retry first checks the page for it. */
export const onSend = async (req: SendRequest): Promise<Reply> =>
  await navigator.locks.request(`branchoff-send-${req.branchId}`, async () => await doSend(req));

async function doSend(req: SendRequest): Promise<Reply> {
  const { branchId } = req;
  if ((await loadState()).branches[branchId]?.deletion) return { ok: false, error: 'This branch is being deleted.' };
  let id = req.messageId;
  try {
    if (!id) {
      id = uid();
      const mid = id;
      await updateState((s) => queueMessage(s, branchId, { id: mid, text: req.text ?? '' }, Date.now()));
    } else {
      const mid = id;
      await updateState((s) => setDelivery(s, branchId, mid, 'sending', undefined, Date.now()));
    }
    const tabId = await ensureSession(branchId);
    const find = async () => (await loadState()).branches[branchId]?.messages.find((m) => m.id === id);
    if (req.messageId) {
      // It may have been delivered after all: read the page before sending anything again.
      await chrome.tabs.sendMessage(tabId, { type: 'branchoff/capture' } satisfies CaptureRequest).catch(() => {});
      const m = await find();
      if (!m || m.synced) return { ok: true };
    }
    const m = (await find())!;
    const r = (await chrome.tabs.sendMessage(tabId, { type: 'branchoff/send-prompt', text: m.text } satisfies SendPromptRequest)) as Reply | undefined;
    const ok = !!r?.ok;
    const mid = id;
    await updateState((s) => setDelivery(s, branchId, mid, ok ? 'sent' : 'failed', ok ? undefined : r?.error ?? 'The ChatGPT tab did not respond.', Date.now()));
    return ok ? { ok: true } : { ok: false, error: r?.error ?? 'The ChatGPT tab did not respond.' };
  } catch (e) {
    const mid = id;
    if (mid) await updateState((s) => setDelivery(s, branchId, mid, 'failed', (e as Error).message, Date.now())).catch(() => {});
    return fail(e);
  }
}

const deletionDeps: DeletionDeps = {
  load: loadState,
  update: (fn) => updateState(fn),
  async checkGone(branchId, target) {
    // Load the stored conversation URL in the branch's tab (opening one in the background if needed).
    const branch = (await loadState()).branches[branchId];
    let tabId = await tabForBranch(branchId);
    if (tabId !== undefined && !(await chrome.tabs.get(tabId).catch(() => undefined))) { await removeBinding(tabId); tabId = undefined; }
    if (tabId === undefined) {
      const tab = await chrome.tabs.create({ url: target.url, active: false });
      if (tab.id === undefined) return 'unknown';
      tabId = tab.id;
      await setBinding(tabId, { branchId, branchName: branch?.name ?? '' });
    } else {
      await chrome.tabs.update(tabId, { url: target.url });
    }
    await sleep(800);
    for (let i = 0; i < 40; i++) { if ((await chrome.tabs.get(tabId)).status === 'complete') break; await sleep(500); }
    await sleep(2000); // ChatGPT redirects after it has loaded
    const u = (await chrome.tabs.get(tabId)).url ?? '';
    if (conversationUrlOf(u) === target.url) return 'exists';
    try {
      const url = new URL(u);
      // A valid conversation URL that ChatGPT sends to a non-conversation page of its own: it is gone.
      return url.hostname === 'chatgpt.com' && !/\/(auth|login)/.test(url.pathname) && !/\/c\/[\w-]+/.test(url.pathname) ? 'gone' : 'unknown';
    } catch {
      return 'unknown';
    }
  },
  async showTab(branchId) {
    await onShowTab({ type: 'branchoff/show-tab', branchId });
  },
  async closeTab(branchId) {
    const tabId = await tabForBranch(branchId);
    if (tabId === undefined) return;
    await removeBinding(tabId);
    await chrome.tabs.remove(tabId).catch(() => {}); // closing a tab never deletes a conversation; deletion is separate
  },
};

/** Delete flow: the user deletes each conversation in ChatGPT; BranchOff verifies, then removes local data. Safe to repeat. */
export const onDeleteBranch = async (req: DeleteBranchRequest): Promise<Reply & { awaiting?: { id: string; name: string } }> =>
  await navigator.locks.request('branchoff-delete', async () => {
    try {
      if (req.localOnly) { await removeLocally(deletionDeps, req.branchId); return { ok: true }; }
      if (req.cancel) { await cancelDeletion(deletionDeps, req.branchId); return { ok: true }; }
      const r = await runDeletion(deletionDeps, req.branchId);
      return r.awaiting ? { ok: true, awaiting: r.awaiting } : r;
    } catch (e) {
      return fail(e);
    }
  });

/** Bring the branch's ChatGPT tab forward (the only time focus moves, and only because the user asked). */
export async function onShowTab(req: ShowTabRequest): Promise<Reply> {
  try {
    const tabId = (await tabForBranch(req.branchId)) ?? (await ensureSession(req.branchId).catch(() => tabForBranch(req.branchId)));
    if (tabId === undefined) return { ok: false, error: 'No ChatGPT tab for this branch.' };
    const tab = await chrome.tabs.update(tabId, { active: true });
    if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Manual recovery: bind the active ChatGPT conversation tab to a branch and capture it now. */
export async function onLinkTab(req: LinkTabRequest): Promise<Reply> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const page = conversationUrlOf(tab?.url);
  if (tab?.id === undefined || !page) return { ok: false, error: 'Open the side chat conversation in the active tab first.' };
  try {
    const state = await loadState();
    const branch = state.branches[req.branchId];
    if (!branch) return { ok: false, error: 'That branch no longer exists.' };
    if (page === branch.conversationUrl) return { ok: false, error: 'That is the main conversation, not the side chat.' };
    const owner = branchByChatUrl(state, page);
    if (owner && owner.id !== branch.id) return { ok: false, error: `That conversation already belongs to “${owner.name}”.` };
    await updateState((s) => startChat(s, branch.id, Date.now()));
    const binding: Binding = { branchId: branch.id, branchName: branch.name };
    await setBinding(tab.id, binding);
    await updateState((st) => patchChat(st, branch.id, { tabId: tab.id }));
    await chrome.tabs.sendMessage(tab.id, { type: 'branchoff/bind', binding });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function onSyncNow(req: SyncNowRequest): Promise<Reply> {
  const tabId = await tabForBranch(req.branchId);
  if (tabId === undefined) return { ok: false, error: 'No open side chat tab. Open it, or link the current tab.' };
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'branchoff/capture' });
    return { ok: true };
  } catch {
    await removeBinding(tabId);
    await updateState((s) => markIdle(s, req.branchId));
    return { ok: false, error: 'Could not reach that tab. Reload it, or link the current tab.' };
  }
}

/** A tab closed: forget its binding, fail unconfirmed sends and flag an interrupted reply. History stays. */
export async function onTabRemoved(tabId: number): Promise<void> {
  const b = await removeBinding(tabId);
  if (b) await updateState((s) => dropSession(s, 'The ChatGPT tab closed before delivery was confirmed.', Date.now(), b.branchId));
}

/** Browser started: no tab is connected to anything yet. */
export async function onStartup(): Promise<void> {
  await updateState((s) => dropSession(s, 'The browser restarted before delivery was confirmed.', Date.now()));
}
