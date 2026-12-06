import { useState } from 'react';
import { MAX_NAME_LENGTH, subtreeIds } from '../../services/branches';
import type { StoredState } from '../../storage/schema';
import type { Branch, Role } from '../../types/domain';

interface Props {
  branch: Branch;
  state: StoredState;
  /** True when the active tab is this branch's original conversation. */
  canInsert: boolean;
  /** Puts text in the ChatGPT composer without sending. Resolves to an error message or null. */
  onInsert: (text: string) => Promise<string | null>;
  onBack: () => void;
  onRename: (name: string) => void;
  onToggleArchive: () => void;
  onAddMessage: (role: Role, text: string) => void;
  onBranchFrom: () => void;
  onDelete: () => void;
}

export function BranchDetail(p: Props) {
  const { branch } = p;
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(branch.name);
  const [role, setRole] = useState<Role>('user');
  const [text, setText] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const insert = async (text: string) => {
    const err = await p.onInsert(text);
    setNotice(err ? { error: true, text: err } : { error: false, text: 'Added to the ChatGPT message box. Review it and send it yourself.' });
  };
  const nested = subtreeIds(p.state, branch.id).length - 1;
  const archived = branch.status === 'archived';

  return (
    <section className="detail">
      <button className="btn btn--ghost" onClick={p.onBack}>← Branches</button>

      <div className="card">
        {renaming ? (
          <form
            className="inline"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) { p.onRename(name); setRenaming(false); }
            }}
          >
            <input autoFocus aria-label="Branch name" value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn--primary" type="submit">Save</button>
            <button className="btn" type="button" onClick={() => { setName(branch.name); setRenaming(false); }}>Cancel</button>
          </form>
        ) : (
          <h2>{branch.name} {archived && <span className="tag">Archived</span>}</h2>
        )}
        <p className="note">Local notes branch. Messages are stored in this browser and are not a ChatGPT conversation.</p>
        {branch.anchor.selectedText && <blockquote>{branch.anchor.selectedText}</blockquote>}
        <div className="actions">
          {!renaming && <button className="btn" onClick={() => setRenaming(true)}>Rename</button>}
          <button className="btn" onClick={p.onToggleArchive}>{archived ? 'Restore' : 'Archive'}</button>
          <button className="btn" onClick={p.onBranchFrom}>Branch from here</button>
          <button className="btn btn--danger" onClick={() => setConfirming(true)}>Delete</button>
        </div>
        {confirming && (
          <div className="confirm" role="alertdialog" aria-label="Confirm delete">
            <p>
              Delete “{branch.name}”{nested > 0 && <> and {nested} nested branch{nested > 1 ? 'es' : ''}</>}, including{' '}
              all their messages? This cannot be undone.
            </p>
            <div className="actions">
              <button className="btn" autoFocus onClick={() => setConfirming(false)}>Keep</button>
              <button className="btn btn--danger" onClick={p.onDelete}>Delete permanently</button>
            </div>
          </div>
        )}
      </div>

      <ol className="thread" aria-label="Messages">
        {branch.messages.length === 0 && <li className="empty">No messages yet.</li>}
        {branch.messages.map((m) => (
          <li key={m.id} className={`msg msg--${m.role}`}>
            <span className="msg__role">{m.role === 'user' ? 'You' : 'Assistant'}</span>
            <p>{m.text}</p>
            <button
              className="btn btn--ghost"
              disabled={!p.canInsert}
              title={p.canInsert ? 'Add to the ChatGPT message box (does not send)' : 'Open the original conversation in the active tab to insert'}
              onClick={() => void insert(m.text)}
            >
              Insert in ChatGPT
            </button>
          </li>
        ))}
      </ol>
      {notice && <p className={notice.error ? 'banner' : 'note'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}

      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) { p.onAddMessage(role, text); setText(''); }
        }}
      >
        <div className="seg" role="radiogroup" aria-label="Message author">
          {(['user', 'assistant'] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={role === r} onClick={() => setRole(r)}>
              {r === 'user' ? 'You' : 'Assistant'}
            </button>
          ))}
        </div>
        <textarea rows={3} aria-label="Message text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note or paste a reply" />
        <div className="actions">
          <button className="btn btn--primary" type="submit" disabled={!text.trim()}>Add to branch</button>
        </div>
      </form>
    </section>
  );
}
