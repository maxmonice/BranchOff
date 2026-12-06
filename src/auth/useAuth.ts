import { useCallback, useEffect, useState } from 'react';
import { getClient } from './client';
import { isConfigured } from './config';
import { accountOf, type AccountInfo } from './service';

/**
 * unconfigured: no Supabase project in this build (local-only)
 * checking: restoring a stored session
 * signedOut / signedIn
 * expired: a session existed and ended on its own (expiry, revoked elsewhere); local data is untouched
 */
export type AuthStatus = 'unconfigured' | 'checking' | 'signedOut' | 'signedIn' | 'expired';

export interface AuthState {
  status: AuthStatus;
  account: AccountInfo | null;
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ status: isConfigured ? 'checking' : 'unconfigured', account: null });

  const apply = useCallback((user: Parameters<typeof accountOf>[0] | null, event?: string) => {
    setState((prev) => {
      if (user) return { status: 'signedIn', account: accountOf(user) };
      // SIGNED_OUT after having been signed in, without us asking, means the session ended on its own.
      return { status: prev.status === 'signedIn' && event === 'SIGNED_OUT' && !userInitiatedSignOut ? 'expired' : 'signedOut', account: null };
    });
    userInitiatedSignOut = false;
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    const client = getClient();
    let alive = true;
    client.auth.getSession().then(
      ({ data }) => alive && apply(data.session?.user ?? null),
      () => alive && apply(null),
    );
    const { data } = client.auth.onAuthStateChange((event, session) => alive && apply(session?.user ?? null, event));
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, [apply]);

  return state;
}

let userInitiatedSignOut = false;
/** Call right before an intentional sign-out so it is not reported as an expired session. */
export const markIntentionalSignOut = () => { userInitiatedSignOut = true; };
