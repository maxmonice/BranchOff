import { useEffect, useRef, useState } from 'react';
import { MAX_NAME_LENGTH } from '../../services/branches';
import type { Branch } from '../../types/domain';
import { SyncChip } from './ChatLinkCard';
import { Icon } from './Icon';

interface Props {
  branch: Branch;
  parentName: string;
  selectedCount: number;
  onMenu: () => void;
  onRename: (name: string) => void;
  onToggleArchive: () => void;
  onBranchFrom: () => void;
  onDelete: () => void;
  onMerge: () => void;
}

const STATUS = { active: 'Active', merged: 'Merged', archived: 'Archived' } as const;

export function BranchHeader(p: Props) {
  const { branch } = p;
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(branch.name);
  const menu = useRef<HTMLDetailsElement>(null);
  const archived = branch.status === 'archived';

  // Close the actions menu on outside click.
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const run = (fn: () => void) => () => {
    if (menu.current) menu.current.open = false;
    fn();
  };

  return (
    <header className="bar glass">
      <button className="icon-btn bar__menu" aria-label="Show branches" onClick={p.onMenu}><Icon name="panel" /></button>
      <div className="bar__title">
        {renaming ? (
          <form
            className="rename"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) { p.onRename(name); setRenaming(false); }
            }}
          >
            <input autoFocus aria-label="Branch name" value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn--accent" type="submit">Save</button>
            <button className="btn" type="button" onClick={() => { setName(branch.name); setRenaming(false); }}>Cancel</button>
          </form>
        ) : (
          <>
            <h2 title={branch.name}>{branch.name}</h2>
            <div className="bar__sub">
              <span className="from"><Icon name="branch" /> from <b>{p.parentName}</b></span>
              {branch.status !== 'active' && <span className="chip" data-status={branch.status}>{STATUS[branch.status]}</span>}
              {branch.chat && branch.chat.state !== 'synced' && <SyncChip state={branch.chat.state} />}
            </div>
          </>
        )}
      </div>
      {!renaming && (
        <>
          <button className="btn btn--accent" onClick={p.onMerge}>
            <Icon name="merge" /> Merge{p.selectedCount > 0 && <span className="count">{p.selectedCount}</span>}
          </button>
          <details className="menu" ref={menu} onKeyDown={(e) => e.key === 'Escape' && menu.current && (menu.current.open = false)}>
            <summary className="icon-btn" aria-label="More actions"><Icon name="more" /></summary>
            <div className="menu__list" role="menu">
              <button role="menuitem" onClick={run(() => { setName(branch.name); setRenaming(true); })}><Icon name="edit" /> Rename</button>
              <button role="menuitem" onClick={run(p.onBranchFrom)}><Icon name="branch" /> Branch from here</button>
              <button role="menuitem" onClick={run(p.onToggleArchive)}><Icon name="archive" /> {archived ? 'Restore' : 'Archive'}</button>
              <hr />
              <button role="menuitem" className="danger" onClick={run(p.onDelete)}><Icon name="trash" /> Delete…</button>
            </div>
          </details>
        </>
      )}
    </header>
  );
}
