import type { Role } from '../types/domain';

/**
 * All ChatGPT-markup knowledge lives in this file. Elements are looked up on
 * demand (never cached), so re-renders and SPA navigation can't leave stale refs.
 * Each lookup tries a primary strategy, then fallbacks; if all fail the caller
 * gets "not found" and degrades (pill hidden / insert reports an error).
 */

export interface FoundMessage {
  el: Element;
  role: Role;
}

export function findMessages(root: ParentNode = document): FoundMessage[] {
  // Primary: the author-role attribute ChatGPT puts on each message body.
  const byRole = [...root.querySelectorAll('[data-message-author-role]')].flatMap((el): FoundMessage[] => {
    const role = el.getAttribute('data-message-author-role');
    return role === 'user' || role === 'assistant' ? [{ el, role }] : [];
  });
  if (byRole.length) return byRole;
  // Observed Dec 2026: user text sits in [data-user-message-bubble], assistant replies in
  // [data-chatgpt-selection-message-id]. querySelectorAll returns document order; skip nested matches.
  const found: FoundMessage[] = [];
  for (const el of root.querySelectorAll('[data-user-message-bubble], [data-chatgpt-selection-message-id]')) {
    if (found.some((m) => m.el.contains(el))) continue;
    const isUser = el.matches('[data-user-message-bubble]') || el.querySelector('[data-user-message-bubble]') !== null;
    found.push({ el, role: isUser ? 'user' : 'assistant' });
  }
  if (found.length) return found;
  // shortcut: fallback guesses roles by turn order (user first); fine until ChatGPT changes turn markup.
  return [...root.querySelectorAll('article[data-testid^="conversation-turn"]')].map((el, i) => ({
    el,
    role: i % 2 === 0 ? 'user' : 'assistant',
  }));
}

export function messageIndexOf(node: Node | null, messages: FoundMessage[]): number {
  return node ? messages.findIndex((m) => m.el.contains(node)) : -1;
}

const COMPOSER_SELECTORS = [
  '#prompt-textarea',
  'div.ProseMirror[contenteditable="true"]',
  '[contenteditable="true"][role="textbox"]',
  'form textarea',
];

export function findComposer(root: ParentNode = document): HTMLElement | null {
  for (const sel of COMPOSER_SELECTORS) {
    const el = root.querySelector<HTMLElement>(sel);
    if (el && el.getClientRects().length > 0) return el;
  }
  return null;
}
