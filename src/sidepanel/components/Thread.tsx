import type { ReactNode } from 'react';
import { deliveryOf } from '../../services/chat';
import type { Branch } from '../../types/domain';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';
import { Markdown } from '../markdown/Markdown';

interface Props {
  branch: Branch;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  /** Rendered above the origin card (the ChatGPT side-chat card). */
  top?: ReactNode;
  /** Retry a message whose delivery failed (the page is checked first, so nothing is sent twice). */
  onRetry?: (messageId: string) => void;
}

export function Thread({ branch, selected, onToggle, onToggleAll, top, onRetry }: Props) {
  const { messages, anchor } = branch;
  const now = Date.now();
  return (
    <div className="column">
      {top}
      <section className="origin" aria-label="Where this branch started">
        <span className="origin__label">Started from</span>
        {branch.description && <p className="note">{branch.description}</p>}
        {anchor.selectedText ? <blockquote>{anchor.selectedText}</blockquote> : <p className="note">No starting text.</p>}
        <p className="note">
          {anchor.context.length > 0 && `${anchor.context.length} surrounding messages captured. `}
          {branch.chat
            ? 'Messages from the ChatGPT side chat are copied here. The conversation itself stays in ChatGPT.'
            : 'Notes-only branch: stored in this browser, not a ChatGPT conversation.'}
        </p>
      </section>

      {messages.length > 0 && (
        <div className="tools">
          <button className="btn btn--ghost" onClick={onToggleAll}>
            {selected.size === messages.length ? 'Clear selection' : 'Select all for merge'}
          </button>
        </div>
      )}

      {messages.length === 0 ? (
        <EmptyState compact title="Nothing here yet">Add a note below to start this branch’s own history.</EmptyState>
      ) : (
        <ol className="thread" aria-label="Messages">
          {messages.map((m) => (
            <li key={m.id} className={`msg msg--${m.role}`} data-selected={selected.has(m.id)}>
              <label className="pick">
                <input type="checkbox" checked={selected.has(m.id)} onChange={() => onToggle(m.id)} />
                <span className="tick"><Icon name="check" /></span>
                <span className="sr-only">Select this message for merge</span>
              </label>
              <div className="msg__body">
                <span className="msg__role">
                  {m.role === 'user' ? 'You' : 'Assistant'}
                  {branch.chat && <> · {m.synced || m.delivery ? 'ChatGPT' : 'note'}</>}
                </span>
                {m.role === 'assistant'
                  ? <Markdown text={m.md ?? m.text} />
                  : <p>{m.shown ?? m.text}</p>}
                {(() => {
                  const d = deliveryOf(m, now);
                  if (d === 'sending') return <span className="msg__state" role="status">Sending…</span>;
                  if (d === 'sent') return <span className="msg__state" role="status">Sent · waiting for ChatGPT to confirm</span>;
                  if (d === 'failed') {
                    return (
                      <span className="msg__state msg__state--failed" role="alert">
                        Not sent{m.error ? `: ${m.error}` : ''}
                        {onRetry && <button type="button" className="link" onClick={() => onRetry(m.id)}>Retry</button>}
                      </span>
                    );
                  }
                  return null;
                })()}
              </div>
            </li>
          ))}
        </ol>
      )}

      {branch.chat?.generating && (
        <div className="msg msg--assistant msg--live" role="status" aria-live="polite">
          <div className="msg__body">
            <span className="msg__role thinking"><span className="dots" aria-hidden="true"><i /><i /><i /></span> ChatGPT is replying</span>
            {branch.chat.preview && <Markdown text={branch.chat.preview} streaming />}
          </div>
        </div>
      )}
    </div>
  );
}
