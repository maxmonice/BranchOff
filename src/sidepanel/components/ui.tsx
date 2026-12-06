import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** Accessible on/off switch (role=switch) with a label and optional helper text. */
export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className="toggle" data-disabled={disabled || undefined}>
      <span className="toggle__text">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle__track" aria-hidden="true"><i /></span>
    </label>
  );
}

export interface TabDef<T extends string> { id: T; label: string; icon: IconName }

/** Segmented tabs: arrow keys / Home / End move between them; the list scrolls sideways when the panel is narrow. */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: TabDef<T>[]; value: T; onChange: (v: T) => void; label: string }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value);
    const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next]!.id);
    refs.current[tabs[next]!.id]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
      {tabs.map((t) => (
        <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} role="tab" id={`tab-${t.id}`} aria-selected={value === t.id} aria-controls={`panel-${t.id}`} tabIndex={value === t.id ? 0 : -1} onClick={() => onChange(t.id)}>
          <Icon name={t.icon} /> <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Top bar for secondary screens: a clear way back, the branch list on narrow panels, and a title. */
export function ScreenHeader({ title, sub, onBack, onMenu }: { title: string; sub?: string; onBack: () => void; onMenu: () => void }) {
  return (
    <header className="bar glass">
      <button className="icon-btn" aria-label="Back" onClick={onBack}><Icon name="back" /></button>
      <div className="bar__title">
        <h2>{title}</h2>
        {sub && <div className="bar__sub">{sub}</div>}
      </div>
      <button className="icon-btn bar__menu" aria-label="Show branches" onClick={onMenu}><Icon name="panel" /></button>
    </header>
  );
}

/** A titled group inside a settings page. */
export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="group">
      <h3>{title}</h3>
      {hint && <p className="note">{hint}</p>}
      <div className="group__body">{children}</div>
    </section>
  );
}

/** Placeholder rows while something real is loading (never shown for longer than the load itself). */
export function Skeleton({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div className="skeleton" role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: rows }, (_, i) => <i key={i} style={{ width: `${100 - i * 12}%` }} />)}
    </div>
  );
}
