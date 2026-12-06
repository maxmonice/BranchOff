import type { TreeNode } from '../../services/branches';

interface Props {
  nodes: TreeNode[];
  onOpen: (id: string) => void;
  depth?: number;
}

export function BranchTree({ nodes, onOpen, depth = 0 }: Props) {
  return (
    <ul className="tree" role={depth === 0 ? 'tree' : 'group'}>
      {nodes.map(({ branch, children }) => (
        <li key={branch.id} role="treeitem" aria-expanded={children.length ? true : undefined}>
          <button
            className="row"
            style={{ paddingLeft: 12 + depth * 16 }}
            data-status={branch.status}
            onClick={() => onOpen(branch.id)}
          >
            <span className="dot" aria-hidden />
            <span className="row__name">{branch.name}</span>
            {branch.status === 'archived' && <span className="tag">Archived</span>}
            <span className="row__meta">{branch.messages.length} msg · {ago(branch.updatedAt)}</span>
          </button>
          {children.length > 0 && <BranchTree nodes={children} onOpen={onOpen} depth={depth + 1} />}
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
