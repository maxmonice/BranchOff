import { describe, expect, it } from 'vitest';
import { emptyState, type StoredState } from '../storage/schema';
import { loadState, saveState, type StorageArea } from '../storage/store';
import { createBranch, deleteBranch } from './branches';
import { applySnapshot, mergeSnapshot, queueMessage, startSession } from './chat';
import { cancelDeletion, deletionTarget, removeLocally, runDeletion, type DeletionDeps } from './deletion';

const MAIN = 'https://chatgpt.com/c/main';
const URL_A = 'https://chatgpt.com/c/aaa';
const URL_B = 'https://chatgpt.com/c/bbb';
const URL_A1 = 'https://chatgpt.com/c/a11';
let n = 0;
const id = () => `id${++n}`;

const mk = (s: StoredState, bid: string, name: string, parent: string | null = null, selected = 'array', description?: string) =>
  createBranch(s, { id: bid, now: 1, name, description, parentBranchId: parent, anchor: { conversationUrl: MAIN, selectedText: selected, context: [] } });

/** Branch with a started session whose conversation has been created (page snapshot applied). */
function live(s: StoredState, bid: string, name: string, url: string, parent: string | null = null) {
  s = mk(s, bid, name, parent);
  s = startSession(s, bid, { id: `m-${bid}`, message: `Question for ${name}?` }, 5).state;
  return applySnapshot(s, bid, url, [{ role: 'user', text: s.branches[bid]!.messages[0]!.text }], 6, id).state;
}

describe('branch creation and hidden context', () => {
  it('shows only the user message; the context is stored separately and is part of what ChatGPT receives', () => {
    const s0 = mk(emptyState(), 'b1', 'Array', null, 'array', 'Understanding the use of arrays in this problem.');
    const r = startSession(s0, 'b1', { id: 'm1', message: 'What is the use of array in the context of this problem?' }, 5);
    const b = r.state.branches.b1!;
    expect(b.messages).toHaveLength(1);
    expect(b.messages[0]!.shown).toBe('What is the use of array in the context of this problem?');
    expect(b.visibleInitialMessage).toBe('What is the use of array in the context of this problem?');
    expect(b.description).toBe('Understanding the use of arrays in this problem.');
    expect(b.hiddenContext).toContain('Excerpt I selected:');
    expect(b.hiddenContext).toContain('> array');
    expect(b.hiddenContext).toContain('Understanding the use of arrays');
    expect(b.hiddenContext).not.toContain('What is the use of array');
    // what is submitted to ChatGPT: hidden context first, then the user's message
    expect(r.text.startsWith(b.hiddenContext!)).toBe(true);
    expect(r.text.endsWith('What is the use of array in the context of this problem?')).toBe(true);
  });

  it('a page copy of the first message with no pending match is still displayed without the context', () => {
    const r = startSession(mk(emptyState(), 'b1', 'Array'), 'b1', { id: 'm1', message: 'Why?' }, 5);
    const hidden = r.state.branches.b1!.hiddenContext!;
    const out = mergeSnapshot([], [{ role: 'user', text: r.text }], 9, id, hidden);
    expect(out.messages[0]).toMatchObject({ synced: true, shown: 'Why?' });
  });

  it('refuses an empty message and a second session for the same branch', () => {
    expect(() => startSession(mk(emptyState(), 'b1', 'A'), 'b1', { id: 'm', message: '  ' }, 1)).toThrow();
    const s = live(emptyState(), 'b1', 'A', URL_A);
    expect(() => startSession(s, 'b1', { id: 'm2', message: 'again' }, 9)).toThrow(/already has its own/);
  });
});

