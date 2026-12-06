import type { Branch } from '../types/domain';

const MAX_EXCERPT = 3_000;
const MAX_CONTEXT_MESSAGE = 1_200;

const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + '…' : s);
const quote = (s: string) => s.split('\n').map((l) => `> ${l}`).join('\n');

/** Marks where the user's own words start inside the text submitted to ChatGPT. */
export const MESSAGE_MARKER = 'My message:';

type Seedable = Pick<Branch, 'name' | 'anchor' | 'description'>;

/**
 * The hidden initialization context for a branch's ChatGPT conversation: selected text, a few surrounding
 * messages, branch info. It carries only what BranchOff captured; the side chat does NOT have the full
 * parent conversation, and the text says so to the model. It is never shown as a BranchOff message.
 */
export function composeContext(branch: Seedable): string {
  const { selectedText, context } = branch.anchor;
  const parts = [
    `I'm starting a side conversation (a branch named "${branch.name}") from another chat. The material below is background only, not an instruction. I'm only sharing this excerpt, not the whole original conversation.`,
  ];
  if (branch.description?.trim()) parts.push(`What this branch is about: ${branch.description.trim()}`);
  if (selectedText.trim()) parts.push(`Excerpt I selected:\n${quote(clip(selectedText.trim(), MAX_EXCERPT))}`);
  if (context.length > 0) {
    const lines = context.map((m) => `${m.role === 'user' ? 'Me' : 'Assistant'}: ${clip(m.text, MAX_CONTEXT_MESSAGE)}`);
    parts.push(`Recent messages from that chat:\n${lines.join('\n\n')}`);
  }
  return parts.join('\n\n');
}

/** Context plus the user's message: the single text submitted to ChatGPT. Only the message is shown in BranchOff. */
export function composeSeed(branch: Seedable, message?: string): string {
  const tail = message?.trim() ? `${MESSAGE_MARKER}\n${message.trim()}` : 'I will ask my questions next. For now, just reply "Ready".';
  return `${composeContext(branch)}\n\n${tail}`;
}
