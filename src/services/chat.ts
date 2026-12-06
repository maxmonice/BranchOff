import type { StoredState } from '../storage/schema';
import type { Branch, ChatLink, Message, Role, SyncState } from '../types/domain';
import { conversationIdOf, conversationUrlOf } from '../utils/url';
import { getBranch } from './branches';
import { MESSAGE_MARKER, composeContext, composeSeed } from './seed';

/** Pure operations for the ChatGPT side-chat link. Callers persist the result. */

export interface SnapMsg {
  role: Role;
  text: string;
  /** Markdown rendering of the message, display only; matching always uses `text`. */
  md?: string;
}

export const MAX_MD = 60_000;

export const MAX_SNAPSHOT_MESSAGES = 500;
export const MAX_SNAPSHOT_TEXT = 40_000;

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Letters and digits only: survives quote/dash styling and whitespace differences between typed and rendered text. */
const core = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 40);

/** The user's own words inside a message that starts with this branch's hidden context, else undefined. */
function visibleOf(text: string, hidden?: string): string | undefined {
  if (!hidden || core(text) !== core(hidden)) return undefined;
  const at = text.lastIndexOf(MESSAGE_MARKER);
  return at < 0 ? undefined : text.slice(at + MESSAGE_MARKER.length).trim() || undefined;
}

/** A pending outbox message whose page copy was already stored as a separate synced message is the same message: merge them. */
function healDuplicates(messages: Message[]): Message[] {
  const out = [...messages];
  for (const p of messages) {
    if (p.synced || !p.delivery || p.role !== 'user' || core(p.text).length < 20) continue;
    const i = out.findIndex((m) => m.synced && m.role === 'user' && core(m.text) === core(p.text));
    if (i < 0) continue;
    out[i] = { ...out[i]!, shown: out[i]!.shown ?? p.shown };
    out.splice(out.indexOf(p), 1);
  }
  return out;
}

/** Validates a snapshot sent by the page (untrusted): shape, sizes, empty messages. */
export function sanitizeSnapshot(raw: unknown): SnapMsg[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.slice(-MAX_SNAPSHOT_MESSAGES).flatMap((m): SnapMsg[] => {
    const role = (m as SnapMsg | null)?.role;
    const text = (m as SnapMsg | null)?.text;
    if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string' || !text.trim()) return [];
    const md = (m as SnapMsg).md;
    return [{ role, text: text.trim().slice(0, MAX_SNAPSHOT_TEXT), ...(role === 'assistant' && typeof md === 'string' && md.trim() ? { md: md.trim().slice(0, MAX_MD) } : {}) }];
  });
}

/**
 * Reconciles a page snapshot into a branch's messages without creating duplicates.
 * - A snapshot message equal (role + normalised text) to a stored synced message is that message.
 *   Matching consumes stored messages one by one, so repeated identical texts stay in order.
 * - A reply that is a longer version of the last unmatched stored assistant message is that
 *   message finishing its streaming, so its text is updated in place.
 * - Anything else is new and is inserted at its position in the page order.
 * Messages missing from the snapshot (page virtualisation, partial loads) are never removed,
 * and notes typed in BranchOff (not `synced`) are never touched.
 */
