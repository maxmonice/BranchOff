import { useState } from 'react';
import { redirectUrl } from '../../auth/service';

/** Shown when the build has no cloud project: say exactly what to do instead of a dead sign-in form. */
export function AccountSetupNotice() {
  return (
    <div className="stack">
      <section className="card">
        <h2>Cloud accounts are off</h2>
        <p className="note">This build has no cloud project configured, so BranchOff runs on this device only. Nothing is uploaded.</p>
        <p className="note">To enable accounts: create a Supabase project, copy <code>.env.example</code> to <code>.env.local</code>, fill in the project URL and anon key, and rebuild. Then add this exact address to Supabase under Authentication, URL Configuration, Redirect URLs:</p>
        <RedirectUrl />
      </section>
    </div>
  );
}

/** The address Chrome returns OAuth sign-ins to; it must be in Supabase's allowed Redirect URLs. */
export function RedirectUrl() {
  const url = redirectUrl();
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); }
    setTimeout(() => setCopied(null), 2000);
  };
  return (
    <div className="redirect-row">
      <code className="redirect">{url}</code>
      <button type="button" className="btn" onClick={() => void copy()}>{copied === true ? 'Copied' : copied === false ? 'Select and copy' : 'Copy'}</button>
    </div>
  );
}