describe('session isolation', () => {
  it('two branches use separate conversations; one conversation cannot be bound to two branches', () => {
    let s = live(emptyState(), 'b1', 'Array', URL_A);
    s = live(s, 'b2', 'HashMap', URL_B);
    expect(s.branches.b1!.chat!.url).toBe(URL_A);
    expect(s.branches.b2!.chat!.url).toBe(URL_B);
    expect(() => applySnapshot(s, 'b2', URL_A, [{ role: 'user', text: 'x' }], 9, id)).toThrow(); // b2 owns B
    const pending = startSession(mk(s, 'b3', 'Other'), 'b3', { id: 'm3', message: 'hi' }, 9).state; // no conversation yet
    expect(() => applySnapshot(pending, 'b3', URL_A, [{ role: 'user', text: 'x' }], 9, id)).toThrow(/already belongs/);
    expect(() => applySnapshot(s, 'b1', MAIN, [{ role: 'user', text: 'x' }], 9, id)).toThrow();
    // messages never cross
    expect(s.branches.b1!.messages.every((m) => !m.text.includes('HashMap'))).toBe(true);
  });

  it('many messages in one branch keep the same conversation and never duplicate', () => {
    let s = live(emptyState(), 'b1', 'Array', URL_A);
    const first = s.branches.b1!.messages[0]!.text;
    for (const t of ['two', 'three', 'four']) s = queueMessage(s, 'b1', { id: id(), text: t }, 20);
    const page = [{ role: 'user' as const, text: first }, ...['two', 'three', 'four'].flatMap((t) => [{ role: 'user' as const, text: t }, { role: 'assistant' as const, text: `re ${t}` }])];
    s = applySnapshot(s, 'b1', URL_A, page, 30, id).state;
    s = applySnapshot(s, 'b1', URL_A, page, 31, id).state; // reload / recovery
    const b = s.branches.b1!;
    expect(b.chat!.url).toBe(URL_A);
    expect(b.messages).toHaveLength(7);
    expect(new Set(b.messages.map((m) => m.id)).size).toBe(7);
    expect(b.messages.every((m) => m.synced)).toBe(true);
  });

  it('messages sent directly in the branch’s ChatGPT conversation are captured into that branch, no new branch', () => {
    let s = live(emptyState(), 'b1', 'Array', URL_A);
    const first = s.branches.b1!.messages[0]!.text;
    const before = Object.keys(s.branches).length;
    s = applySnapshot(s, 'b1', URL_A, [{ role: 'user', text: first }, { role: 'user', text: 'typed in ChatGPT' }, { role: 'assistant', text: 'answer' }], 40, id).state;
    expect(Object.keys(s.branches)).toHaveLength(before);
    expect(s.branches.b1!.messages.map((m) => m.shown ?? m.text)).toEqual(['Question for Array?', 'typed in ChatGPT', 'answer']);
  });
});

describe('persistence', () => {
  it('branch-session mappings survive a reload (storage round trip)', async () => {
    const data: Record<string, unknown> = {};
    const area: StorageArea = { get: async (k) => ({ [k]: data[k] }), set: async (i) => void Object.assign(data, JSON.parse(JSON.stringify(i))) };
    const s = live(live(emptyState(), 'b1', 'Array', URL_A), 'b2', 'HashMap', URL_B);
    await saveState(s, area);
    const back = await loadState(area);
    expect(back.branches.b1!.chat).toMatchObject({ url: URL_A, chatId: 'aaa' });
    expect(back.branches.b2!.chat).toMatchObject({ url: URL_B, chatId: 'bbb' });
    expect(back.branches.b1!.hiddenContext).toBe(s.branches.b1!.hiddenContext);
  });
});

/* ---------------- deletion ---------------- */

function fakeDeps(initial: StoredState, gone: Set<string>, unknown = false) {
  let state = initial;
  const checked: string[] = [];
  const shown: string[] = [];
  const closed: string[] = [];
  const deps: DeletionDeps = {
    load: async () => state,
    update: async (fn) => (state = fn(state)),
    checkGone: async (_bid, t) => { checked.push(t.url); return gone.has(t.url) ? 'gone' : unknown ? 'unknown' : 'exists'; },
    showTab: async (bid) => void shown.push(bid),
    closeTab: async (bid) => void closed.push(bid),
  };
  return { deps, checked, shown, closed, get: () => state };
}

const tree = () => {
  let s = live(emptyState(), 'a', 'A', URL_A);
  s = live(s, 'b', 'B', URL_B);
  return live(s, 'a1', 'A1', URL_A1, 'a');
};

