import type { InsertRequest, Reply } from '../types/messages';
import { conversationUrlOf } from '../utils/url';

/**
 * Asks the active ChatGPT tab to put text in its composer (never sends it).
 * Only allowed when that tab is the given conversation. Returns an error message, or null on success.
 */
export async function insertIntoChat(text: string, conversationUrl: string): Promise<string | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || conversationUrlOf(tab.url) !== conversationUrl) {
    return 'Open the original conversation in the active tab first.';
  }
  try {
    const req: InsertRequest = { type: 'branchoff/insert', text };
    const reply = (await chrome.tabs.sendMessage(tab.id, req)) as Reply | undefined;
    return reply?.ok ? null : reply?.error ?? 'ChatGPT did not respond.';
  } catch {
    return 'Could not reach the page. Reload the ChatGPT tab and try again.';
  }
}
