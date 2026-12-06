import { useState } from 'react';
import type { Branch, SyncState } from '../../types/domain';
import { ago } from './BranchTree';

export const SYNC_LABEL: Record<SyncState, string> = {
  synced: 'Synced',
  syncing: 'Syncing',
  attention: 'Needs attention',
  idle: 'Not connected',
};

export function SyncChip({ state }: { state: SyncState }) {
  return <span className="chip" data-sync={state}>{SYNC_LABEL[state]}</span>;
}

interface Props {
  branch: Branch;
  /** Active tab is a ChatGPT conversation other than the main one (it can be linked as this side chat). */
  canLinkHere: boolean;
  /** Each action resolves to an error message, or null on success. */
  onOpen: (message?: string) => Promise<string | null>;
  onSync: () => Promise<string | null>;
  onLink: () => Promise<string | null>;
  onCopySeed: () => Promise<string | null>;
  onShowTab: () => Promise<string | null>;
}

const CONNECTION = { connected: 'Connected', connecting: 'Connecting…', disconnected: 'Disconnected' } as const;

/** The branch's real ChatGPT session (a background tab): its status, plus recovery actions. */
export function ChatLinkCard({ branch, canLinkHere, onOpen, onSync, onLink, onCopySeed, onShowTab }: Props) {
  const chat = branch.chat;
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const [starter, setStarter] = useState<string | null>(null); // set while the user reviews the starter message

  const run = (name: string, fn: () => Promise<string | null>, ok: string) => async () => {
    setBusy(name);
    setFeedback(null);
    const err = await fn();
    setBusy(null);
    setFeedback(err ? { error: true, text: err } : { error: false, text: ok });
  };

  if (!chat) {
    return (
      <section className="origin" aria-label="ChatGPT side chat">
        <span className="origin__label">ChatGPT side chat</span>
        {starter === null ? (
          <>
            <p className="note">This branch is notes only. You can continue it in a real ChatGPT conversation that runs in a background tab.</p>
            <div className="actions chat-actions">
              <button className="btn btn--accent" onClick={() => setStarter('')}>Continue in ChatGPT…</button>
            </div>
          </>
        ) : (
          <>
            <label className="field">
              Your message <small>(sent to ChatGPT automatically)</small>
              <textarea className="starter" value={starter} onChange={(e) => setStarter(e.target.value)} placeholder="What do you want to ask?" />
            </label>
            <div className="actions chat-actions">
              <button className="btn" onClick={() => setStarter(null)} disabled={busy !== null}>Cancel</button>
              <button className="btn btn--accent" disabled={busy !== null || !starter.trim()} onClick={run('open', () => onOpen(starter), 'Started in a background tab.')}>
                Start and send
              </button>
            </div>
          </>
        )}
        {feedback?.error && <p className="banner" role="alert"><span>{feedback.text}</span></p>}
      </section>
    );
  }

  const showRecovery = chat.state === 'attention' || chat.state === 'idle';
  return (
    <section className="origin" aria-label="ChatGPT side chat">
      <div className="chat-head">
        <span className="origin__label">ChatGPT side chat</span>
        <SyncChip state={busy === 'sync' ? 'syncing' : chat.state} />
        <span className="chip" data-conn={chat.connection ?? 'disconnected'}>{CONNECTION[chat.connection ?? 'disconnected']}</span>
        {chat.lastSyncAt && <span className="note">last sync {ago(chat.lastSyncAt)}</span>}
      </div>
      {chat.state === 'attention' && chat.reason && <p className="banner" role="alert"><span>{chat.reason}</span></p>}
      {chat.needsUser && (
        <div className="actions chat-actions">
          <button className="btn btn--accent" disabled={busy !== null} onClick={run('show', onShowTab, 'Showing the ChatGPT tab.')}>Show ChatGPT tab</button>
        </div>
      )}
      {chat.state === 'idle' && <p className="note">Not connected. Everything captured so far is kept here. Sending a message reconnects it in the background.</p>}
      <div className="actions chat-actions">
        {chat.connection !== 'connected' && (
          <button className="btn" disabled={busy !== null} onClick={run('open', () => onOpen(), 'Reconnected in the background.')}>Reconnect</button>
        )}
        <button className="btn btn--ghost" disabled={busy !== null} onClick={run('show', onShowTab, 'Showing the ChatGPT tab.')}>Show ChatGPT tab</button>
      </div>
      {feedback && <p className={feedback.error ? 'banner' : 'note'} role={feedback.error ? 'alert' : 'status'}>{feedback.error ? <span>{feedback.text}</span> : feedback.text}</p>}
      <details className="trouble">
        <summary>Troubleshooting</summary>
        <div className="actions chat-actions">
          <button className="btn" disabled={busy !== null || chat.state === 'idle'} onClick={run('sync', onSync, 'Sync requested.')}>Sync now</button>
          {showRecovery && (
            <button className="btn" disabled={busy !== null || !canLinkHere} title={canLinkHere ? undefined : 'Open the side chat conversation in the active tab first'} onClick={run('link', onLink, 'Linked this tab. Syncing…')}>
              Link current tab
            </button>
          )}
          <button className="btn btn--ghost" disabled={busy !== null} onClick={run('copy', onCopySeed, 'Starter message copied.')}>Copy starter message</button>
        </div>
        <p className="note">Hidden tabs can be slowed or paused by Chrome; BranchOff reconnects when you send. Captured history is never deleted when a tab closes.</p>
      </details>
    </section>
  );
}
