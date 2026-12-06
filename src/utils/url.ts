/**
 * Canonical key for a ChatGPT conversation (origin + path, no query/hash), or
 * null when the URL is not a specific conversation (home page, other sites).
 */
export function conversationUrlOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname !== 'chatgpt.com' || !/\/c\/[\w-]+\/?$/.test(u.pathname)) return null;
    return u.origin + u.pathname.replace(/\/$/, '');
  } catch {
    return null;
  }
}
