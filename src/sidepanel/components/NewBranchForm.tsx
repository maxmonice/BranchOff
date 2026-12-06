import { useState, type FormEvent } from 'react';
import { MAX_NAME_LENGTH } from '../../services/branches';
import type { CapturedMessage } from '../../types/messages';

interface Props {
  parentName?: string;
  initialContext?: string;
  /** Surrounding chat messages captured with the selection (used in the starter message). */
  captured?: CapturedMessage[];
  /** `message` is the user's first message for ChatGPT, or null for a notes-only branch. */
  /** Whether "continue in ChatGPT" starts ticked (a user preference). */
  defaultChat?: boolean;
  onCreate: (name: string, description: string, context: string, message: string | null) => void;
  onCancel: () => void;
}

/** A selection becomes the starting title: one line, cut at a word boundary. */
const titleOf = (text: string) => {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= 60) return t;
  const cut = t.slice(0, 60);
  return (cut.includes(' ') ? cut.slice(0, cut.lastIndexOf(' ')) : cut).trim() + '…';
};

export function NewBranchForm({ parentName, initialContext = '', captured = [], defaultChat = true, onCreate, onCancel }: Props) {
  const [name, setName] = useState(() => titleOf(initialContext).slice(0, MAX_NAME_LENGTH));
  const context = initialContext;
  const [chat, setChat] = useState(defaultChat);
  const [message, setMessage] = useState('');
  const [description, setDescription] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onCreate(name, description, context, chat ? message.trim() : null);
  };

  return (
    <form className="sheet glass" onSubmit={submit}>
      <h2>{parentName ? `Branch from “${parentName}”` : 'New branch'}</h2>
      <label>
        Name
        <input autoFocus value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pricing alternatives" />
      </label>
      <label>
        Description <small>(optional)</small>
        <input value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Understanding the use of arrays in this problem" />
      </label>
      <label className="check">
        <input type="checkbox" checked={chat} onChange={(e) => setChat(e.target.checked)} />
        <span>
          Continue this branch in ChatGPT
          <small>Runs in a background tab using your ChatGPT login. You can keep working here.</small>
        </span>
      </label>
      {chat && (
        <label>
          Your message <small>(the only text shown here; BranchOff adds the context for ChatGPT privately)</small>
          <textarea className="starter" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What do you want to ask in this branch?" />
        </label>
      )}
      {captured.length > 0 && (
        <p className="note">Captured with {captured.length} surrounding chat message{captured.length > 1 ? 's' : ''} for reference.</p>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--accent" disabled={!name.trim() || (chat && !message.trim())}>
          {chat ? 'Create and send' : 'Create branch'}
        </button>
      </div>
    </form>
  );
}
