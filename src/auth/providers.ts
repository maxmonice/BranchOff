/**
 * Sign-in providers. Adding Apple, Microsoft or Discord later is one entry here (plus enabling it in the
 * Supabase dashboard); the account code does not branch on provider names.
 */
export type OAuthProvider = 'google' | 'github';

export const OAUTH_PROVIDERS: { id: OAuthProvider; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'github', label: 'GitHub' },
];

export const providerLabel = (id: string) =>
  id === 'email' ? 'Email and password' : OAUTH_PROVIDERS.find((p) => p.id === id)?.label ?? id;
