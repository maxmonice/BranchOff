import { describe, expect, it } from 'vitest';
import { emptyState } from '../storage/schema';
import { createBranch } from './branches';
import { applySnapshot, deliveryOf, dropSession, patchChat, failUnconfirmed, mergeSnapshot, queueMessage, setDelivery, startChat, SEND_TIMEOUT_MS } from './chat';

let n = 0;
const id = () => `id${++n}`;
const URL = 'https://chatgpt.com/c/side-1';

function setup() {
  let s = createBranch(emptyState(), {
    id: 'b1', now: 1, name: 'B', parentBranchId: null,
    anchor: { conversationUrl: 'https://chatgpt.com/c/main', selectedText: 'x', context: [] },
  });
  s = startChat(s, 'b1', 2);
  return s;
}

describe('outbox', () => {
  it('queues a sending message and adopts it when the page shows it (no duplicate)', () => {
    let s = queueMessage(setup(), 'b1', { id: 'm1', text: 'Hello there' }, 10);
    expect(s.branches.b1!.messages[0]).toMatchObject({ delivery: 'sending' });
    const r = applySnapshot(s, 'b1', URL, [{ role: 'user', text: 'Hello  there' }, { role: 'assistant', text: 'Hi!' }], 20, id);
    const msgs = r.state.branches.b1!.messages;
    expect(msgs.map((m) => m.text)).toEqual(['Hello there', 'Hi!']);
    expect(msgs[0]).toMatchObject({ id: 'm1', synced: true });
    expect(msgs[0]!.delivery).toBeUndefined();
    expect(r.state.branches.b1!.chat).toMatchObject({ chatId: 'side-1', connection: 'connected', state: 'synced' });
    // re-applying is idempotent
    const again = applySnapshot(r.state, 'b1', URL, [{ role: 'user', text: 'Hello there' }, { role: 'assistant', text: 'Hi!' }], 30, id);
    expect(again.state.branches.b1!.messages).toHaveLength(2);
  });

  it('adopts via prefix when the page text differs slightly (long message)', () => {
    const long = 'This is a long question about branching strategies and merges, part one. ' + 'x'.repeat(50);
    const s = queueMessage(setup(), 'b1', { id: 'm1', text: long }, 10);
    const r = mergeSnapshot(s.branches.b1!.messages, [{ role: 'user', text: long + ' (edited)' }], 20, id);
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0]!.synced).toBe(true);
  });

  it('does not adopt a failed/unrelated message and never touches notes', () => {
    const s = queueMessage(setup(), 'b1', { id: 'm1', text: 'first' }, 10);
    const r = mergeSnapshot(s.branches.b1!.messages, [{ role: 'user', text: 'other' }], 20, id);
    expect(r.messages.map((m) => m.text)).toEqual(['first', 'other']);
    expect(r.messages[0]!.delivery).toBe('sending');
  });

  it('delivery transitions, failUnconfirmed and stale detection', () => {
    let s = queueMessage(setup(), 'b1', { id: 'm1', text: 'a' }, 10);
    s = setDelivery(s, 'b1', 'm1', 'sent', undefined, 11);
    expect(s.branches.b1!.messages[0]!.delivery).toBe('sent');
    s = setDelivery(s, 'b1', 'm1', 'sending', undefined, 12);
    const f = failUnconfirmed(s, 'Browser restarted');
    expect(f.branches.b1!.messages[0]).toMatchObject({ delivery: 'failed', error: 'Browser restarted' });
    const m = s.branches.b1!.messages[0]!;
    expect(deliveryOf(m, m.createdAt + 1000)).toBe('sending');
    expect(deliveryOf(m, m.createdAt + SEND_TIMEOUT_MS + 1)).toBe('failed');
  });

  it('refuses empty messages and branches without a session', () => {
    expect(() => queueMessage(setup(), 'b1', { id: 'm', text: '  ' }, 1)).toThrow();
    const bare = createBranch(emptyState(), { id: 'b2', now: 1, name: 'C', parentBranchId: null, anchor: { conversationUrl: 'https://chatgpt.com/c/main', selectedText: 'x', context: [] } });
    expect(() => queueMessage(bare, 'b2', { id: 'm', text: 'hi' }, 1)).toThrow();
  });

  it('dropSession fails unconfirmed sends, forgets the tab and flags an interrupted reply, keeping history', () => {
    let s = applySnapshot(setup(), 'b1', URL, [{ role: 'user', text: 'q' }], 5, id).state;
    s = queueMessage(s, 'b1', { id: 'm2', text: 'next' }, 6);
    s = patchChat(s, 'b1', { tabId: 7, generating: true, preview: 'par' });
    const d = dropSession(s, 'closed', 9);
    const b = d.branches.b1!;
    expect(b.messages.map((m) => m.text)).toEqual(['q', 'next']);
    expect(b.messages[1]).toMatchObject({ delivery: 'failed', error: 'closed' });
    expect(b.chat).toMatchObject({ tabId: null, connection: 'disconnected', generating: false, state: 'attention' });
    expect(b.chat!.preview).toBeUndefined();
  });

  it('patchChat returns the same state object when nothing changes', () => {
    const s = setup();
    expect(patchChat(s, 'b1', { connection: 'connecting' })).toBe(s);
  });

  it('adopts despite quote styling, and heals an already-duplicated starter keeping the short display text', () => {
    const seed = "I'm starting a side conversation (a branch named \"X\") from another chat. More text here.";
    const page = seed.replace("'", '’').replace(/"/g, '“');
    const s = queueMessage(setup(), 'b1', { id: 'm1', text: seed, shown: 'what does this mean?' }, 10);
    const r = mergeSnapshot(s.branches.b1!.messages, [{ role: 'user', text: page }], 20, id);
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0]).toMatchObject({ id: 'm1', synced: true, shown: 'what does this mean?' });
    // legacy state: pending copy plus a separate synced copy
    const dup = [{ ...s.branches.b1!.messages[0]! }, { id: 'z', role: 'user' as const, text: page, createdAt: 21, synced: true as const }];
    const h = mergeSnapshot(dup, [{ role: 'user', text: page }], 30, id);
    expect(h.messages).toHaveLength(1);
    expect(h.messages[0]).toMatchObject({ id: 'z', shown: 'what does this mean?' });
  });
});
