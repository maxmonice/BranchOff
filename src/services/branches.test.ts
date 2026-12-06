import { describe, expect, it } from 'vitest';
import { emptyState } from '../storage/schema';
import {
  BranchError,
  addMessage,
  buildTree,
  createBranch,
  deleteBranch,
  renameBranch,
  setStatus,
  subtreeIds,
} from './branches';

const URL_A = 'https://chatgpt.com/c/aaa';
const anchor = (conversationUrl = URL_A) => ({ conversationUrl, selectedText: 'sel', context: [] });
const make = (s = emptyState(), id = 'b1', parent: string | null = null, url = URL_A, now = 1) =>
  createBranch(s, { id, now, name: ' My  idea ', anchor: anchor(url), parentBranchId: parent });

describe('createBranch', () => {
  it('normalises the name and records timestamps and anchor', () => {
    const b = make().branches.b1!;
    expect(b).toMatchObject({ name: 'My idea', status: 'active', source: 'local', conversationUrl: URL_A, messages: [] });
    expect(b.createdAt).toBe(1);
  });

  it('rejects empty and over-long names', () => {
    expect(() => createBranch(emptyState(), { id: 'x', now: 1, name: '  ', anchor: anchor(), parentBranchId: null })).toThrow(BranchError);
    expect(() => createBranch(emptyState(), { id: 'x', now: 1, name: 'a'.repeat(81), anchor: anchor(), parentBranchId: null })).toThrow(BranchError);
  });

  it('rejects a missing parent or a parent from another conversation', () => {
    expect(() => make(emptyState(), 'c', 'nope')).toThrow(BranchError);
    expect(() => make(make(), 'c', 'b1', 'https://chatgpt.com/c/other')).toThrow(BranchError);
  });

  it('does not mutate the input state', () => {
    const s = emptyState();
    make(s);
    expect(s.branches).toEqual({});
  });
});

describe('edit operations', () => {
  it('renames, archives and restores', () => {
    let s = renameBranch(make(), 'b1', 'Renamed', 5);
    s = setStatus(s, 'b1', 'archived', 6);
    expect(s.branches.b1).toMatchObject({ name: 'Renamed', status: 'archived', updatedAt: 6 });
    expect(setStatus(s, 'b1', 'active', 7).branches.b1!.status).toBe('active');
  });

  it('keeps message histories independent per branch', () => {
    let s = make(make(), 'b2');
    s = addMessage(s, 'b1', { id: 'm1', role: 'user', text: ' hi ' }, 2);
    expect(s.branches.b1!.messages.map((m) => m.text)).toEqual(['hi']);
    expect(s.branches.b2!.messages).toEqual([]);
    expect(() => addMessage(s, 'b1', { id: 'm2', role: 'user', text: '  ' }, 3)).toThrow(BranchError);
  });
});

describe('nesting and delete', () => {
  const nested = () => make(make(make(), 'b2', 'b1'), 'b3', 'b2', URL_A, 3);

  it('deletes the whole subtree and leaves siblings', () => {
    const s = make(nested(), 'sib');
    expect(subtreeIds(s, 'b1').sort()).toEqual(['b1', 'b2', 'b3']);
    expect(Object.keys(deleteBranch(s, 'b2').branches).sort()).toEqual(['b1', 'sib']);
  });

  it('throws when deleting an unknown branch', () => {
    expect(() => deleteBranch(emptyState(), 'x')).toThrow(BranchError);
  });

  it('builds a tree, treating orphans as roots', () => {
    const tree = buildTree(Object.values(nested().branches));
    expect(tree).toHaveLength(1);
    expect(tree[0]!.children[0]!.children[0]!.branch.id).toBe('b3');
    const orphan = buildTree(Object.values(deleteBranch(nested(), 'b1').branches));
    expect(orphan).toEqual([]);
  });
});
