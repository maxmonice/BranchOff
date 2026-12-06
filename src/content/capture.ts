import { contextUpTo, MAX_SELECTION_CHARS } from '../services/context';
import type { BranchDraft } from '../types/messages';
import { conversationUrlOf } from '../utils/url';
import { findMessages, messageIndexOf } from './selectors';

/** The current selection if it is non-empty and inside a chat message. */
export function selectionInMessage(): { range: Range; index: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !sel.toString().trim()) return null;
  const range = sel.getRangeAt(0);
  const index = messageIndexOf(range.startContainer, findMessages());
  return index < 0 ? null : { range, index };
}

/** Builds a draft from the selection, or null if there is no usable selection / conversation. */
export function captureDraft(): BranchDraft | null {
  const conversationUrl = conversationUrlOf(location.href);
  const hit = selectionInMessage();
  if (!conversationUrl || !hit) return null;
  const messages = findMessages().map((m) => ({ role: m.role, text: (m.el as HTMLElement).innerText ?? m.el.textContent ?? '' }));
  return {
    conversationUrl,
    selectedText: window.getSelection()!.toString().trim().slice(0, MAX_SELECTION_CHARS),
    context: contextUpTo(messages, hit.index),
  };
}
