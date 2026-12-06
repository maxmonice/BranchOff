import type { Anchor, Branch, BranchStatus, Message, Role } from '../types/domain';
import type { StoredState } from '../storage/schema';

/** Pure, immutable operations on stored state. Callers persist the result. */

export class BranchError extends Error {}

export const MAX_NAME_LENGTH = 80;

export function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) throw new BranchError('Branch name is required.');
  if (name.length > MAX_NAME_LENGTH) throw new BranchError(`Branch name is limited to ${MAX_NAME_LENGTH} characters.`);
  return name;
}

export function getBranch(state: StoredState, id: string): Branch {
  const branch = state.branches[id];
  if (!branch) throw new BranchError('That branch no longer exists.');
  return branch;
}

const put = (state: StoredState, branch: Branch): StoredState => ({
  ...state,
  branches: { ...state.branches, [branch.id]: branch },
});

export interface CreateInput {
  id: string;
  now: number;
  name: string;
  anchor: Anchor;
  parentBranchId: string | null;
  description?: string;
}

export function createBranch(state: StoredState, input: CreateInput): StoredState {
  const { parentBranchId, anchor } = input;
  if (parentBranchId && getBranch(state, parentBranchId).conversationUrl !== anchor.conversationUrl) {
    throw new BranchError('A branch must belong to the same conversation as its parent.');
  }
  return put(state, {
    id: input.id,
    name: cleanName(input.name),
    parentBranchId,
    conversationUrl: anchor.conversationUrl,
    anchor,
    source: 'local',
    status: 'active',
    messages: [],
    chat: null,
    ...(input.description?.trim() ? { description: input.description.trim().slice(0, 300) } : {}),
    createdAt: input.now,
    updatedAt: input.now,
  });
}

export function renameBranch(state: StoredState, id: string, name: string, now: number): StoredState {
  return put(state, { ...getBranch(state, id), name: cleanName(name), updatedAt: now });
}

export function setStatus(state: StoredState, id: string, status: BranchStatus, now: number): StoredState {
  return put(state, { ...getBranch(state, id), status, updatedAt: now });
}

export function addMessage(
  state: StoredState,
  id: string,
  msg: { id: string; role: Role; text: string },
  now: number,
): StoredState {
  const text = msg.text.trim();
  if (!text) throw new BranchError('Message is empty.');
  const branch = getBranch(state, id);
  const message: Message = { id: msg.id, role: msg.role, text, createdAt: now };
  return put(state, { ...branch, messages: [...branch.messages, message], updatedAt: now });
}

/** Ids of a branch and everything nested beneath it. */
export function subtreeIds(state: StoredState, id: string): string[] {
  const all = Object.values(state.branches);
  const out = [id];
  for (let i = 0; i < out.length; i++) {
    for (const b of all) if (b.parentBranchId === out[i]) out.push(b.id);
  }
  return out;
}

/** Deletes the branch and its nested branches. The UI must confirm first. */
export function deleteBranch(state: StoredState, id: string): StoredState {
  getBranch(state, id);
  const doomed = new Set(subtreeIds(state, id));
  return { ...state, branches: Object.fromEntries(Object.entries(state.branches).filter(([k]) => !doomed.has(k))) };
}

export interface TreeNode {
  branch: Branch;
  children: TreeNode[];
}

/** Oldest first; a branch whose parent is missing is shown as a root. */
export function buildTree(branches: Branch[]): TreeNode[] {
  const sorted = [...branches].sort((a, b) => a.createdAt - b.createdAt);
  const nodes = new Map(sorted.map((b) => [b.id, { branch: b, children: [] as TreeNode[] }]));
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.branch.parentBranchId && nodes.get(node.branch.parentBranchId);
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}
