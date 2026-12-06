import type { InsertRequest, Reply } from '../types/messages';
import { conversationUrlOf } from '../utils/url';

/** An open tab showing exactly this conversation (the active one if several). */
async function findTab(conversationUrl: string): Promise<chrome.tabs.Tab | undefined> {
  const tabs = (await chrome.tabs.query({ url: 'https://chatgpt.com/*' })).filter((t) => conversationUrlOf(t.url) === conversationUrl);
  return tabs.find((t) => t.active) ?? tabs[0];
}

async function ask(tabId: number, req: InsertRequest): Promise<Reply | undefined> {
  try { return (await chrome.tabs.sendMessage(tabId, req)) as Reply | undefined; } catch { return undefined; }
}

/**
 * Puts text into the ORIGINAL conversation's message box and, when `send` is true, submits it there.
 * The tab must show exactly that conversation: an open one is brought to the front. No tab is ever opened here.
 * Nothing is typed into any other conversation. Resolves to an error message, or null on success.
 * With `send`, null means the page showed the new message (verified by the content script).
 */
export async function deliverToChat(text: string, conversationUrl: string, send: boolean): Promise<string | null> {
  if (!conversationUrlOf(conversationUrl)) return 'This branch has no ChatGPT conversation to merge into (it started from a new chat with no conversation id).';
  const req: InsertRequest = { type: 'branchoff/insert', text, send };

  const tab = await findTab(conversationUrl);
  if (!tab?.id) return 'Your original conversation is not open in a tab. Open it in ChatGPT, then try again.';
  await chrome.tabs.update(tab.id, { active: true });
  if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });

  const reply = await ask(tab.id, req);
  if (!reply) return 'Could not reach the ChatGPT page. Reload that tab and try again.';
  return reply.ok ? null : reply.error ?? 'ChatGPT did not respond.';
}
