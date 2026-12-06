import { useEffect, useMemo, useState } from 'react';
import { insertIntoChat } from '../../services/composerBridge';
import { useDraft } from '../hooks/useDraft';
import { addMessage, buildTree, createBranch, deleteBranch, renameBranch, setStatus } from '../../services/branches';
import { BranchDetail } from '../components/BranchDetail';
import { BranchTree } from '../components/BranchTree';
import { NewBranchForm } from '../components/NewBranchForm';
import { useActiveConversation } from '../hooks/useActiveConversation';
import { useBranches } from '../hooks/useBranches';

type Screen = { kind: 'list' } | { kind: 'new'; parentId: string | null } | { kind: 'detail'; id: string };

export function App() {
  const { state, error, dismissError, mutate } = useBranches();
  const conversation = useActiveConversation();
  const [screen, setScreen] = useState<Screen>({ kind: 'list' });
  const { draft, clear: clearDraft } = useDraft();

  // A selection sent from ChatGPT opens the new-branch form.
  useEffect(() => {
    if (draft) setScreen({ kind: 'new', parentId: null });
  }, [draft]);

  const branches = useMemo(() => {
    const all = Object.values(state?.branches ?? {});
    return conversation ? all.filter((b) => b.conversationUrl === conversation) : all;
  }, [state, conversation]);
  const tree = useMemo(() => buildTree(branches), [branches]);

  const open = state && screen.kind === 'detail' ? state.branches[screen.id] : undefined;
  const parent = state && screen.kind === 'new' && screen.parentId ? state.branches[screen.parentId] : undefined;
  const fromDraft = screen.kind === 'new' && !screen.parentId ? draft : null;
  const targetConversation = parent?.conversationUrl ?? fromDraft?.conversationUrl ?? conversation;

  const create = async (name: string, context: string) => {
    if (!targetConversation) return;
    const id = crypto.randomUUID();
    const now = Date.now();
    const captured = (fromDraft?.context ?? []).map((m) => ({ ...m, id: crypto.randomUUID(), createdAt: now }));
    const anchor = { conversationUrl: targetConversation, selectedText: context.trim(), context: captured };
    const ok = await mutate((s) => createBranch(s, { id, now, name, anchor, parentBranchId: parent?.id ?? null }));
    if (ok) {
      if (fromDraft) clearDraft();
      setScreen({ kind: 'detail', id });
    }
  };

  const cancelNew = () => {
    if (fromDraft) clearDraft();
    setScreen(parent ? { kind: 'detail', id: parent.id } : { kind: 'list' });
  };

  return (
    <main className="panel">
      <header className="panel__header">
        <h1>BranchOff</h1>
        <span className="panel__crumb">{conversation ? 'main · this conversation' : 'all conversations'}</span>
      </header>

      {error && (
        <p className="banner" role="alert">
          {error} <button className="btn btn--ghost" onClick={dismissError}>Dismiss</button>
        </p>
      )}

      {!state && (
        <div className="skeleton" aria-busy="true" aria-label="Loading branches"><i /><i /><i /></div>
      )}

      {state && screen.kind === 'list' && (
        <>
          <button
            className="btn btn--primary btn--wide"
            disabled={!conversation}
            onClick={() => setScreen({ kind: 'new', parentId: null })}
          >
            New branch
          </button>
          {!conversation && <p className="hint">Open a ChatGPT conversation to branch from it.</p>}
          {tree.length === 0 ? (
            <p className="empty">No branches yet.</p>
          ) : (
            <BranchTree nodes={tree} onOpen={(id) => setScreen({ kind: 'detail', id })} />
          )}
        </>
      )}

      {state && screen.kind === 'new' && targetConversation && (
        <NewBranchForm
          key={fromDraft?.selectedText ?? parent?.id ?? 'blank'}
          parentName={parent?.name}
          initialContext={fromDraft?.selectedText}
          capturedCount={fromDraft?.context.length}
          onCreate={create}
          onCancel={cancelNew}
        />
      )}

      {state && screen.kind === 'detail' && !open && (
        <p className="empty">That branch no longer exists. <button className="btn" onClick={() => setScreen({ kind: 'list' })}>Back</button></p>
      )}
      {state && open && (
        <BranchDetail
          branch={open}
          state={state}
          canInsert={conversation === open.conversationUrl}
          onInsert={(text) => insertIntoChat(text, open.conversationUrl)}
          onBack={() => setScreen({ kind: 'list' })}
          onRename={(name) => void mutate((s) => renameBranch(s, open.id, name, Date.now()))}
          onToggleArchive={() => void mutate((s) => setStatus(s, open.id, open.status === 'archived' ? 'active' : 'archived', Date.now()))}
          onAddMessage={(role, text) => void mutate((s) => addMessage(s, open.id, { id: crypto.randomUUID(), role, text }, Date.now()))}
          onBranchFrom={() => setScreen({ kind: 'new', parentId: open.id })}
          onDelete={async () => {
            if (await mutate((s) => deleteBranch(s, open.id))) setScreen({ kind: 'list' });
          }}
        />
      )}
    </main>
  );
}
