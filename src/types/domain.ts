/** Where a branch's messages come from. Never implies ChatGPT has the full parent context. */
export type BranchSource = 'chatgpt-tab' | 'local';

export type BranchStatus = 'active' | 'merged' | 'archived';

export type Role = 'user' | 'assistant';

export interface Message {
  id: string;
  role: Role;
  text: string;
  createdAt: number;
  /** True when captured from the branch's ChatGPT side chat; absent for notes typed in BranchOff. */
  synced?: true;
  /** Display-only Markdown of a captured assistant reply (headings, lists, code, tables). `text` stays the plain text used for matching. */
  md?: string;
  /** What the panel shows instead of `text` (the first message hides the context BranchOff adds). `text` is what ChatGPT received. */
  shown?: string;
  /**
   * Outbox state for a message the user sent from BranchOff to ChatGPT:
   * sending (in flight, unconfirmed), sent (delivered, waiting to be captured back), failed.
   * Cleared when the message is captured from the page and becomes `synced`.
   */
  delivery?: 'sending' | 'sent' | 'failed';
  /** Why delivery failed (shown to the user). */
  error?: string;
}

/**
 * idle: no open tab connected (history is kept); syncing: page changing, capture pending;
 * synced: last capture matched the page; attention: capture or prefill failed, see `reason`.
 */
export type SyncState = 'idle' | 'syncing' | 'synced' | 'attention';

/** Link between a branch and its real ChatGPT side conversation. */
export interface ChatLink {
  /** Stable conversation URL (origin + /c/<id>); null until the first prompt creates it. */
  url: string | null;
  /** ChatGPT's conversation id (the <id> in /c/<id>), when known. */
  chatId?: string | null;
  /**
   * Background tab that hosts the session. Only a hint: tab ids do not survive a browser
   * restart, so it is cleared on startup and re-resolved from `url`.
   */
  tabId?: number | null;
  connection?: 'connected' | 'connecting' | 'disconnected';
  state: SyncState;
  reason?: string;
  /** ChatGPT is producing a reply right now. */
  generating?: boolean;
  /** Reply text so far while generating (display only; never stored as a message). */
  preview?: string;
  /** The user must act in the ChatGPT tab (log in, verification). */
  needsUser?: boolean;
  lastSyncAt: number | null;
}

/** The place in the parent conversation a branch was created from. */
export interface Anchor {
  /** ChatGPT conversation URL (no query/hash). */
  conversationUrl: string;
  /** Text the user selected. */
  selectedText: string;
  /** Surrounding messages captured as context; may be empty. */
  context: Message[];
}

export interface Branch {
  id: string;
  name: string;
  /** Parent branch id for nested branches; null when branched from the main conversation. */
  parentBranchId: string | null;
  /** Main conversation this branch tree belongs to. */
  conversationUrl: string;
  anchor: Anchor;
  source: BranchSource;
  status: BranchStatus;
  messages: Message[];
  /** The ChatGPT side chat, or null for a notes-only branch. */
  chat: ChatLink | null;
  /** Short note about what this branch explores (entered with the name). */
  description?: string;
  /**
   * Context BranchOff gave ChatGPT when the session started (selected text, parent context, branch info).
   * Kept for reference and to hide it from the visible history; it is never a BranchOff message.
   */
  hiddenContext?: string;
  /** The user's own first message, exactly as shown in BranchOff. */
  visibleInitialMessage?: string;
  /** Present while the branch is being deleted. Local data is kept until ChatGPT cleanup is confirmed. */
  deletion?: { status: 'pending' | 'awaiting' | 'failed'; error?: string; remoteDone?: boolean };
  createdAt: number;
  updatedAt: number;
}
