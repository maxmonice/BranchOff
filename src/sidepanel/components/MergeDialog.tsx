import { useEffect, useMemo, useState } from 'react';
import { branchLink, composeMerge } from '../../services/merge';
import type { Branch, Message } from '../../types/domain';
import { useModal } from '../hooks/useModal';
import { Icon } from './Icon';

interface Props {
  open: boolean;
  branch: Branch;
  /** The messages being merged (the ticked ones, or the whole branch). */
  messages: Message[];
  /**
   * Puts the text into the original conversation; `send` also submits it there and waits for ChatGPT's page to show it.
   * Resolves to an error message, or null on success.
   */
  onDeliver: (text: string, send: boolean) => Promise<string | null>;
  onClose: () => void;
}

type Result = { error: boolean; text: string } | null;

export function MergeDialog({ open, branch, messages, onDeliver, onClose }: Props) {
  const [busy, setBusy] = useState<'send' | 'insert' | null>(null);
  const modal = useModal(open, () => { if (!busy) onClose(); });
  const built = useMemo(
    () => composeMerge(branch, branch.messages, messages, branchLink(chrome.runtime.id, branch.id)),
    [branch, messages],
  );
  const [text, setText] = useState('');
  const [result, setResult] = useState<Result>(null);

  // Rebuild the preview each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setText(built.text);
    setResult(null);
    setBusy(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = result !== null && !result.error;
  const empty = built.exchanges === 0;
  const tooLong = text.length > 100_000;
  const blocked = busy !== null || empty || !text.trim() || tooLong;

  // `busy` is set before the first await, so a second click can never start a second delivery.
  const deliver = async (send: boolean) => {
    if (busy) return;
    setBusy(send ? 'send' : 'insert');
    setResult(null);
    const err = await onDeliver(text, send);
    setBusy(null);
    setResult(err
      ? { error: true, text: err }
      : { error: false, text: send ? 'Sent to your original ChatGPT conversation. ChatGPT is replying there now.' : 'Added to the message box of your original conversation. Review it there and send it yourself.' });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setResult({ error: false, text: 'Copied.' }); }
    catch { setResult({ error: true, text: 'Could not copy. Your browser blocked clipboard access.' }); }
  };

  return (
    <dialog className="modal" aria-labelledby="merge-title" aria-busy={busy !== null} {...modal}>
      <div className="modal__body">
        <h2 id="merge-title">Merge to chat</h2>
        {empty ? (
          <p>This branch has no messages yet, so there is nothing to merge. Ask a question here first.</p>
        ) : (
          <>
            <p>
              Recreates {built.exchanges === 1 ? 'this question and answer' : `these ${built.exchanges} questions and answers`} in your original ChatGPT conversation,
              with a reference to branch “{branch.name}”. Edit the message before sending.
            </p>
            <textarea aria-label="Merge message (editable)" value={text} onChange={(e) => setText(e.target.value)} disabled={done || busy !== null} />
            <p className="note">
              {text.length.toLocaleString()} characters.
              {built.omitted > 0 && ` Long answers were shortened by ${built.omitted.toLocaleString()} characters to fit ChatGPT’s limit.`}
              {tooLong && ' This is too long for ChatGPT; shorten it.'}
            </p>
            <p className="note">
              ChatGPT cannot open BranchOff links, so the question, the answer and the needed context are written into the message itself. The link only lets you open the branch again in BranchOff. Your branch is not changed.
            </p>
          </>
        )}
        {result && <p className={result.error ? 'banner' : 'ok-note'} role={result.error ? 'alert' : 'status'}>{result.error ? <span>{result.text}</span> : result.text}</p>}
        <div className="modal__foot">
          <button className="btn" disabled={busy !== null} onClick={onClose}>{done ? 'Close' : 'Cancel'}</button>
          {!done && !empty && <button className="btn" disabled={blocked} onClick={() => void copy()}>Copy</button>}
          {!done && !empty && <button className="btn" disabled={blocked} onClick={() => void deliver(false)}>{busy === 'insert' ? 'Adding…' : 'Insert only'}</button>}
          {!done && !empty && (
            <button className="btn btn--accent" disabled={blocked} aria-busy={busy === 'send'} onClick={() => void deliver(true)}>
              {busy === 'send' ? <span className="spinner spinner--sm" aria-hidden="true" /> : <Icon name="merge" />} {busy === 'send' ? 'Sending…' : 'Send to ChatGPT'}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
