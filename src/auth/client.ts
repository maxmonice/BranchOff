import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isConfigured, supabaseKey, supabaseUrl } from './config';

const PREFIX = 'branchoff:auth:';

/** Supabase persists its session (and the PKCE verifier) through this: extension storage, not localStorage. */
const storage = {
  getItem: async (key: string) => ((await chrome.storage.local.get(PREFIX + key))[PREFIX + key] as string | undefined) ?? null,
  setItem: (key: string, value: string) => chrome.storage.local.set({ [PREFIX + key]: value }),
  removeItem: (key: string) => chrome.storage.local.remove(PREFIX + key),
};

let client: SupabaseClient | null = null;

/** Only the project URL and the public anon key are used here; row-level security does the protecting. */
export function getClient(): SupabaseClient {
  if (!isConfigured) throw new Error('Cloud accounts are not configured for this build.');
  client ??= createClient(supabaseUrl, supabaseKey, {
    auth: { storage, flowType: 'pkce', autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  });
  return client;
}
