import { useEffect, useMemo, useRef, useState } from 'react';
import { addMessage, buildTree, createBranch, renameBranch, setStatus } from '../../services/branches';
import { branchByChatUrl } from '../../services/chat';
import { deliverToChat } from '../../services/composerBridge';
import { ask } from '../../services/background';
import { composeSeed } from '../../services/seed';
import { BranchView } from '../components/BranchView';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { NewBranchForm } from '../components/NewBranchForm';
import { Sidebar } from '../components/Sidebar';
import { Splash, type Stage } from '../components/Splash';
import { isConfigured } from '../../auth/config';
import { useAuth } from '../../auth/useAuth';
import { SettingsScreen, type SettingsTab } from '../settings/SettingsScreen';
import { useActiveConversation } from '../hooks/useActiveConversation';
import { useSettings } from '../hooks/useSettings';
import { useBranches } from '../hooks/useBranches';
import { useDraft } from '../hooks/useDraft';

type Screen = { kind: 'home' } | { kind: 'settings'; tab: SettingsTab } | { kind: 'new'; parentId: string | null } | { kind: 'detail'; id: string };

export function App() {
  const { state, error, loadError, retry, dismissError, mutate } = useBranches();
  const conversation = useActiveConversation();
  const { settings, loaded } = useSettings();
  const { draft, clear: clearDraft } = useDraft();
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });
  const [drawer, setDrawer] = useState(false);

  // Startup screen follows what is really happening: reading stored branches, a failure, or done.
  const auth = useAuth();
  const [authWaited, setAuthWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setAuthWaited(true), 1500); return () => clearTimeout(t); }, []); // never wait on the network longer than this
  const stage: Stage = loadError && !state ? 'error' : !state || !loaded ? 'local' : auth.status === 'checking' && !authWaited ? 'auth' : 'ready';
  const [splash, setSplash] = useState<'on' | 'leaving' | 'off'>('on');
  useEffect(() => {
    if (stage !== 'ready') return setSplash('on');
    setSplash('leaving'); // the app is already rendered underneath; this only fades the cover out
    const t = setTimeout(() => setSplash('off'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 20 : 240);
    return () => clearTimeout(t);
  }, [stage]);

  const [returnTo, setReturnTo] = useState<Screen>({ kind: 'home' });
  const go = (s: Screen) => {
    // Settings remembers where it was opened from, so Back returns there.
    if (s.kind === 'settings' && screen.kind !== 'settings') setReturnTo(screen.kind === 'new' ? { kind: 'home' } : screen);
    setScreen(s);
    setDrawer(false);
  };
  const leaveSettings = () => go(returnTo.kind === 'detail' && !state?.branches[returnTo.id] ? { kind: 'home' } : returnTo);

  // A branch link (chrome-extension://<id>/sidepanel.html#branch=<id>, as written in merge messages) opens that branch.
  const linked = useRef(false);
  useEffect(() => {
    const id = /^#branch=([\w-]+)$/.exec(location.hash)?.[1];
    if (!state || linked.current || !id) return;
    linked.current = true;
    if (state.branches[id]) go({ kind: 'detail', id });
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // A selection sent from ChatGPT opens the new-branch form.
  useEffect(() => {
    if (draft) go({ kind: 'new', parentId: null });
  }, [draft]);

  // When the active tab is a branch's side chat, the relevant main conversation is that branch's parent.
  const activeSideChat = state && conversation ? branchByChatUrl(state, conversation) : undefined;
  const mainConversation = activeSideChat?.conversationUrl ?? conversation;

  const branches = useMemo(() => {
    const all = Object.values(state?.branches ?? {});
    return mainConversation ? all.filter((b) => b.conversationUrl === mainConversation) : all;
  }, [state, mainConversation]);
  const tree = useMemo(() => buildTree(branches), [branches]);

  const open = state && screen.kind === 'detail' ? state.branches[screen.id] : undefined;
  const parent = state && screen.kind === 'new' && screen.parentId ? state.branches[screen.parentId] : undefined;
  const fromDraft = screen.kind === 'new' && !screen.parentId ? draft : null;
  // A selection made inside a branch's side chat creates a nested branch of that branch.
  const sideOwner = state && fromDraft ? branchByChatUrl(state, fromDraft.conversationUrl) : undefined;
  const parentBranch = parent ?? sideOwner;
  const targetConversation = parentBranch?.conversationUrl ?? fromDraft?.conversationUrl ?? mainConversation;

  const [actionError, setActionError] = useState<string | null>(null);
  /** Runs a background request and turns its outcome into an error string (or null). */
  const act = async (req: Parameters<typeof ask>[0]) => {
    const r = await ask(req);
    return r.ok ? null : r.error ?? 'Something went wrong.';
  };

  const create = async (name: string, description: string, context: string, message: string | null) => {
    if (!targetConversation) return;
    const id = crypto.randomUUID();
    const now = Date.now();
    const captured = (fromDraft?.context ?? []).map((m) => ({ ...m, id: crypto.randomUUID(), createdAt: now }));
    const anchor = { conversationUrl: targetConversation, selectedText: context.trim(), context: captured };
    const ok = await mutate((s) => createBranch(s, { id, now, name, description, anchor, parentBranchId: parentBranch?.id ?? null }));
    if (ok) {
      if (fromDraft) clearDraft();
      go({ kind: 'detail', id });
      if (message) setActionError(await act({ type: 'branchoff/open-chat', branchId: id, message }));
    }
  };

  const cancelNew = () => {
    if (fromDraft) clearDraft();
    go(parent ? { kind: 'detail', id: parent.id } : { kind: 'home' });
  };


  // On narrow panels the branch list is a drawer; it is the landing view when nothing is open.
  const sidebarOpen = drawer || screen.kind === 'home';

  return (
    <div className="shell" data-sidebar-open={sidebarOpen}>
      {splash !== 'off' && <Splash stage={stage} message={loadError ?? undefined} onRetry={() => void retry()} leaving={splash === 'leaving'} />}
      {state && (
        <Sidebar
          tree={tree}
          selectedId={open?.id ?? null}
          inConversation={mainConversation !== null}
          onNew={() => go({ kind: 'new', parentId: null })}
          onOpen={(id) => go({ kind: 'detail', id })}
          onClose={() => setDrawer(false)}
          account={{
            label: auth.account?.name ?? (isConfigured ? 'Sign in' : 'Account'),
            hint: auth.account ? auth.account.email : auth.status === 'expired' ? 'Session expired. Sign in again' : isConfigured ? 'Keep your branches with you' : 'This device only',
            initial: (auth.account?.name ?? 'B').slice(0, 1).toUpperCase(),
            avatar: auth.account?.avatar ?? null,
            onClick: () => go({ kind: 'settings', tab: auth.account || isConfigured ? 'profile' : 'general' }),
            onSettings: () => go({ kind: 'settings', tab: 'general' }),
          }}
        />
      )}

      <main className="main">
        {(error || actionError) && (
          <p className="banner" role="alert">
            <span>{error ?? actionError}</span>
            <button className="icon-btn" aria-label="Dismiss" onClick={() => { dismissError(); setActionError(null); }}><Icon name="close" /></button>
          </p>
        )}

        {state && screen.kind === 'settings' && (
          <SettingsScreen tab={screen.tab} onTab={(tab) => setScreen({ kind: 'settings', tab })} auth={auth} state={state} onBack={leaveSettings} onMenu={() => setDrawer(true)} />
        )}

        {state && screen.kind === 'home' && (
          <EmptyState title="Pick a branch, or start one">
            Select text in a ChatGPT message and choose “Branch off”. Each branch keeps its own thread, linked back to where it began.
          </EmptyState>
        )}

        {state && screen.kind === 'new' && targetConversation && (
          <div className="scroll">
            <NewBranchForm
              key={fromDraft?.selectedText ?? parent?.id ?? 'blank'}
              defaultChat={settings.defaultChat}
              parentName={parentBranch?.name}
              initialContext={fromDraft?.selectedText}
              captured={fromDraft?.context}
              onCreate={create}
              onCancel={cancelNew}
            />
          </div>
        )}

        {state && screen.kind === 'detail' && !open && (
          <EmptyState title="That branch no longer exists" action={<button className="btn" onClick={() => go({ kind: 'home' })}>Back to branches</button>} />
        )}

        {state && open && (
          <BranchView
            branch={open}
            state={state}
            onDeliver={(text, send) => deliverToChat(text, open.conversationUrl, send)}
            onMenu={() => setDrawer(true)}
            onRename={(name) => void mutate((s) => renameBranch(s, open.id, name, Date.now()))}
            onToggleArchive={() => void mutate((s) => setStatus(s, open.id, open.status === 'archived' ? 'active' : 'archived', Date.now()))}
            onAddMessage={(role, text) => void mutate((s) => addMessage(s, open.id, { id: crypto.randomUUID(), role, text }, Date.now()))}
            onBranchFrom={() => go({ kind: 'new', parentId: open.id })}
            canLinkHere={conversation !== null && conversation !== open.conversationUrl}
            onOpenChat={(message) => act({ type: 'branchoff/open-chat', branchId: open.id, message })}
            onSend={(text) => act({ type: 'branchoff/send', branchId: open.id, text })}
            onRetry={(messageId) => act({ type: 'branchoff/send', branchId: open.id, messageId })}
            onShowTab={() => act({ type: 'branchoff/show-tab', branchId: open.id })}
            onSyncNow={() => act({ type: 'branchoff/sync-now', branchId: open.id })}
            onLinkTab={() => act({ type: 'branchoff/link-tab', branchId: open.id })}
            onCopySeed={async () => {
              try { await navigator.clipboard.writeText(composeSeed(open, open.visibleInitialMessage)); return null; }
              catch { return 'Could not copy. Your browser blocked clipboard access.'; }
            }}
            onDelete={async () => {
              const err = await act({ type: 'branchoff/delete-branch', branchId: open.id });
              if (!err) go({ kind: 'home' });
              return err;
            }}
            onCancelDelete={() => act({ type: 'branchoff/delete-branch', branchId: open.id, cancel: true })}
            onShowTabFor={(id) => act({ type: 'branchoff/show-tab', branchId: id })}
            onRemoveLocally={async () => {
              const err = await act({ type: 'branchoff/delete-branch', branchId: open.id, localOnly: true });
              if (!err) go({ kind: 'home' });
              return err;
            }}
          />
        )}
      </main>
    </div>
  );
}
