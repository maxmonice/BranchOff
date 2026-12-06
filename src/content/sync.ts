import { toMarkdown } from './markdown';
import type { SnapMsg } from '../services/chat';
import { conversationUrlOf } from '../utils/url';
import type {
  Binding, HelloReply, HelloRequest, PingReply, Reply, SeedResultRequest, SnapshotRequest, StatusRequest, SyncStateRequest,
} from '../types/messages';
import { sendPrompt } from './prompt';
import { findComposer, findMessages, isGenerating } from './selectors';

/**
 * Side-chat sync for a ChatGPT tab that belongs to a branch.
 * 1. Asks the background "which branch am I?" and (for a brand-new chat the user explicitly started)
 *    sends the starter message once through ChatGPT's own UI.
 * 2. Watches the page; when messages change and settle it sends a snapshot, which the
 *    background reconciles into that branch only (deduplicated).
 * 3. Tells the background when it cannot read the page, instead of failing silently.
 * Tabs that belong to no branch do nothing.
 */

const SETTLE_MS = 1500; // wait for streaming replies to stop changing
const STARTUP_GRACE_MS = 8000; // don't call an empty page "broken" while it is still loading
const PREVIEW_MS = 600; // throttle for the streaming indicator
const PREVIEW_CHARS = 4000;
const LOGIN_AFTER_MS = 12_000; // no message box by then: probably a login/verification page

let binding: Binding | null = null;
let observer: MutationObserver | null = null;
let timer: number | undefined;
let lastSignature = '';
let lastKey = '';
let seeded = false;
let flaggedBroken = false;
let flaggedLogin = false;
let generating = false;
let lastPreviewAt = 0;
let lastPreview = '';
let lockHeld = false;
const startedAt = Date.now();

let orphaned = false;
let urlTimer: number | undefined;

/** The extension was reloaded or updated: this old script can no longer talk to it, so it stops quietly. */
function retire() {
  orphaned = true;
  observer?.disconnect();
  clearTimeout(timer);
  clearInterval(urlTimer);
  binding = null;
}

// chrome.runtime throws synchronously (not just rejects) once the extension context is invalidated.
const send = async <T extends Reply>(msg: object): Promise<T | undefined> => {
  if (orphaned) return undefined;
  try {
    if (!chrome.runtime?.id) throw new Error('orphaned');
    return (await chrome.runtime.sendMessage(msg)) as T;
  } catch {
    if (!chrome.runtime?.id) retire();
    return undefined;
  }
};

/** Messages currently on the page. Strict: never guesses roles. */
function readPage(): SnapMsg[] {
  return findMessages(document, { guessRoles: false })
    .map((m) => {
      const text = ((m.el as HTMLElement).innerText ?? m.el.textContent ?? '').trim();
      // Display-only Markdown; a failure here must never stop a capture.
      let md: string | undefined;
      if (m.role === 'assistant') { try { md = toMarkdown(m.el) || undefined; } catch { /* plain text is still stored */ } }
      return { role: m.role, text, ...(md ? { md } : {}) };
    })
    .filter((m) => m.text);
}

async function capture(force = false): Promise<Reply> {
  if (!binding) return { ok: false, error: 'This tab is not linked to a branch.' };
  if (generating) return { ok: true }; // never store a half-written reply; the end of generation captures it
  const key = conversationUrlOf(location.href);
  const messages = readPage();

  if (messages.length === 0) {
    if (!findComposer() && Date.now() - startedAt > LOGIN_AFTER_MS && !flaggedLogin) {
      flaggedLogin = true;
      await send({
        type: 'branchoff/sync-state', state: 'attention', needsUser: true,
        reason: 'ChatGPT may need you to sign in or complete a check in its tab. Use “Show ChatGPT tab”.',
      } satisfies SyncStateRequest);
      return { ok: false, error: 'ChatGPT is waiting for you.' };
    }
    const settled = Date.now() - startedAt > STARTUP_GRACE_MS;
    if (key && settled && !flaggedBroken && !flaggedLogin) {
      flaggedBroken = true;
      const msg: SyncStateRequest = {
        type: 'branchoff/sync-state', state: 'attention',
        reason: 'BranchOff cannot read messages on this ChatGPT page; its layout may have changed. Your saved history is safe. Use Sync now after reloading, or add messages manually.',
      };
      await send(msg);
    }
    return { ok: false, error: 'No messages found on this page.' };
  }
  flaggedBroken = false;

  const signature = JSON.stringify(messages);
  if (!force && signature === lastSignature && key === lastKey) return { ok: true };
  if (!key) return { ok: true }; // new-chat page with nothing sent yet

  const req: SnapshotRequest = { type: 'branchoff/snapshot', url: location.href, messages };
  const reply = await send<Reply>(req);
  if (reply?.ok) { lastSignature = signature; lastKey = key; }
  return reply ?? { ok: false, error: 'BranchOff was reloaded. Refresh this tab.' };
}

function schedule(delay = SETTLE_MS) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void capture(), delay);
}

