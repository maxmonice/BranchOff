/** Cloud accounts are optional: without a configured Supabase project BranchOff runs local-only, as before. */
const rawUrl: string = import.meta.env.VITE_SUPABASE_URL ?? '';
/** Only the origin counts: a pasted `/rest/v1`, `/auth/v1` or dashboard path would make every API route 404. */
export const supabaseUrl = /^https:\/\/[^/\s]+/.test(rawUrl) ? new URL(rawUrl).origin : '';
export const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
export const isConfigured = /^https:\/\/[^/\s]+/.test(supabaseUrl) && supabaseKey.length > 20;
