import { useEffect, useRef, useState } from 'react';
import { subtreeIds } from '../../services/branches';
import { remoteCount } from '../../services/deletion';
import type { StoredState } from '../../storage/schema';
import type { Branch, Role } from '../../types/domain';
import { BranchHeader } from './BranchHeader';
import { Composer } from './Composer';
import { ChatLinkCard } from './ChatLinkCard';
import { ConfirmDialog } from './ConfirmDialog';
import { MergeDialog } from './MergeDialog';
import { Thread } from './Thread';

interface Props {
  branch: Branch;
  state: StoredState;
  canInsert: boolean;
  onInsert: (text: string) => Promise<string | null>;
  onMenu: () => void;
  onRename: (name: string) => void;
  onToggleArchive: () => void;
  onAddMessage: (role: Role, text: string) => void;
  onBranchFrom: () => void;
  /** Deletes remote ChatGPT conversations first; resolves to an error message, or null when everything was removed. */
  onDelete: () => Promise<string | null>;
  onRemoveLocally: () => Promise<string | null>;
  onCancelDelete: () => Promise<string | null>;
  onShowTabFor: (branchId: string) => Promise<string | null>;
  onMerged: () => void;
  canLinkHere: boolean;
  onOpenChat: (starter?: string) => Promise<string | null>;
  onSend: (text: string) => Promise<string | null>;
  onRetry: (messageId: string) => Promise<string | null>;
  onShowTab: () => Promise<string | null>;
  onSyncNow: () => Promise<string | null>;
  onLinkTab: () => Promise<string | null>;
  onCopySeed: () => Promise<string | null>;
}

