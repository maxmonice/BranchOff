import type { Message } from '../types/domain';

/**
 * Text that gets inserted into the ChatGPT composer. It names the source
 * branch so the origin of merged content stays visible in the main conversation.
 * The user can edit it before insertion.
 */
export function composeMerge(branchName: string, messages: Pick<Message, 'role' | 'text' | 'shown'>[]): string {
  const head = `From BranchOff branch “${branchName}”:`;
  const body = messages.map((m) => `${m.role === 'user' ? 'You' : 'Assistant'}: ${m.shown ?? m.text}`).join('\n\n');
  return body ? `${head}\n\n${body}` : head;
}
