import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = {
  signUp: vi.fn(), signInWithPassword: vi.fn(), verifyOtp: vi.fn(), resetPasswordForEmail: vi.fn(), resend: vi.fn(),
  updateUser: vi.fn(), signInWithOAuth: vi.fn(), exchangeCodeForSession: vi.fn(), signOut: vi.fn(), getUser: vi.fn(),
};
const rpc = vi.fn();
vi.mock('./client', () => ({ getClient: () => ({ auth, rpc, from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }) }) }));

const { accountOf, deleteAccount, friendly, signIn, signInWithProvider, signUp, validPassword, verifyCode } = await import('./service');
const { OAUTH_PROVIDERS, providerLabel } = await import('./providers');

const launch = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ type: 'opaqueredirect', ok: false, status: 0 }));
  vi.stubGlobal('chrome', { identity: { getRedirectURL: () => 'https://abc.chromiumapp.org/', launchWebAuthFlow: launch } });
});

describe('email auth', () => {
  it('registration without a session means the email must be verified first', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    expect(await signUp(' Ada ', 'a@b.co', 'longenough')).toEqual({ ok: true, needsVerification: true });
    expect(auth.signUp.mock.calls[0]![0].options.data.display_name).toBe('Ada');
  });
  it('registration that returns a session needs no verification', async () => {
    auth.signUp.mockResolvedValue({ data: { session: {} }, error: null });
    expect(await signUp('A', 'a@b.co', 'longenough')).toMatchObject({ ok: true, needsVerification: false });
  });
  it('invalid credentials and unverified email give actionable messages, not provider jargon', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    expect(await signIn('a@b.co', 'x')).toEqual({ ok: false, error: 'Email or password is incorrect.' });
    expect(friendly(new Error('Email not confirmed'))).toContain('verify your email');
    expect(friendly(new Error('Failed to fetch'))).toContain('Could not reach');
  });
  it('verification and recovery use the emailed code with the right type', async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    await verifyCode('a@b.co', ' 123456 ', 'recovery');
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'a@b.co', token: '123456', type: 'recovery' });
    auth.verifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid' } });
    expect(await verifyCode('a@b.co', '000000', 'signup')).toMatchObject({ ok: false });
  });
  it('password policy', () => {
    expect(validPassword('1234567')).toBe(false);
    expect(validPassword('12345678')).toBe(true);
  });
});

describe('oauth (extension flow)', () => {
  const start = () => auth.signInWithOAuth.mockResolvedValue({ data: { url: 'https://proj.supabase.co/auth/v1/authorize?provider=github' }, error: null });

  it('opens the provider URL in the auth window and exchanges the returned code', async () => {
    start();
    launch.mockResolvedValue('https://abc.chromiumapp.org/?code=the-code');
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    expect(await signInWithProvider('github')).toEqual({ ok: true });
    expect(auth.signInWithOAuth.mock.calls[0]![0]).toMatchObject({ provider: 'github', options: { redirectTo: 'https://abc.chromiumapp.org/', skipBrowserRedirect: true } });
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('the-code');
  });
  it('closing the window is a cancellation, not an error', async () => {
    start();
    launch.mockRejectedValue(new Error('The user did not approve access.'));
    expect(await signInWithProvider('google')).toMatchObject({ ok: false, cancelled: true });
    launch.mockResolvedValue(undefined);
    expect(await signInWithProvider('google')).toMatchObject({ ok: false, cancelled: true });
  });
  it('a provider error is reported and no session is created', async () => {
    start();
    launch.mockResolvedValue('https://abc.chromiumapp.org/?error=access_denied&error_description=Access+denied');
    const r = await signInWithProvider('github');
    expect(r).toMatchObject({ ok: false, error: 'Access denied' });
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
  it('reports Supabase’s real error (e.g. provider disabled) instead of opening a page that cannot load', async () => {
    start();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ type: 'basic', ok: false, status: 400, text: async () => '{"code":400,"msg":"Unsupported provider: provider is not enabled"}' }));
    const r = await signInWithProvider('google');
    expect(r).toMatchObject({ ok: false });
    expect((r as { error: string }).error).toContain('provider is not enabled');
    expect(launch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
  it('explains Chrome’s "could not be loaded" with the redirect-URL checklist', async () => {
    start();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ type: 'opaqueredirect', ok: false, status: 0 }));
    vi.stubGlobal('chrome', { identity: { getRedirectURL: () => 'https://abc.chromiumapp.org/', launchWebAuthFlow: launch } });
    launch.mockRejectedValue(new Error('Authorization page could not be loaded.'));
    const r = await signInWithProvider('google');
    expect((r as { error: string }).error).toContain('Redirect URLs');
    vi.unstubAllGlobals();
  });
  it('a return without a code is rejected', async () => {
    start();
    launch.mockResolvedValue('https://abc.chromiumapp.org/');
    expect(await signInWithProvider('github')).toMatchObject({ ok: false });
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});

describe('account', () => {
  it('deleting calls the server function, then clears only the local session', async () => {
    rpc.mockResolvedValue({ error: null });
    auth.signOut.mockResolvedValue({ error: null });
    expect(await deleteAccount()).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledWith('delete_my_account');
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  it('a failed server deletion does not sign the user out or claim success', async () => {
    rpc.mockResolvedValue({ error: { message: 'permission denied' } });
    expect(await deleteAccount()).toMatchObject({ ok: false });
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  it('maps a user to a profile and lists providers; provider registry is extensible data', () => {
    const a = accountOf({ id: 'u', email: 'a@b.co', user_metadata: { full_name: 'Ada', avatar_url: 'x' }, identities: [{ provider: 'github' }, { provider: 'email' }], email_confirmed_at: '2026-01-01', created_at: 'c', last_sign_in_at: 'l' } as never);
    expect(a).toEqual({ id: 'u', email: 'a@b.co', name: 'Ada', avatar: 'x', providers: ['github', 'email'], verified: true, createdAt: 'c', lastSignIn: 'l' });
    expect(OAUTH_PROVIDERS.map((p) => p.id)).toEqual(['google', 'github']);
    expect(providerLabel('email')).toBe('Email and password');
  });
});
