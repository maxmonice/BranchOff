import type { StoredState } from '../storage/schema';
import type { Branch } from '../types/domain';
import { conversationIdOf, conversationUrlOf } from '../utils/url';
import { deleteBranch, subtreeIds } from './branches';

/**
 * Deleting a branch deletes its own ChatGPT conversation first (through ChatGPT's normal page UI), and only
 * then its local data. The local branch is kept, marked, until remote cleanup is confirmed, so a failure is
 * visible and retryable instead of leaving an orphaned conversation.
 */

export type Target = { ok: true; url: string; chatId: string } | { ok: false; reason: string };

/** The one conversation that may be deleted for this branch, or why it must not be. Any doubt refuses. */
export function deletionTarget(state: StoredState, branchId: string, doomed: ReadonlySet<string>): Target {
  const b = state.branches[branchId];
  const chat = b?.chat;
  if (!b || !chat?.url) return { ok: false, reason: 'no conversation is recorded for this branch' };
  const url = conversationUrlOf(chat.url);
  const id = conversationIdOf(chat.url);
  if (!url || !id || url !== chat.url) return { ok: false, reason: 'the recorded conversation URL is not a plain ChatGPT conversation' };
  if (chat.chatId && chat.chatId !== id) return { ok: false, reason: 'the recorded conversation id does not match its URL' };
  if (url === b.conversationUrl || url === b.anchor.conversationUrl) return { ok: false, reason: 'that is the original parent conversation' };
  for (const o of Object.values(state.branches)) {
    if (o.id === branchId) continue;
    if (o.chat?.url === url) return { ok: false, reason: `the same conversation is also recorded for “${o.name}”` };
    if (!doomed.has(o.id) && (o.conversationUrl === url || o.anchor.conversationUrl === url)) return { ok: false, reason: 'another branch is based on that conversation' };
  }
  return { ok: true, url, chatId: id };
}

/** Branches that deleting `branchId` removes: itself and its nested branches, nothing else. */
export const doomedIds = (state: StoredState, branchId: string): string[] => subtreeIds(state, branchId);

/** How many ChatGPT conversations deleting this branch will try to delete (for the confirmation text). */
export function remoteCount(state: StoredState, branchId: string): number {
  return doomedIds(state, branchId).filter((id) => state.branches[id]?.chat?.url).length;
}

const mark = (state: StoredState, ids: string[], patch: Branch['deletion'] | null): StoredState => ({
  ...state,
  branches: Object.fromEntries(
    Object.entries(state.branches).map(([id, b]) => {
      if (!ids.includes(id)) return [id, b];
      const { deletion: _old, ...rest } = b;
      return [id, patch ? { ...rest, deletion: { ...b.deletion, ...patch } } : rest];
    }),
  ),
});

export interface DeletionDeps {
  load(): Promise<StoredState>;
  update(fn: (s: StoredState) => StoredState): Promise<StoredState>;
  /**
   * Open the stored conversation in the branch's tab and see whether ChatGPT still has it:
   * 'exists' (the conversation opened), 'gone' (ChatGPT redirected away from a valid conversation URL),
   * 'unknown' (could not tell, e.g. a login page).
   */
  checkGone(branchId: string, target: { url: string; chatId: string }): Promise<'exists' | 'gone' | 'unknown'>;
  /** Bring the branch's ChatGPT tab to the front so the user can delete the conversation themselves. */
  showTab(branchId: string): Promise<void>;
  closeTab(branchId: string): Promise<void>;
}

export interface DeletionResult {
  ok: boolean;
  error?: string;
  /** The user must delete this branch's conversation in ChatGPT, then verify. */
  awaiting?: { id: string; name: string };
}

/**
 * BranchOff never clicks ChatGPT's Delete itself: the user does that in ChatGPT. This (re)checks each
 * conversation, shows the first one still present, and removes local data only once every conversation is
 * confirmed gone. Safe to call repeatedly (it is the "verify" step too).
 */
export async function runDeletion(deps: DeletionDeps, branchId: string): Promise<DeletionResult> {
  const start = await deps.load();
  if (!start.branches[branchId]) return { ok: true };
  const ids = doomedIds(start, branchId);
  await deps.update((s) => mark(s, ids.filter((i) => !s.branches[i]?.deletion), { status: 'pending' }));

  for (const id of [...ids].reverse()) { // nested branches first
    const state = await deps.load();
    const b = state.branches[id];
    if (!b || b.deletion?.remoteDone) continue;
    if (!b.chat?.url) { // nothing exists in ChatGPT to delete
      await deps.closeTab(id);
      await deps.update((s) => mark(s, [id], { status: 'pending', remoteDone: true }));
      continue;
    }
    const target = deletionTarget(state, id, new Set(ids));
    if (!target.ok) {
      const why = `Not touched: ${target.reason}.`;
      await deps.update((s) => mark(s, [id], { status: 'failed', error: why }));
      return { ok: false, error: `“${b.name}”: ${why} Use “Remove from BranchOff only” if you want to drop BranchOff’s copy.` };
    }
    const seen = await deps.checkGone(id, target).catch(() => 'unknown' as const);
    if (seen === 'gone') {
      await deps.closeTab(id);
      await deps.update((s) => mark(s, [id], { status: 'pending', remoteDone: true }));
      continue;
    }
    await deps.update((s) => mark(s, [id], {
      status: 'awaiting',
      error: seen === 'unknown' ? 'BranchOff could not tell whether ChatGPT still has this conversation (is the tab signed in?).' : undefined,
    }));
    await deps.showTab(id);
    return { ok: false, awaiting: { id, name: b.name } };
  }
  await deps.update((s) => (s.branches[branchId] ? deleteBranch(s, branchId) : s));
  return { ok: true };
}

/** Stop a deletion that is in progress. Nothing was removed, so only the marks are cleared. */
export async function cancelDeletion(deps: DeletionDeps, branchId: string): Promise<void> {
  const ids = doomedIds(await deps.load(), branchId);
  await deps.update((s) => mark(s, ids, null));
}

/** User's explicit choice: delete BranchOff's copy only. The ChatGPT conversations may remain. */
export async function removeLocally(deps: DeletionDeps, branchId: string): Promise<void> {
  const start = await deps.load();
  for (const id of doomedIds(start, branchId)) await deps.closeTab(id);
  await deps.update((s) => (s.branches[branchId] ? deleteBranch(s, branchId) : s));
}
