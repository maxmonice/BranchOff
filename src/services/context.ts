import type { BranchDraft, CapturedMessage } from '../types/messages';
import { conversationUrlOf } from '../utils/url';

export const MAX_SELECTION_CHARS = 20_000;
export const MAX_CONTEXT_MESSAGES = 6;
export const MAX_MESSAGE_CHARS = 4_000;

const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + '…' : s);

/**
 * The message at `index` plus up to `count - 1` messages before it, oldest first.
 * Text is trimmed and clipped; empty messages are dropped.
 */
export function contextUpTo(messages: CapturedMessage[], index: number, count = MAX_CONTEXT_MESSAGES): CapturedMessage[] {
  if (index < 0 || index >= messages.length) return [];
  return messages
    .slice(Math.max(0, index - count + 1), index + 1)
    .map((m) => ({ role: m.role, text: clip(m.text.trim(), MAX_MESSAGE_CHARS) }))
    .filter((m) => m.text);
}

/**
 * Validates untrusted input (a runtime message or stored draft) and returns a
 * clean draft, or null if it is not one. Enforces size limits.
 */
export function sanitizeDraft(raw: unknown): BranchDraft | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const conversationUrl = typeof r.conversationUrl === 'string' ? conversationUrlOf(r.conversationUrl) : null;
  const selectedText = typeof r.selectedText === 'string' ? clip(r.selectedText.trim(), MAX_SELECTION_CHARS) : '';
  if (!conversationUrl || !selectedText || !Array.isArray(r.context)) return null;
  const context = r.context.slice(-MAX_CONTEXT_MESSAGES).flatMap((m): CapturedMessage[] => {
    const role = (m as CapturedMessage | null)?.role;
    const text = (m as CapturedMessage | null)?.text;
    if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string' || !text.trim()) return [];
    return [{ role, text: clip(text.trim(), MAX_MESSAGE_CHARS) }];
  });
  return { conversationUrl, selectedText, context };
}