export function mergeSnapshot(
  messages: Message[],
  snap: SnapMsg[],
  now: number,
  newId: () => string,
  hidden?: string,
): { messages: Message[]; added: number; updated: number } {
  messages = healDuplicates(messages);
  const used = new Set<number>();
  const matchIdx: number[] = [];
  const grown = new Map<number, string>(); // stored index -> new text
  const mdOf = new Map<number, string>(); // stored index -> new display markdown

  snap.forEach((s, i) => {
    const key = norm(s.text);
    const hit = messages.findIndex((m, k) => m.synced && !used.has(k) && m.role === s.role && norm(m.text) === key);
    if (hit >= 0) { used.add(hit); matchIdx[i] = hit; if (s.md && messages[hit]!.md !== s.md) mdOf.set(hit, s.md); return; }
    matchIdx[i] = -1;
  });

  // Streaming growth: only the last stored synced assistant message, only if still unmatched.
  const lastAssistant = messages.reduce((acc, m, k) => (m.synced && m.role === 'assistant' ? k : acc), -1);
  snap.forEach((s, i) => {
    if (matchIdx[i] !== -1 || s.role !== 'assistant' || lastAssistant < 0 || used.has(lastAssistant)) return;
    const prior = norm(messages[lastAssistant]!.text);
    if (prior && norm(s.text).startsWith(prior) && norm(s.text).length > prior.length) {
      used.add(lastAssistant);
      matchIdx[i] = lastAssistant;
      grown.set(lastAssistant, s.text);
      if (s.md) mdOf.set(lastAssistant, s.md);
    }
  });

  // Outbox adoption: a message sent from BranchOff that now shows up on the page IS that page
  // message. Mark it synced instead of adding a duplicate. Prefix fallback covers small text
  // differences between what was typed and what ChatGPT renders.
  const adopted = new Set<number>();
  snap.forEach((s, i) => {
    if (matchIdx[i] !== -1 || s.role !== 'user') return;
    const key = norm(s.text);
    const pending = (m: Message, k: number) => !m.synced && !!m.delivery && m.role === 'user' && !used.has(k);
    let k = messages.findIndex((m, idx) => pending(m, idx) && norm(m.text) === key);
    if (k < 0 && core(s.text).length >= 20) k = messages.findIndex((m, idx) => pending(m, idx) && core(m.text) === core(s.text));
    if (k >= 0) { used.add(k); matchIdx[i] = k; adopted.add(k); }
  });

  // Insert new messages after the previous matched one (or before the next, or at the end).
  const after = new Map<number, Message[]>();
  let added = 0;
  snap.forEach((s, i) => {
    if (matchIdx[i]! >= 0) return;
    let k = -2;
    for (let j = i - 1; j >= 0 && k === -2; j--) if (matchIdx[j]! >= 0) k = matchIdx[j]!;
    if (k === -2) {
      const next = matchIdx.findIndex((idx, j) => j > i && idx >= 0);
      k = next >= 0 ? matchIdx[next]! - 1 : messages.length - 1;
    }
    const list = after.get(k) ?? [];
    const shown = s.role === 'user' ? visibleOf(s.text, hidden) : undefined;
    list.push({ id: newId(), role: s.role, text: s.text, createdAt: now, synced: true, ...(s.md ? { md: s.md } : {}), ...(shown ? { shown } : {}) });
    after.set(k, list);
    added++;
  });

  const out: Message[] = [...(after.get(-1) ?? [])];
  messages.forEach((m, k) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { delivery: _d, error: _e, ...rest } = m;
    const base = adopted.has(k) ? { ...rest, synced: true as const } : grown.has(k) ? { ...m, text: grown.get(k)! } : m;
    out.push(mdOf.has(k) ? { ...base, md: mdOf.get(k)! } : base);
    out.push(...(after.get(k) ?? []));
  });
  return { messages: out, added, updated: new Set([...grown.keys(), ...adopted, ...mdOf.keys()]).size };
}

export function branchByChatUrl(state: StoredState, url: string): Branch | undefined {
  return Object.values(state.branches).find((b) => b.chat?.url === url);
}

export class ChatError extends Error {}

/** Start (or resume) a branch's ChatGPT session: keeps a known URL, marks it connecting. */
export function startChat(state: StoredState, branchId: string, now: number): StoredState {
  const b = getBranch(state, branchId);
  const chat: ChatLink = {
    url: b.chat?.url ?? null,
    chatId: b.chat?.chatId ?? null,
    tabId: null,
    connection: 'connecting',
    state: 'syncing',
    lastSyncAt: b.chat?.lastSyncAt ?? null,
  };
  return put(state, { ...b, source: 'chatgpt-tab', chat, updatedAt: now });
}

const put = (state: StoredState, b: Branch): StoredState => ({ ...state, branches: { ...state.branches, [b.id]: b } });

/** Patch a branch's chat link. No-op (same state object) when nothing changes, so no needless writes. */
export function patchChat(state: StoredState, branchId: string, patch: Partial<ChatLink>): StoredState {
  const b = state.branches[branchId];
  if (!b?.chat) return state;
  const next = { ...b.chat, ...patch };
  if ((Object.keys(patch) as (keyof ChatLink)[]).every((k) => b.chat![k] === next[k])) return state;
  return put(state, { ...b, chat: next });
}

export function setChatState(state: StoredState, branchId: string, next: SyncState, reason: string | undefined, now: number): StoredState {
  const b = state.branches[branchId];
  if (!b?.chat || (b.chat.state === next && b.chat.reason === reason)) return state;
  return put(state, { ...b, chat: { ...b.chat, state: next, reason }, updatedAt: next === 'syncing' ? b.updatedAt : now });
}

/**
 * Apply a page snapshot to the branch bound to that tab, and only that branch.
 * Refuses when the page's conversation is not this branch's conversation.
 * The snapshot is only reported as synced because this function returns the persisted result.
 */
export function applySnapshot(
  state: StoredState,
  branchId: string,
  pageUrl: string,
  snap: SnapMsg[],
  now: number,
  newId: () => string,
): { state: StoredState; added: number; updated: number } {
  const b = getBranch(state, branchId);
  const url = conversationUrlOf(pageUrl);
  if (!url) throw new ChatError('This page is not a ChatGPT conversation yet.');
  if (b.chat?.url && b.chat.url !== url) throw new ChatError('This tab is showing a different conversation than the branch’s side chat.');
  const owner = branchByChatUrl(state, url);
  if (owner && owner.id !== b.id) throw new ChatError(`This conversation already belongs to the branch “${owner.name}”.`);
  if (url === b.conversationUrl) throw new ChatError('The main conversation cannot be used as a branch’s side chat.');

  const merged = mergeSnapshot(b.messages, snap, now, newId, b.hiddenContext);
  const chat: ChatLink = {
    ...(b.chat ?? { lastSyncAt: null, state: 'synced' }),
    url,
    chatId: conversationIdOf(url),
    connection: 'connected',
    state: 'synced',
    reason: undefined,
    generating: false,
    preview: undefined,
    needsUser: false,
    lastSyncAt: now,
  };
  const next: Branch = { ...b, source: 'chatgpt-tab', messages: merged.messages, chat, updatedAt: merged.added + merged.updated > 0 ? now : b.updatedAt };
  return { state: put(state, next), added: merged.added, updated: merged.updated };
}

