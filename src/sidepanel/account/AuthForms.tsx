import { useState, type FormEvent, type ReactNode } from 'react';
import { OAUTH_PROVIDERS, type OAuthProvider } from '../../auth/providers';
import { requestPasswordReset, resendVerification, setNewPassword, signIn, signInWithProvider, signUp, validPassword, verifyCode } from '../../auth/service';
import { Mark } from '../components/Icon';
import { RedirectUrl } from './AccountPanel';

type View = 'login' | 'signup' | 'verify' | 'forgot' | 'reset';

interface Props {
  /** Why we are here (e.g. the session expired). */
  notice?: string;
  /** Rendered inside the settings page instead of as a full screen. */
  embedded?: boolean;
  onDone: () => void;
  onCancel: () => void;
}

const GLYPH: Record<OAuthProvider, ReactNode> = {
  google: <span className="glyph" aria-hidden="true">G</span>,
  github: (
    <svg className="glyph" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
      <path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.34c-2.23.48-2.7-1.07-2.7-1.07-.36-.93-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.88.87 2.34.66.07-.52.28-.87.5-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.83-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.74.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z" />
    </svg>
  ),
};

/** Sign in, sign up, email verification, and password recovery, in one flow. */
export function AuthForms({ notice, embedded, onDone, onCancel }: Props) {
  const [view, setView] = useState<View>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(notice ?? null);
  const [verifyKind, setVerifyKind] = useState<'signup' | 'recovery'>('signup');

  const go = (v: View) => { setView(v); setError(null); setInfo(null); };
  const attempt = async (label: string, fn: () => Promise<{ ok: boolean; error?: string; cancelled?: boolean }>) => {
    setBusy(label); setError(null); setInfo(null);
    const r = await fn();
    setBusy(null);
    if (!r.ok) { if (!r.cancelled) setError(r.error ?? 'Something went wrong.'); else setInfo(r.error ?? 'Cancelled.'); return false; }
    return true;
  };

  const oauth = (p: OAuthProvider) => async () => { if (await attempt(p, () => signInWithProvider(p))) onDone(); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (view === 'login') {
      if (await attempt('login', () => signIn(email, password))) onDone();
    } else if (view === 'signup') {
      if (!name.trim()) return setError('Please enter your name.');
      if (!validPassword(password)) return setError('Use at least 8 characters for your password.');
      if (password !== confirm) return setError('The passwords do not match.');
      setBusy('signup'); setError(null);
      const r = await signUp(name, email, password);
      setBusy(null);
      if (!r.ok) return setError(r.error);
      if (r.needsVerification) { setVerifyKind('signup'); setCode(''); setView('verify'); setInfo(`We sent a verification email to ${email}.`); }
      else onDone();
    } else if (view === 'forgot') {
      if (await attempt('forgot', () => requestPasswordReset(email))) { setVerifyKind('recovery'); setCode(''); setView('verify'); setInfo(`If ${email} has an account, we sent a reset email.`); }
    } else if (view === 'verify') {
      if (await attempt('verify', () => verifyCode(email, code, verifyKind))) {
        if (verifyKind === 'recovery') { setPassword(''); setConfirm(''); go('reset'); setInfo('Code accepted. Choose a new password.'); }
        else onDone();
      }
    } else if (view === 'reset') {
      if (!validPassword(password)) return setError('Use at least 8 characters for your password.');
      if (password !== confirm) return setError('The passwords do not match.');
      if (await attempt('reset', () => setNewPassword(password))) onDone();
    }
  };

  const heading = { login: 'Welcome back', signup: 'Create your account', verify: 'Check your email', forgot: 'Reset your password', reset: 'Choose a new password' }[view];
  const needsEmail = view === 'login' || view === 'signup' || view === 'forgot';
  const needsPassword = view === 'login' || view === 'signup' || view === 'reset';

  return (
    <div className={embedded ? 'auth auth--embedded' : 'auth'}>
      <form className="auth__card glass" onSubmit={submit} noValidate>
        <div className="auth__brand"><Mark /></div>
        <h2>{heading}</h2>
        {view === 'login' && <p className="auth__sub">Sign in to keep your branches with you.</p>}
        {view === 'signup' && <p className="auth__sub">Your branches stay on this device unless you choose to sync.</p>}

        {info && <p className="note" role="status">{info}</p>}
        {error && <p className="banner" role="alert"><span>{error}</span></p>}

        {(view === 'login' || view === 'signup') && (
          <>
            <div className="auth__providers">
              {OAUTH_PROVIDERS.map((p) => (
                <button key={p.id} type="button" className="btn btn--wide auth__provider" disabled={busy !== null} onClick={() => void oauth(p.id)()}>
                  {GLYPH[p.id]} {busy === p.id ? 'Waiting for ' + p.label + '…' : `Continue with ${p.label}`}
                </button>
              ))}
            </div>
            <details className="trouble">
              <summary>Google or GitHub not returning here?</summary>
              <p className="note">Add this address to Supabase, Authentication, URL Configuration, Redirect URLs:</p>
              <RedirectUrl />
            </details>
            <div className="auth__or"><span>or</span></div>
          </>
        )}

        {view === 'signup' && (
          <label>Name<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></label>
        )}
        {needsEmail && (
          <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoFocus /></label>
        )}
        {view === 'verify' && (
          <label>
            Code from the email
            <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit code" autoFocus />
            <small>{verifyKind === 'signup' ? 'You can also click the link in the email, then sign in here.' : 'Enter the code from the reset email.'}</small>
          </label>
        )}
        {needsPassword && (
          <label>
            {view === 'reset' ? 'New password' : 'Password'}
            <span className="pw">
              <input type={show ? 'text' : 'password'} autoComplete={view === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={view === 'login' ? 'Your password' : 'At least 8 characters'} />
              <button type="button" className="icon-btn pw__toggle" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow((s) => !s)}>{show ? 'Hide' : 'Show'}</button>
            </span>
          </label>
        )}
        {(view === 'signup' || view === 'reset') && (
          <label>Confirm password<input type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        )}

        <button type="submit" className="btn btn--accent auth__submit" disabled={busy !== null}>
          {busy ? 'Please wait…' : { login: 'Sign in', signup: 'Create account', verify: 'Verify', forgot: 'Send reset email', reset: 'Save password' }[view]}
        </button>

        <div className="auth__links">
          {view === 'login' && (<>
            <button type="button" className="link" onClick={() => go('forgot')}>Forgot password?</button>
            <span>New here? <button type="button" className="link" onClick={() => go('signup')}>Create an account</button></span>
          </>)}
          {view === 'signup' && (<>
            <span>Already have an account? <button type="button" className="link" onClick={() => go('login')}>Sign in</button></span>
            <small>By continuing you agree to the Terms and Privacy Policy.</small>
          </>)}
          {view === 'verify' && verifyKind === 'signup' && (
            <button type="button" className="link" disabled={busy !== null} onClick={() => void attempt('resend', () => resendVerification(email)).then((ok) => ok && setInfo('Sent again. Check your inbox.'))}>Resend email</button>
          )}
          {(view === 'forgot' || view === 'verify' || view === 'reset') && <button type="button" className="link" onClick={() => go('login')}>Back to sign in</button>}
        </div>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Not now</button>
      </form>
    </div>
  );
}
