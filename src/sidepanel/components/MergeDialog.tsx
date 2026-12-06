import { useEffect, useState } from 'react';
import { composeMerge } from '../../services/merge';
import type { Branch, Message } from '../../types/domain';
import { useModal } from '../hooks/useModal';
import { Icon } from './Icon';

interface Props {
  open: boolean;
  branch: Branch;
  messages: Message[];
  /** True when the active tab is the branch's original conversation. */
  canInsert: boolean;
  /** Puts text in the ChatGPT composer without sending. Resolves to an error message or null. */
  onInsert: (text: string) => Promise<string | null>;
  onClose: () => void;
}

export function MergeDialog({ open, branch, messages, canInsert, onInsert, onClose }: Props) {
  const modal = useModal(open, onClose);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ error: boolean; text: string } | null>(null);

  // Rebuild the preview each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setText(composeMerge(branch.name, messages));
    setResult(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const insert = async () => {
    setBusy(true);
    const err = await onInsert(text);
    setBusy(false);
    setResult(err ? { error: true, text: err } : { error: false, text: 'Added to the ChatGPT message box. Review it there and send it yourself.' });
  };
  const done = result !== null && !result.error;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setResult({ error: false, text: 'Copied. Paste it wherever you want it.' }); }
    catch { setResult({ error: true, text: 'Could not copy. Your browser blocked clipboard access.' }); }
  };

  return (
    <dialog className="modal" aria-labelledby="merge-title" {...modal}>
      <div className="modal__body">
        <h2 id="merge-title">Merge into main conversation</h2>
        <p>
          {messages.length === 0
            ? 'This branch has no messages yet, so only a reference line will be added.'
            : `${messages.length} message${messages.length > 1 ? 's' : ''} from “${branch.name}”.`}{' '}
          Edit the text below before inserting.
        </p>
        <textarea aria-label="Merge preview (editable)" value={text} onChange={(e) => setText(e.target.value)} disabled={done} />
        <p className="note">BranchOff only places this in ChatGPT’s message box. Nothing is sent until you press send there.</p>
        {!canInsert && <p className="note">To insert directly, open the original ChatGPT conversation in the active tab. You can always copy the text.</p>}
        {result && <p className={result.error ? 'banner' : 'ok-note'} role={result.error ? 'alert' : 'status'}>{result.error ? <span>{result.text}</span> : result.text}</p>}
        <div className="modal__foot">
          <button className="btn" onClick={onClose}>{done ? 'Close' : 'Cancel'}</button>
          {!done && !canInsert && <button className="btn" disabled={!text.trim()} onClick={() => void copy()}>Copy text</button>}
          {!done && (
            <button className="btn btn--accent" disabled={!canInsert || busy || !text.trim()} onClick={() => void insert()}>
              <Icon name="merge" /> {busy ? 'Inserting…' : 'Insert into message box'}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
