import wordmarkInk from '../../assets/wordmark-ink.svg';
import wordmarkWhite from '../../assets/wordmark-white.svg';
import type { TreeNode } from '../../services/branches';
import { BranchTree } from './BranchTree';
import { Icon } from './Icon';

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

export function Sidebar({ tree, selectedId, inConversation, onNew, onOpen, onClose, account }: Props) {
  return (
    <nav className="sidebar glass" aria-label="Branches">
      <div className="brand">
        <h1>
          <img className="wm--ink" src={wordmarkInk} alt="BranchOff" />
          <img className="wm--white" src={wordmarkWhite} alt="" />
        </h1>
        <button className="icon-btn sidebar__close" aria-label="Close branch list" onClick={onClose}><Icon name="close" /></button>
      </div>

      <div className="side-actions">
        <button className="btn btn--wide" disabled={!inConversation} onClick={onNew} title={inConversation ? undefined : 'Open a ChatGPT conversation first'}>
          <Icon name="plus" /> New branch
        </button>
      </div>

      <div className="sidebar__scroll liquid">
        <p className="side-label">Conversation</p>
        <div className="mainref">
          <Icon name="main" />
          <span>
            <strong>main</strong>
            <small>{inConversation ? 'This ChatGPT conversation' : 'Open a ChatGPT conversation to branch'}</small>
          </span>
        </div>

        <p className="side-label">Branches</p>
        {tree.length === 0 ? (
          <p className="side-empty">No branches yet. Select text in ChatGPT and choose “Branch off”.</p>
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
