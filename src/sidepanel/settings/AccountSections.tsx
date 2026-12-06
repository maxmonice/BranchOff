import { useEffect, useState, type FormEvent } from 'react';
import { CONSENT_COPY, loadPrefs, savePrefs, type SyncConsent } from '../../auth/prefs';
import { providerLabel } from '../../auth/providers';
import { deleteAccount, sessionInfo, setNewPassword, signOut, updateDisplayName, validPassword, type AccountInfo } from '../../auth/service';
import { markIntentionalSignOut } from '../../auth/useAuth';
import type { AuthState } from '../../auth/useAuth';
import { isConfigured } from '../../auth/config';
import type { StoredState } from '../../storage/schema';
import { AccountSetupNotice } from '../account/AccountPanel';
import { AuthForms } from '../account/AuthForms';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ProviderIcon } from '../components/ProviderIcon';
import { Section, Segmented, Skeleton } from '../components/ui';

const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown');

type Msg = { error: boolean; text: string } | null;
const Feedback = ({ msg }: { msg: Msg }) =>
  msg ? <p className={msg.error ? 'banner' : 'toast'} role={msg.error ? 'alert' : 'status'}>{msg.error ? <span>{msg.text}</span> : msg.text}</p> : null;

/** Wraps the account-bound tabs: not configured, still checking, signed out (sign-in right here), or the content. */
export function AccountGate({ auth, onDone, children }: { auth: AuthState; onDone: () => void; children: (account: AccountInfo) => React.ReactNode }) {
  if (!isConfigured) return <AccountSetupNotice />;
  if (auth.status === 'checking') return <Skeleton rows={4} label="Checking your account" />;
  if (auth.status === 'signedIn' && auth.account) return <>{children(auth.account)}</>;
  return (
    <div className="stack">
      <AuthForms embedded notice={auth.status === 'expired' ? 'Your session ended. Sign in again. Your branches on this device are untouched.' : undefined} onDone={onDone} onCancel={onDone} />
    </div>
  );
}

const Avatar = ({ account, size = '' }: { account: AccountInfo; size?: string }) =>
  account.avatar
    ? <img className={`avatar ${size}`} src={account.avatar} alt="" referrerPolicy="no-referrer" />
    : <span className={`avatar avatar--initial ${size}`} aria-hidden="true">{account.name.slice(0, 1).toUpperCase()}</span>;

export function ProfileTab({ account }: { account: AccountInfo }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.name);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await updateDisplayName(name);
    setBusy(false);
    if (r.ok) { setEditing(false); setMsg({ error: false, text: 'Profile updated.' }); } else setMsg({ error: true, text: r.error });
  };

  return (
    <div className="stack">
      <section className="card hero">
        <Avatar account={account} size="avatar--lg" />
        <div className="hero__text">
          <strong>{account.name}</strong>
          <span>{account.email}</span>
          <span className="pill-status" data-ok={account.verified || undefined}>{account.verified ? 'Verified' : 'Email not verified'}</span>
        </div>
      </section>
      <Feedback msg={msg} />
      <Section title="Display name">
        {editing ? (
          <form className="inline" onSubmit={(e) => void save(e)}>
            <input aria-label="Display name" autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn--accent" disabled={busy || !name.trim() || name.trim() === account.name}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="btn" onClick={() => { setName(account.name); setEditing(false); }}>Cancel</button>
          </form>
        ) : (
          <div className="line"><span>{account.name}</span><button className="btn" onClick={() => setEditing(true)}>Edit profile</button></div>
        )}
      </Section>
      <Section title="Status">
        <dl className="facts">
          <dt>Account</dt><dd>Active</dd>
          <dt>Member since</dt><dd>{when(account.createdAt)}</dd>
        </dl>
      </Section>
    </div>
  );
}

