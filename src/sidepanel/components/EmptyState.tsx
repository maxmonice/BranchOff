import type { ReactNode } from 'react';
import { Mark } from './Icon';

/** One empty state for the whole app: the mark draws itself in, then a short title, a sentence and an optional action. */
export function EmptyState({ title, children, action, compact }: { title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={`empty${compact ? ' empty--compact' : ''}`}>
      <span className="empty__art"><Mark size={compact ? 36 : 52} draw /></span>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
