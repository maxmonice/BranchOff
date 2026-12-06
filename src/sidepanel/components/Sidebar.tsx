import type { TreeNode } from '../../services/branches';
import { BranchTree } from './BranchTree';
import { Icon, Logo } from './Icon';

interface Props {
  tree: TreeNode[];
  selectedId: string | null;
  /** Active tab is a ChatGPT conversation (new branches can be started manually). */
  inConversation: boolean;
  onNew: () => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  /** Account entry shown at the bottom. */
  account: { label: string; hint: string; initial: string; avatar: string | null; onClick: () => void; onSettings: () => void };
}

const count = (nodes: TreeNode[]): number => nodes.reduce((n, t) => n + 1 + count(t.children), 0);

export function Sidebar({ tree, selectedId, inConversation, onNew, onOpen, onClose, account }: Props) {
  const total = count(tree);
  return (
    <nav className="sidebar glass" aria-label="Branches">
      <div className="brand">
        <h1><Logo /></h1>
        <button className="icon-btn sidebar__close" aria-label="Close branch list" onClick={onClose}><Icon name="close" /></button>
      </div>

      <div className="side-actions">
        <button className="btn btn--accent btn--block" disabled={!inConversation} onClick={onNew} title={inConversation ? undefined : 'Open a ChatGPT conversation first'}>
          <Icon name="plus" /> New branch
        </button>
      </div>

      <div className="sidebar__scroll liquid">
        <div className="trunk" data-live={inConversation || undefined}>
          <span className="trunk__node" aria-hidden="true" />
          <strong>main</strong>
          <small>{inConversation ? 'this conversation' : 'no conversation open'}</small>
        </div>

        <p className="eyebrow side-label">Branches{total > 0 && <span className="side-count">{total}</span>}</p>
        {tree.length === 0 ? (
          <p className="side-empty">No branches yet. Select text in a ChatGPT message and choose “Branch off”.</p>
        ) : (
          <BranchTree nodes={tree} selectedId={selectedId} onOpen={onOpen} />
        )}
      </div>

      <div className="side-foot">
        <button className="side-account" onClick={account.onClick}>
          {account.avatar
            ? <img className="avatar avatar--sm" src={account.avatar} alt="" referrerPolicy="no-referrer" />
            : <span className="avatar avatar--initial avatar--sm" aria-hidden="true">{account.initial}</span>}
          <span><strong>{account.label}</strong><small>{account.hint}</small></span>
        </button>
        <button className="icon-btn side-gear" aria-label="Settings" title="Settings" onClick={account.onSettings}><Icon name="settings" /></button>
      </div>
    </nav>
  );
}
