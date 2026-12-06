import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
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

/**
 * Measures the selected segment and exposes its box as CSS variables, so one absolutely-positioned "thumb"
 * can slide under whichever segment is selected (works for rows, grids and stacks). The first placement
 * is instant; later ones animate.
 */
function useThumb(ref: RefObject<HTMLElement | null>, dep: unknown) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const place = () => {
      const el = root.querySelector<HTMLElement>('[aria-checked="true"], [aria-selected="true"]');
      if (!el) { delete root.dataset.thumb; return; }
      root.style.setProperty('--x', `${el.offsetLeft}px`);
      root.style.setProperty('--y', `${el.offsetTop}px`);
      root.style.setProperty('--w', `${el.offsetWidth}px`);
      root.style.setProperty('--h', `${el.offsetHeight}px`);
      root.dataset.thumb = 'on';
    };
    place();
    const frame = requestAnimationFrame(() => { root.dataset.anim = 'on'; });
    const ro = new ResizeObserver(place);
    ro.observe(root);
    root.querySelectorAll('[role]').forEach((b) => ro.observe(b));
    return () => { cancelAnimationFrame(frame); ro.disconnect(); };
  }, [ref, dep]);
}

/** Arrow keys / Home / End move between siblings; returns the new index or -1. */
function roving(e: KeyboardEvent, i: number, n: number, vertical: boolean): number {
  const prev = vertical ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft'];
  const next = vertical ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight'];
  return next.includes(e.key) ? (i + 1) % n : prev.includes(e.key) ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced';

/**
 * Settings categories: a swipeable row of tabs (touch, trackpad, mouse wheel and mouse drag), a sliding highlight,
 * the selected tab kept in view, and soft fades that appear only on the side that has more to scroll.
 */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: TabDef<T>[]; value: T; onChange: (v: T) => void; label: string }) {
  const list = useRef<HTMLDivElement>(null);
  const btns = useRef<Record<string, HTMLButtonElement | null>>({});
  useThumb(list, value);

  // Bring the selected tab into view (centred) whenever it changes.
  useEffect(() => {
    const l = list.current, b = btns.current[value];
    if (!l || !b) return;
    const max = l.scrollWidth - l.clientWidth;
    l.scrollTo({ left: Math.min(max, Math.max(0, b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2)), behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [value]);

  // Vertical wheel scrolls the row sideways; a mouse can also drag it. Touch scrolls natively.
  useEffect(() => {
    const l = list.current;
    if (!l) return;
    const wheel = (e: WheelEvent) => {
      if (l.scrollWidth <= l.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      l.scrollLeft += e.deltaY;
    };
    let startX = 0, startLeft = 0, dragging = false, moved = false;
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button === 0) { dragging = true; moved = false; startX = e.clientX; startLeft = l.scrollLeft; } };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 5) { moved = true; l.dataset.drag = 'on'; }
      if (moved) l.scrollLeft = startLeft - dx;
    };
    const up = () => { dragging = false; delete l.dataset.drag; };
    const click = (e: MouseEvent) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } };
    l.addEventListener('wheel', wheel, { passive: false });
    l.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    l.addEventListener('click', click, true);
    return () => {
      l.removeEventListener('wheel', wheel);
      l.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      l.removeEventListener('click', click, true);
    };
  }, []);

  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value);
    const next = roving(e, i, tabs.length, false);
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next]!.id);
    btns.current[tabs[next]!.id]?.focus();
  };

  return (
    <div className="tabs-wrap glass">
      <div className="tabs" ref={list} role="tablist" aria-label={label} onKeyDown={onKey}>
        <i className="thumb thumb--solid" aria-hidden="true" />
        {tabs.map((t) => (
          <button key={t.id} ref={(el) => { btns.current[t.id] = el; }} role="tab" id={`tab-${t.id}`} aria-selected={value === t.id} aria-controls={`panel-${t.id}`} tabIndex={value === t.id ? 0 : -1} onClick={() => onChange(t.id)}>
            <Icon name={t.icon} /> <span>{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface SegOption<T extends string> { id: T; label: string; hint?: string; preview?: ReactNode }

/**
 * Single-choice control with a sliding selection indicator.
 * pill: compact row (2 to 4 short options) / stack: titled rows with a description / cards: 2-column grid with a preview.
 */
export function Segmented<T extends string>({ options, value, onChange, label, variant = 'pill' }: { options: SegOption<T>[]; value: T; onChange: (v: T) => void; label: string; variant?: 'pill' | 'stack' | 'cards' }) {
  const root = useRef<HTMLDivElement>(null);
  useThumb(root, value);
  const onKey = (e: KeyboardEvent) => {
    const i = options.findIndex((o) => o.id === value);
    const next = roving(e, i, options.length, true);
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next]!.id);
    root.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[next]?.focus();
  };
  return (
    <div className={`seg seg--${variant}`} ref={root} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      <i className="thumb" aria-hidden="true" />
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} tabIndex={value === o.id ? 0 : -1} onClick={() => onChange(o.id)}>
          {o.preview}
          {variant === 'pill' ? <span>{o.label}</span> : <><strong>{o.label}</strong>{o.hint && <small>{o.hint}</small>}</>}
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
