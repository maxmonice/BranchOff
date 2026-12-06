import type { TreeNode } from '../../services/branches';
import { Icon } from './Icon';

interface Props {
  nodes: TreeNode[];
  selectedId: string | null;
  onOpen: (id: string) => void;
  nested?: boolean;
}

export function BranchTree({ nodes, selectedId, onOpen, nested = false }: Props) {
  return (
    <ul className="tree" role={nested ? 'group' : 'tree'} aria-label={nested ? undefined : 'Branches'}>
      {nodes.map(({ branch, children }) => (
        <li key={branch.id} role="treeitem" aria-expanded={children.length ? true : undefined} aria-selected={branch.id === selectedId}>
          <button
            className="row"
            data-status={branch.status}
            aria-current={branch.id === selectedId}
            onClick={() => onOpen(branch.id)}
          >
            <Icon name="branch" />
            <span className="row__name">{branch.name}</span>
            <span className="row__meta">{branch.messages.length} · {ago(branch.updatedAt)}</span>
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