export function BranchView(p: Props) {
  const { branch } = p;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [merging, setMerging] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);

  // Opening another branch starts with a clean selection.
  useEffect(() => setSelected(new Set()), [branch.id]);
  // Follow new messages.
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [branch.id, branch.messages.length]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((s) => (s.size === branch.messages.length ? new Set() : new Set(branch.messages.map((m) => m.id))));

  // Merge what is ticked, or the whole branch when nothing is. Branch order is kept.
  const picked = branch.messages.filter((m) => selected.has(m.id));
  const toMerge = picked.length > 0 ? picked : branch.messages;
  const nested = subtreeIds(p.state, branch.id).length - 1;
  const remote = remoteCount(p.state, branch.id);
  const awaiting = Object.values(p.state.branches).find((b) => b.deletion?.status === 'awaiting');
  const parent = branch.parentBranchId ? p.state.branches[branch.parentBranchId]?.name ?? 'main' : 'main';

  // The header and composer float over the scroller; keep its padding in step with their heights.
  useEffect(() => {
    const s = stage.current, t = top.current, d = dock.current;
    if (!s || !t || !d) return;
    const sync = () => {
      s.style.setProperty('--top-h', `${t.offsetHeight}px`);
      s.style.setProperty('--dock-h', `${d.offsetHeight}px`);
    };
    const ro = new ResizeObserver(sync);
    ro.observe(t);
    ro.observe(d);
    sync();
    return () => ro.disconnect();
  }, []);

  const runDelete = async (fn: () => Promise<string | null>) => {
    setBusyDelete(true);
    setDeleteError(await fn());
    setBusyDelete(false);
  };

  return (
    <>
      {(awaiting || busyDelete) && (
        <div className="working" role="alertdialog" aria-live="assertive" aria-label="Delete in ChatGPT">
          <div className="working__card glass">
            {busyDelete ? <span className="spinner" aria-hidden="true" /> : null}
            {busyDelete ? (
              <>
                <strong>Checking with ChatGPT…</strong>
                <p>Opening the conversation to see whether it is gone.</p>
              </>
            ) : (
              <>
                <strong>Delete “{awaiting!.name}” in ChatGPT</strong>
                <ol className="steps">
                  <li>Open the ChatGPT tab (button below).</li>
                  <li>Click <b>⋯</b> next to the chat title, then <b>Delete</b>, then confirm.</li>
                  <li>Come back here and press <b>I’ve deleted it</b>.</li>
                </ol>
                {awaiting!.deletion?.error && <p className="banner" role="alert"><span>{awaiting!.deletion.error}</span></p>}
                <div className="actions chat-actions">
                  <button className="btn" onClick={() => void p.onShowTabFor(awaiting!.id)}>Show ChatGPT tab</button>
                  <button className="btn btn--accent" onClick={() => void runDelete(p.onDelete)}>I’ve deleted it</button>
                </div>
                <div className="actions chat-actions">
                  <button className="btn btn--ghost" onClick={() => void runDelete(p.onCancelDelete)}>Cancel</button>
                  <button className="btn btn--ghost" onClick={() => void runDelete(p.onRemoveLocally)}>Remove from BranchOff only</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {deleteError && <p className="banner" role="alert"><span>{deleteError}</span><button className="icon-btn" aria-label="Dismiss" onClick={() => setDeleteError(null)}>×</button></p>}
      <div className="stage" ref={stage}>
        <div className="scroll" ref={scroller}>
          <Thread
            branch={branch}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            onRetry={(id) => void p.onRetry(id)}
            top={
              <>
              {branch.deletion && branch.deletion.status !== 'awaiting' && (
                <section className="origin" aria-label="Deletion status">
                  <span className="origin__label">{branch.deletion.status === 'failed' ? 'Deletion incomplete' : 'Deleting…'}</span>
                  {branch.deletion.error && <p className="banner" role="alert"><span>{branch.deletion.error}</span></p>}
                  <p className="note">The branch stays here until ChatGPT confirms its conversation was deleted.</p>
                  <div className="actions chat-actions">
                    <button className="btn" disabled={busyDelete} onClick={() => void runDelete(p.onDelete)}>Check again</button>
                    <button className="btn btn--danger" disabled={busyDelete} onClick={() => void runDelete(p.onRemoveLocally)}>I already deleted it in ChatGPT</button>
                  </div>
                  <p className="note">This removes BranchOff’s copy without checking ChatGPT, so use it only if the conversation is already gone from your ChatGPT history (or you want to keep it there).</p>
                </section>
              )}
              <ChatLinkCard
                branch={branch}
                canLinkHere={p.canLinkHere}
                onOpen={p.onOpenChat}
                onSync={p.onSyncNow}
                onLink={p.onLinkTab}
                onCopySeed={p.onCopySeed}
                onShowTab={p.onShowTab}
              />
              </>
            }
          />
        </div>
        <div className="stage__top" ref={top}>
          <BranchHeader
            branch={branch}
            parentName={parent}
            selectedCount={picked.length}
            onMenu={p.onMenu}
            onRename={p.onRename}
            onToggleArchive={p.onToggleArchive}
            onBranchFrom={p.onBranchFrom}
            onDelete={() => setDeleting(true)}
            onMerge={() => setMerging(true)}
          />
        </div>
        <div className="stage__dock" ref={dock}>
          <Composer
            onAdd={p.onAddMessage}
            onSend={branch.chat ? (text) => void p.onSend(text) : undefined}
            sendBlocked={branch.deletion ? 'Being deleted' : branch.chat?.generating ? 'ChatGPT is replying…' : undefined}
          />
        </div>
      </div>

      <MergeDialog
        open={merging}
        branch={branch}
        messages={toMerge}
        canInsert={p.canInsert}
        onInsert={async (text) => {
          const err = await p.onInsert(text);
          if (!err) p.onMerged();
          return err;
        }}
        onClose={() => setMerging(false)}
      />
      <ConfirmDialog
        open={deleting}
        title={`Delete “${branch.name}”?`}
        body={`${nested > 0 ? `This also deletes ${nested} nested branch${nested > 1 ? 'es' : ''}. ` : ''}${
          remote > 0
            ? `Its ChatGPT conversation${remote > 1 ? 's' : ''} (${remote}) must be deleted too: BranchOff opens each one in ChatGPT, you press Delete there, and BranchOff checks it is gone before removing the branch. The original conversation is never touched.`
            : 'It has no ChatGPT conversation.'
        } All messages stored in BranchOff will be removed. This cannot be undone.`}
        confirmLabel="Continue"
        onCancel={() => setDeleting(false)}
        onConfirm={() => { setDeleting(false); void runDelete(p.onDelete); }}
      />
    </>
  );
}
