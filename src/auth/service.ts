import type { Session, User } from '@supabase/supabase-js';
import { supabaseKey } from './config';
import { getClient } from './client';
import type { OAuthProvider } from './providers';

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; cancelled?: boolean };

/** Turns provider/network errors into messages a person can act on. */
export function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? '');
  const m = msg.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (m.includes('email not confirmed')) return 'Please verify your email first. Check your inbox for the link or code.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'An account with this email already exists. Try signing in.';
  if (m.includes('password should be') || m.includes('weak password')) return 'Choose a stronger password (at least 8 characters).';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Please wait a minute and try again.';
  if (m.includes('expired') || m.includes('invalid') && m.includes('token')) return 'That code is invalid or has expired. Request a new one.';
  if (m.includes('fetch') || m.includes('network') || m.includes('failed to')) return 'Could not reach the account service. Check your connection.';
  return msg || 'Something went wrong. Please try again.';
}

async function run<T extends object>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await fn()) };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}

const check = (error: { message: string } | null) => { if (error) throw new Error(error.message); };

export const validPassword = (p: string) => p.length >= 8;

export const signUp = (name: string, email: string, password: string) =>
  run(async () => {
    const { data, error } = await getClient().auth.signUp({ email, password, options: { data: { display_name: name.trim() } } });
    check(error);
    // With email verification on, no session is returned until the address is confirmed.
    return { needsVerification: !data.session };
  });

export const signIn = (email: string, password: string) =>
  run(async () => check((await getClient().auth.signInWithPassword({ email, password })).error) ?? {});

/** Confirm an emailed 6-digit code. `signup` verifies the address; `recovery` allows setting a new password. */
export const verifyCode = (email: string, token: string, type: 'signup' | 'recovery') =>
  run(async () => check((await getClient().auth.verifyOtp({ email, token: token.trim(), type })).error) ?? {});

export const requestPasswordReset = (email: string) =>
  run(async () => check((await getClient().auth.resetPasswordForEmail(email)).error) ?? {});

export const resendVerification = (email: string) =>
  run(async () => check((await getClient().auth.resend({ type: 'signup', email })).error) ?? {});

export const setNewPassword = (password: string) =>
  run(async () => check((await getClient().auth.updateUser({ password })).error) ?? {});

/** The URL the provider returns to. Add this exact value to Supabase > Authentication > URL Configuration. */
// getRedirectURL needs the `identity` permission, which is only in the manifest once a project is configured;
// the address itself is always https://<extension id>.chromiumapp.org/.
export const redirectUrl = () => chrome.identity?.getRedirectURL() ?? `https://${chrome.runtime.id}.chromiumapp.org/`;

/**
 * Supabase answers a bad authorize request (provider disabled, missing client id, bad redirect) with a JSON error
 * that Chrome's auth window would only report as "could not be loaded". Ask once without following redirects:
 * a 3xx means "go to the provider" (fine); a 4xx/5xx carries the real reason. Network trouble is not fatal here.
 */
async function probeAuthorize(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { redirect: 'manual' });
    if (r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400) || r.ok) return null;
    const body = (await r.text()).slice(0, 300);
    let reason = body;
    try { const j = JSON.parse(body) as { msg?: string; error_description?: string; message?: string }; reason = j.msg ?? j.error_description ?? j.message ?? body; } catch { /* not JSON */ }
    const at = new URL(url);
    return `Supabase refused the sign-in request (HTTP ${r.status}): ${reason || 'no details'} [${at.origin}${at.pathname}]`;
  } catch {
    return null;
  }
}

/**
 * OAuth in an extension: Supabase builds the provider URL (with PKCE challenge and state), Chrome opens it in
 * its own auth window, and the returned `code` is exchanged for a session together with the stored verifier.
 */
export const signInWithProvider = async (provider: OAuthProvider): Promise<Result> => {
  try {
    const client = getClient();
    const { data, error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: redirectUrl(), skipBrowserRedirect: true } });
    check(error);
    if (!data.url) throw new Error('The sign-in provider did not return a link.');
    // The gateway of some projects insists on the (public) anon key even for the browser-facing authorize URL.
    const authorizeUrl = new URL(data.url);
    if (supabaseKey && !authorizeUrl.searchParams.has('apikey')) authorizeUrl.searchParams.set('apikey', supabaseKey);
    const refused = await probeAuthorize(authorizeUrl.toString());
    if (refused) return { ok: false, error: refused };
    let returned: string | undefined;
    try {
      returned = await chrome.identity.launchWebAuthFlow({ url: authorizeUrl.toString(), interactive: true });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e ?? '');
      if (/did not approve|cancel|closed|user/i.test(m)) return { ok: false, cancelled: true, error: 'Sign-in was cancelled.' };
      if (/could not be loaded/i.test(m))
        return { ok: false, error: `Chrome: “${m}”. This means the page the sign-in ended on did not load. Usually the redirect URL ${redirectUrl()} is missing from Supabase > Authentication > URL Configuration > Redirect URLs (Supabase then falls back to its Site URL), or the provider’s callback is wrong.` };
      throw e;
    }
    if (!returned) return { ok: false, cancelled: true, error: 'Sign-in was cancelled.' };
    const u = new URL(returned);
    const failure = u.searchParams.get('error_description') ?? new URLSearchParams(u.hash.slice(1)).get('error_description');
    if (failure) throw new Error(failure);
    const code = u.searchParams.get('code');
    if (!code) throw new Error('The provider did not return an authorization code.');
    check((await client.auth.exchangeCodeForSession(code)).error);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
};

/** When the current session's access token expires (it refreshes itself while the panel is open). */
export const sessionInfo = () =>
  run(async () => ({ expiresAt: (await getClient().auth.getSession()).data.session?.expires_at ?? null }));

export const signOut = () => run(async () => check((await getClient().auth.signOut()).error) ?? {});

/** Deletes the account and all its cloud data (server-side function, cascades), then clears the local session. Local branches stay. */
export const deleteAccount = () =>
  run(async () => {
    const client = getClient();
    check((await client.rpc('delete_my_account')).error);
    await client.auth.signOut({ scope: 'local' });
    return {};
  });

export const updateDisplayName = (name: string) =>
  run(async () => {
    const client = getClient();
    check((await client.auth.updateUser({ data: { display_name: name.trim() } })).error);
    const { data } = await client.auth.getUser();
    if (data.user) check((await client.from('profiles').update({ display_name: name.trim() }).eq('user_id', data.user.id)).error);
    return {};
  });

export interface AccountInfo {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
  providers: string[];
  verified: boolean;
  createdAt: string | null;
  lastSignIn: string | null;
}

export function accountOf(user: User): AccountInfo {
  const meta = user.user_metadata ?? {};
  return {
    id: user.id,
    email: user.email ?? '',
    name: (meta.display_name ?? meta.full_name ?? meta.name ?? user.email?.split('@')[0] ?? 'You') as string,
    avatar: (meta.avatar_url ?? meta.picture ?? null) as string | null,
    providers: [...new Set((user.identities ?? []).map((i) => i.provider))],
    verified: !!user.email_confirmed_at,
    createdAt: user.created_at ?? null,
    lastSignIn: user.last_sign_in_at ?? null,
  };
}

export type { Session };
