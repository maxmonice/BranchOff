import type { TreeNode } from '../../services/branches';

interface Props {
  nodes: TreeNode[];
  selectedId: string | null;
  onOpen: (id: string) => void;
  nested?: boolean;
}

export function BranchTree({ nodes, selectedId, onOpen, nested = false }: Props) {
  return (
    <ul className={nested ? 'tree' : 'tree tree--root'} role={nested ? 'group' : 'tree'} aria-label={nested ? undefined : 'Branches'}>
      {nodes.map(({ branch, children }) => (
        <li key={branch.id} role="treeitem" aria-expanded={children.length ? true : undefined} aria-selected={branch.id === selectedId}>
          <button
            className="row"
            data-status={branch.status}
            aria-current={branch.id === selectedId}
            onClick={() => onOpen(branch.id)}
          >
            <span className="node" data-status={branch.status} aria-hidden="true" />
            <span className="row__body">
              <span className="row__name">{branch.name}</span>
              <span className="row__meta">
                {branch.messages.length} msg · {ago(branch.updatedAt)}
                {branch.status !== 'active' && <> · {branch.status}</>}
                {branch.chat && <span className="tag" data-live={branch.chat.connection === 'connected' || undefined}>GPT</span>}
              </span>
            </span>
          </button>
          {children.length > 0 && <BranchTree nodes={children} selectedId={selectedId} onOpen={onOpen} nested />}
        </li>
      ))}
    </ul>
  );
}

export function ago(ts: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - ts) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}
