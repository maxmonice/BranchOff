/** Where a branch's messages come from. Never implies ChatGPT has the full parent context. */
export type BranchSource = 'chatgpt-tab' | 'local';

export type BranchStatus = 'active' | 'merged' | 'archived';

export type Role = 'user' | 'assistant';

export interface Message {
  id: string;
  role: Role;
  text: string;
  createdAt: number;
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
  createdAt: number;
  updatedAt: number;
}