export function AccountTab({ account, onSignedOut }: { account: AccountInfo; onSignedOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [deleting, setDeleting] = useState(false);

  const leave = async (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => {
    markIntentionalSignOut();
    setBusy(true); setMsg(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) onSignedOut(); else setMsg({ error: true, text: r.error ?? ok });
  };

  const methods = account.providers.length ? account.providers : ['email'];
  return (
    <div className="stack">
      <Section title="Account information">
        <dl className="facts">
          <dt>Email</dt><dd>{account.email}</dd>
          <dt>Account ID</dt><dd className="mono">{account.id.slice(0, 8)}…</dd>
        </dl>
      </Section>
      <Section title="Sign-in methods" hint="How you can sign in to this account.">
        <ul className="chips">
          {methods.map((p) => <li key={p}><ProviderIcon id={p} size={16} />{providerLabel(p)}</li>)}
        </ul>
      </Section>
      <Feedback msg={msg} />
      <Section title="Session">
        <div className="line">
          <span>Sign out on this device. Branches stored here are kept.</span>
          <button className="btn" disabled={busy} onClick={() => void leave(signOut, 'Could not sign out.')}>{busy ? 'Signing out…' : 'Sign out'}</button>
        </div>
      </Section>
      <section className="card danger-card">
        <strong>Delete account</strong>
        <p className="note">Permanently deletes your account and everything stored in it. Branches on this device are kept.</p>
        <button className="btn btn--danger" disabled={busy} onClick={() => setDeleting(true)}>Delete account…</button>
      </section>
      <ConfirmDialog
        open={deleting}
        title="Delete your account?"
        body="Your account and all of its cloud data will be permanently deleted. Branches stored on this device stay. This cannot be undone."
        confirmLabel="Delete account"
        onCancel={() => setDeleting(false)}
        onConfirm={() => { setDeleting(false); void leave(deleteAccount, 'Could not delete the account.'); }}
      />
    </div>
  );
}

export function PrivacyTab({ account, state }: { account: AccountInfo | null; state: StoredState }) {
  const [consent, setConsent] = useState<SyncConsent>('off');
  const [expires, setExpires] = useState<number | null | undefined>(undefined);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void loadPrefs().then((p) => setConsent(p.sync)), []);
  useEffect(() => {
    if (!account) return;
    void sessionInfo().then((r) => setExpires(r.ok ? r.expiresAt : null));
  }, [account]);

  const branches = Object.values(state.branches);
  const messages = branches.reduce((n, b) => n + b.messages.length, 0);
  const size = new Blob([JSON.stringify(state)]).size;
  const canChangePassword = !!account && (account.providers.includes('email') || account.providers.length === 0);

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!validPassword(pw)) return setMsg({ error: true, text: 'Use at least 8 characters.' });
    if (pw !== pw2) return setMsg({ error: true, text: 'The two passwords do not match.' });
    setBusy(true); setMsg(null);
    const r = await setNewPassword(pw);
    setBusy(false);
    if (r.ok) { setPw(''); setPw2(''); setMsg({ error: false, text: 'Password changed.' }); } else setMsg({ error: true, text: r.error });
  };

  return (
    <div className="stack">
      <Section title="What may leave this device" hint="Syncing itself is not switched on yet; this records your choice for when it is.">
        <Segmented
          variant="stack"
          label="What to sync"
          value={consent}
          onChange={(k) => { setConsent(k); void savePrefs({ sync: k }); }}
          options={(Object.keys(CONSENT_COPY) as SyncConsent[]).map((k) => ({ id: k, label: CONSENT_COPY[k].title, hint: CONSENT_COPY[k].body }))}
        />
        <p className="note">BranchOff never uploads ChatGPT cookies, tokens or passwords, and never your open tabs.</p>
      </Section>

      <Section title="On this device">
        <dl className="facts">
          <dt>Branches</dt><dd>{branches.length}</dd>
          <dt>Messages</dt><dd>{messages}</dd>
          <dt>Size</dt><dd>{kb(size)}</dd>
          <dt>Cloud backup</dt><dd>Not active</dd>
        </dl>
      </Section>

      {account && (
        <>
          <Section title="Session">
            <dl className="facts">
              <dt>Last sign-in</dt><dd>{when(account.lastSignIn)}</dd>
              <dt>Session renews</dt><dd>{expires === undefined ? 'Checking…' : expires ? new Date(expires * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown'}</dd>
            </dl>
          </Section>
          <Section title="Account security">
            {canChangePassword ? (
              <form className="stack stack--tight" onSubmit={(e) => void changePassword(e)}>
                <label className="field">New password<input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" /></label>
                <label className="field">Confirm password<input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
                <Feedback msg={msg} />
                <div className="actions"><button className="btn btn--accent" disabled={busy || !pw}>{busy ? 'Saving…' : 'Change password'}</button></div>
              </form>
            ) : (
              <p className="note">You sign in with {account.providers.map(providerLabel).join(', ')}, so your password is managed there.</p>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
