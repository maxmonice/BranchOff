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

/** ChatGPT's conversation id (the segment after /c/), or null. */
export function conversationIdOf(url: string | undefined): string | null {
  const key = conversationUrlOf(url);
  return key ? key.split('/c/')[1] ?? null : null;
}
