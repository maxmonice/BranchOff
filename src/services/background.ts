import type { DeleteBranchRequest, LinkTabRequest, OpenChatRequest, Reply, SendRequest, ShowTabRequest, SyncNowRequest } from '../types/messages';

/** Side panel -> background worker. Never throws; failures come back as `{ ok: false, error }`. */
export async function ask(req: OpenChatRequest | SyncNowRequest | LinkTabRequest | SendRequest | ShowTabRequest | DeleteBranchRequest): Promise<Reply> {
  try {
    return ((await chrome.runtime.sendMessage(req)) as Reply | undefined) ?? { ok: false, error: 'BranchOff’s background worker did not answer. Try again.' };
  } catch {
    return { ok: false, error: 'Could not reach BranchOff’s background worker. Reload the extension.' };
  }
}