describe('deletionTarget safety', () => {
  it('accepts a branch’s own conversation and refuses the parent, shared and uncertain ones', () => {
    const s = tree();
    expect(deletionTarget(s, 'a', new Set(['a', 'a1']))).toEqual({ ok: true, url: URL_A, chatId: 'aaa' });
    const patch = (id: string, chat: object) => ({ ...s, branches: { ...s.branches, [id]: { ...s.branches[id]!, chat: { ...s.branches[id]!.chat!, ...chat } } } });
    expect(deletionTarget(patch('a', { url: MAIN, chatId: 'main' }), 'a', new Set(['a']))).toMatchObject({ ok: false });
    expect(deletionTarget(patch('b', { url: URL_A }), 'a', new Set(['a']))).toMatchObject({ ok: false });
    expect(deletionTarget(patch('a', { chatId: 'zzz' }), 'a', new Set(['a']))).toMatchObject({ ok: false });
    expect(deletionTarget(patch('a', { url: URL_A + '?x=1' }), 'a', new Set(['a']))).toMatchObject({ ok: false });
    expect(deletionTarget(patch('a', { url: null }), 'a', new Set(['a']))).toMatchObject({ ok: false });
  });
});

describe('runDeletion (the user deletes in ChatGPT; BranchOff verifies)', () => {
  it('walks nested branches one at a time, keeps everything until all are verified gone, and never touches the parent or siblings', async () => {
    const gone = new Set<string>();
    const f = fakeDeps(tree(), gone);

    const r1 = await runDeletion(f.deps, 'a');
    expect(r1).toMatchObject({ ok: false, awaiting: { id: 'a1' } });
    expect(f.shown).toEqual(['a1']); // the user is taken to the conversation to delete it themselves
    expect(f.get().branches.a1!.deletion?.status).toBe('awaiting');
    expect(Object.keys(f.get().branches)).toHaveLength(3); // nothing removed yet

    gone.add(URL_A1);
    const r2 = await runDeletion(f.deps, 'a'); // "I've deleted it"
    expect(r2).toMatchObject({ ok: false, awaiting: { id: 'a' } });
    expect(f.get().branches.a1!.deletion?.remoteDone).toBe(true);

    gone.add(URL_A);
    const r3 = await runDeletion(f.deps, 'a');
    expect(r3.ok).toBe(true);
    expect(Object.keys(f.get().branches)).toEqual(['b']);
    expect(f.checked).not.toContain(MAIN);
    expect(f.checked).not.toContain(URL_B);
    expect(f.checked.filter((u) => u === URL_A1)).toHaveLength(2); // checked while awaiting + re-check, never counted gone without proof
  });

  it('does not claim deletion when the tab is unavailable or the state is unknown, and says so', async () => {
    const f = fakeDeps(tree(), new Set(), true);
    const r = await runDeletion(f.deps, 'a1');
    expect(r.ok).toBe(false);
    expect(f.get().branches.a1).toBeDefined();
    expect(f.get().branches.a1!.deletion?.error).toContain('could not tell');
  });

  it('refuses a conversation it is not certain about and never checks it', async () => {
    const s0 = tree();
    const s = { ...s0, branches: { ...s0.branches, a: { ...s0.branches.a!, chat: { ...s0.branches.a!.chat!, url: MAIN, chatId: 'main' } } } };
    const f = fakeDeps(s, new Set([MAIN, URL_A1]));
    const r = await runDeletion(f.deps, 'a');
    expect(r.ok).toBe(false);
    expect(f.checked).not.toContain(MAIN);
    expect(f.get().branches.a!.deletion?.status).toBe('failed');
  });

  it('cancel clears the marks and removes nothing', async () => {
    const f = fakeDeps(tree(), new Set());
    await runDeletion(f.deps, 'a');
    await cancelDeletion(f.deps, 'a');
    expect(Object.keys(f.get().branches)).toHaveLength(3);
    expect(Object.values(f.get().branches).every((b) => !b.deletion)).toBe(true);
  });

  it('a branch without a conversation is just removed, and its tab closed', async () => {
    const f = fakeDeps(mk(emptyState(), 'n', 'Notes'), new Set());
    expect((await runDeletion(f.deps, 'n')).ok).toBe(true);
    expect(f.closed).toContain('n');
  });

  it('removeLocally (explicit user choice) removes BranchOff’s copy without asking ChatGPT', async () => {
    const f = fakeDeps(tree(), new Set());
    await removeLocally(f.deps, 'a');
    expect(f.checked).toEqual([]);
    expect(Object.keys(f.get().branches)).toEqual(['b']);
    expect(deleteBranch).toBeDefined();
  });
});
