import { useRef, useState, type KeyboardEvent } from 'react';
import type { Role } from '../../types/domain';
import { Icon } from './Icon';

interface Props {
  onAdd: (role: Role, text: string) => void;
  /** Present when the branch has a ChatGPT session: messages can be sent to it. */
  onSend?: (text: string) => void;
  /** Why sending is paused right now (e.g. the assistant is replying), or undefined. */
  sendBlocked?: string;
}

type Mode = 'send' | 'you' | 'assistant';

/** Floating glass input. With a ChatGPT session, Enter sends to it; otherwise it adds a note. */
export function Composer({ onAdd, onSend, sendBlocked }: Props) {
  const [mode, setMode] = useState<Mode>(onSend ? 'send' : 'you');
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const m: Mode = !onSend && mode === 'send' ? 'you' : mode;
  const blocked = m === 'send' && !!sendBlocked;

  const grow = () => {
    const el = area.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }
  };
  const submit = () => {
    if (!text.trim() || blocked) return;
    if (m === 'send') onSend!(text);
    else onAdd(m === 'you' ? 'user' : 'assistant', text);
    setText('');
    requestAnimationFrame(grow);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };
  const modes: [Mode, string][] = onSend ? [['send', 'ChatGPT'], ['you', 'Note'], ['assistant', 'Reply note']] : [['you', 'You'], ['assistant', 'Assistant']];

  return (
    <form className="composer glass" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <textarea
        ref={area}
        rows={1}
        aria-label="Message text"
        placeholder={m === 'send' ? 'Message ChatGPT…' : 'Add a note or paste a reply…'}
        value={text}
        onChange={(e) => { setText(e.target.value); grow(); }}
        onKeyDown={onKey}
      />
      <div className="composer__row">
        <div className="seg" role="radiogroup" aria-label="Where this goes">
          {modes.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={m === k} onClick={() => setMode(k)}>{label}</button>
          ))}
        </div>
        <span className="composer__hint">{blocked ? sendBlocked : m === 'send' ? 'Enter to send' : 'Enter to add'}</span>
        <button className="send" type="submit" aria-label={m === 'send' ? 'Send to ChatGPT' : 'Add to branch'} disabled={!text.trim() || blocked}>
          <Icon name="up" />
        </button>
      </div>
    </form>
  );
}