/** No tab is connected (tab closed, browser restarted). History is kept; tab ids are forgotten. */
export function markIdle(state: StoredState, onlyBranchId?: string): StoredState {
  const branches = Object.fromEntries(
    Object.entries(state.branches).map(([id, b]) => {
      if (!b.chat || (onlyBranchId && id !== onlyBranchId)) return [id, b];
      const live = b.chat.state === 'synced' || b.chat.state === 'syncing';
      return [id, { ...b, chat: { ...b.chat, tabId: null, connection: 'disconnected' as const, generating: false, preview: undefined, state: live ? ('idle' as SyncState) : b.chat.state } }];
    }),
  );
  return { ...state, branches };
}

/* ---------------- outbox: messages the user sent from BranchOff ---------------- */

/** An unconfirmed send older than this is treated as failed (the worker may have been stopped mid-send). */
export const SEND_TIMEOUT_MS = 2 * 60_000;

/** Add a user message to the outbox, saved locally before anything is sent. */
export function queueMessage(state: StoredState, branchId: string, msg: { id: string; text: string; shown?: string }, now: number): StoredState {
  const text = msg.text.trim();
  if (!text) throw new ChatError('Message is empty.');
  const b = getBranch(state, branchId);
  if (!b.chat) throw new ChatError('This branch has no ChatGPT session.');
  const shown = msg.shown?.trim();
  const m: Message = { id: msg.id, role: 'user', text, createdAt: now, delivery: 'sending', ...(shown ? { shown } : {}) };
  return put(state, { ...b, messages: [...b.messages, m], updatedAt: now });
}

export function setDelivery(
  state: StoredState,
  branchId: string,
  messageId: string,
  delivery: 'sending' | 'sent' | 'failed',
  error: string | undefined,
  now: number,
): StoredState {
  const b = state.branches[branchId];
  const m = b?.messages.find((x) => x.id === messageId);
  if (!b || !m || m.synced) return state; // already captured from the page: nothing to change
  return put(state, { ...b, messages: b.messages.map((x) => (x.id === messageId ? { ...x, delivery, error } : x)), updatedAt: now });
}

/** Unconfirmed sends become failed (never resent automatically; the user retries, with a check first). */
export function failUnconfirmed(state: StoredState, reason: string, onlyBranchId?: string): StoredState {
  const branches = Object.fromEntries(
    Object.entries(state.branches).map(([id, b]) => [
      id,
      (!onlyBranchId || id === onlyBranchId) && b.messages.some((m) => m.delivery === 'sending')
        ? { ...b, messages: b.messages.map((m) => (m.delivery === 'sending' ? { ...m, delivery: 'failed' as const, error: reason } : m)) }
        : b,
    ]),
  );
  return { ...state, branches };
}

/** What the UI should show for a message's delivery, treating a long-unconfirmed send as failed. */
export function deliveryOf(m: Message, now: number): 'sending' | 'sent' | 'failed' | undefined {
  if (m.synced || !m.delivery) return undefined;
  return m.delivery === 'sending' && now - m.createdAt > SEND_TIMEOUT_MS ? 'failed' : m.delivery;
}

/**
 * The session is gone (tab closed or browser restarted). Unconfirmed sends become failed, tab ids are
 * forgotten and an interrupted reply is flagged. Captured history is untouched.
 */
export function dropSession(state: StoredState, reason: string, now: number, onlyBranchId?: string): StoredState {
  let s = state;
  for (const id of Object.keys(state.branches)) {
    if (onlyBranchId && id !== onlyBranchId) continue;
    const interrupted = s.branches[id]!.chat?.generating;
    s = markIdle(failUnconfirmed(s, reason, id), id);
    if (interrupted) s = setChatState(s, id, 'attention', 'The reply was interrupted. Reconnect to continue; everything captured so far is kept.', now);
  }
  return s;
}

/**
 * Begin a branch's own ChatGPT conversation. Returns the exact text to submit (hidden context + the user's
 * message) while the branch records the context and the visible message separately. Only the message is shown.
 */
export function startSession(state: StoredState, branchId: string, msg: { id: string; message: string }, now: number): { state: StoredState; text: string } {
  const message = msg.message.trim();
  if (!message) throw new ChatError('Write a message to send to ChatGPT.');
  const b = getBranch(state, branchId);
  if (b.chat?.url || b.chat?.chatId) throw new ChatError('This branch already has its own ChatGPT conversation.');
  const text = composeSeed(b, message);
  const queued = queueMessage(startChat(state, branchId, now), branchId, { id: msg.id, text, shown: message }, now);
  const next = queued.branches[branchId]!;
  return { state: put(queued, { ...next, hiddenContext: composeContext(b), visibleInitialMessage: message }), text };
}