/** The reply being written, as Markdown when possible. Long replies keep their tail, cut at a paragraph break so no block starts mid-way. */
const lastAssistantText = () => {
  const a = readPage().filter((m) => m.role === 'assistant');
  const last = a[a.length - 1];
  const t = last?.md ?? last?.text ?? '';
  if (t.length <= PREVIEW_CHARS) return t;
  const tail = t.slice(-PREVIEW_CHARS);
  const cut = tail.indexOf('\n\n');
  return cut >= 0 ? tail.slice(cut + 2) : tail;
};

function pushStatus(extra: Partial<StatusRequest> = {}) {
  const preview = generating ? lastAssistantText() : undefined;
  lastPreview = preview ?? '';
  lastPreviewAt = Date.now();
  void send({ type: 'branchoff/status', generating, preview, ...extra } satisfies StatusRequest);
}

function onMutation() {
  if (!binding) return;
  if (flaggedLogin && findComposer()) {
    flaggedLogin = false;
    pushStatus({ needsUser: false });
    void send({ type: 'branchoff/sync-state', state: 'syncing', needsUser: false } satisfies SyncStateRequest);
  }
  const now = isGenerating();
  if (now !== generating) {
    generating = now;
    pushStatus();
    // Reply finished: capture right away (DOM callback, not a timer, so it works in a background tab).
    if (!now) { clearTimeout(timer); void capture(true); return; }
  } else if (generating && Date.now() - lastPreviewAt > PREVIEW_MS && lastAssistantText() !== lastPreview) {
    pushStatus();
  }
  // While generating nothing is stored; the finished reply is captured when generation ends.
  if (generating) clearTimeout(timer);
  else schedule();
}

/** Send the starter message once, only on an empty brand-new chat, and report the outcome. */
async function sendStarter(text: string) {
  if (seeded) return;
  seeded = true;
  const done = (ok: boolean, sent = false, error?: string) => void send({ type: 'branchoff/seed-result', ok, sent, error } satisfies SeedResultRequest);
  if (conversationUrlOf(location.href)) return done(true); // already a conversation: never send into it again
  for (let waited = 0; waited < 20_000; waited += 300) {
    if (findComposer()) {
      // A new branch must start in a genuinely fresh conversation: nothing on the page, signed in, empty box.
      if (document.querySelector('[data-testid="login-button"], a[href*="/auth/login"]'))
        return done(false, false, 'You are not signed in to ChatGPT. Use “Show ChatGPT tab”, sign in, then Retry.');
      if (readPage().length > 0) return done(false, false, 'The new ChatGPT tab was not a fresh conversation, so nothing was sent.');
      const r = await sendPrompt(text);
      return done(r.ok, r.ok, r.error);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  done(false, false, 'ChatGPT’s message box did not appear. It may need you to sign in or complete a check.');
}

/** A page holding a Web Lock is less likely to be frozen by Chrome while hidden (not guaranteed). */
function holdKeepalive() {
  if (lockHeld || !navigator.locks) return;
  lockHeld = true;
  void navigator.locks.request('branchoff-keepalive', () => new Promise<void>(() => {}));
}

function applyBinding(next: Binding | null) {
  binding = next;
  lastSignature = '';
  flaggedBroken = false;
  observer?.disconnect();
  observer = null;
  if (!next) return;
  observer = new MutationObserver(onMutation);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  if (next.seed) void sendStarter(next.seed);
  holdKeepalive();
  schedule(600);
  // A page that never changes after loading must still be checked once it has had time to render.
  setTimeout(() => { if (binding === next) void capture(); }, STARTUP_GRACE_MS + 500);
}

async function hello() {
  const req: HelloRequest = { type: 'branchoff/hello', url: location.href };
  const reply = await send<HelloReply>(req);
  applyBinding(reply?.binding ?? null);
}

export function initSync() {
  lastKey = conversationUrlOf(location.href) ?? '';
  void hello();

  chrome.runtime.onMessage.addListener((msg: { type?: string; binding?: Binding }, sender, sendResponse: (r: Reply | PingReply) => void) => {
    if (sender.id !== chrome.runtime.id) return;
    if (msg?.type === 'branchoff/bind' && msg.binding) {
      applyBinding(msg.binding);
      sendResponse({ ok: true });
    } else if (msg?.type === 'branchoff/capture') {
      void capture(true).then(sendResponse);
      return true;
    } else if (msg?.type === 'branchoff/ping') {
      sendResponse({ ok: true, bound: binding !== null, ready: findComposer() !== null, generating: isGenerating() } satisfies PingReply);
    } else if (msg?.type === 'branchoff/send-prompt' && typeof (msg as { text?: unknown }).text === 'string') {
      if (!binding) return void sendResponse({ ok: false, error: 'This tab is not linked to a branch.' });
      void sendPrompt((msg as { text: string }).text).then(sendResponse);
      return true;
    }
  });

  // ChatGPT is a single-page app: a new chat becomes /c/<id>, and the user may switch chats.
  urlTimer = window.setInterval(() => {
    if (!chrome.runtime?.id) return retire();
    const key = conversationUrlOf(location.href) ?? '';
    if (key !== lastKey) { lastKey = key; void hello(); }
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && binding) schedule(200); });
}
