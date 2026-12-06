import type { Role } from './domain';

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

/** Side panel -> content script. Inserts text into the composer; never submits. */
export interface InsertRequest {
  type: 'branchoff/insert';
  text: string;
}

export interface Reply {
  ok: boolean;
  error?: string;
}

/** chrome.storage.session key holding the pending draft. */
export const DRAFT_KEY = 'branchoff:draft';
