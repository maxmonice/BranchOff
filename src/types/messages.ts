import type { SnapMsg } from '../services/chat';
import type { Role, SyncState } from './domain';

/** A message captured from the page, before it is given an id. */
export interface CapturedMessage {
  role: Role;
  text: string;
}

/** What the content script hands to the side panel when the user clicks Branch. */
export interface BranchDraft {
  conversationUrl: string;
  selectedText: string;
  /** Messages leading up to and including the one containing the selection. */
  context: CapturedMessage[];
}

/** Content script -> background */
export interface OpenBranchRequest {
  type: 'branchoff/open-branch';
  draft: BranchDraft;
}

/**
 * Side panel -> content script. Inserts text into the composer. It only submits when `send` is set, which the
 * side panel does after the person has reviewed the message and pressed "Send to ChatGPT".
 */
export interface InsertRequest {
  type: 'branchoff/insert';
  text: string;
  send?: boolean;
}

export interface Reply {
  ok: boolean;
  error?: string;
}

/** chrome.storage.session key holding the pending draft. */
export const DRAFT_KEY = 'branchoff:draft';

/* ---- M4: ChatGPT side chat ---- */


/** What a bound ChatGPT tab is told about itself. `seed` is present until it has been placed in the composer. */
export interface Binding {
  branchId: string;
  branchName: string;
  /** Starter message to send once, only on a brand-new chat. */
  seed?: string;
  /** The outbox message the seed belongs to. */
  messageId?: string;
}

/** Content script -> background */
export interface HelloRequest { type: 'branchoff/hello'; url: string }
export interface SeedResultRequest { type: 'branchoff/seed-result'; ok: boolean; sent?: boolean; error?: string }
/** Generation progress from the page. `preview` is only a streaming indicator, never stored as history. */
export interface StatusRequest { type: 'branchoff/status'; generating: boolean; preview?: string; needsUser?: boolean }
export interface SnapshotRequest { type: 'branchoff/snapshot'; url: string; messages: SnapMsg[] }
export interface SyncStateRequest { type: 'branchoff/sync-state'; state: Extract<SyncState, 'syncing' | 'attention'>; reason?: string; needsUser?: boolean }

/** Side panel -> background */
/** Start the branch's own ChatGPT conversation with the user's `message` (BranchOff adds the hidden context), or reconnect an existing one. */
export interface OpenChatRequest { type: 'branchoff/open-chat'; branchId: string; message?: string }
/** Send a message (or retry a failed one by messageId) to the branch's own session. */
export interface SendRequest { type: 'branchoff/send'; branchId: string; text?: string; messageId?: string }
/** Start or re-verify a branch deletion. `localOnly`: drop BranchOff's copy without checking ChatGPT; `cancel`: stop. */
export interface DeleteBranchRequest { type: 'branchoff/delete-branch'; branchId: string; localOnly?: boolean; cancel?: boolean }
export interface ShowTabRequest { type: 'branchoff/show-tab'; branchId: string }
export interface SyncNowRequest { type: 'branchoff/sync-now'; branchId: string }
export interface LinkTabRequest { type: 'branchoff/link-tab'; branchId: string }

/** Background -> content script */
export interface BindRequest { type: 'branchoff/bind'; binding: Binding }
export interface CaptureRequest { type: 'branchoff/capture' }
export interface SendPromptRequest { type: 'branchoff/send-prompt'; text: string }
export interface PingRequest { type: 'branchoff/ping' }
export interface PingReply extends Reply { bound: boolean; ready: boolean; generating: boolean }

export interface HelloReply extends Reply { binding?: Binding | null }
