import { captureDraft, selectionInMessage } from './capture';
import type { OpenBranchRequest, Reply } from '../types/messages';

/**
 * A small floating "Branch" button shown near a text selection inside a message.
 * It lives in a closed shadow root with position:fixed, so it never changes
 * ChatGPT's layout and ChatGPT's CSS can't leak into it.
 */

const CSS = `
button {
  all: initial; box-sizing: border-box; cursor: pointer; user-select: none;
  font: 500 12px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif;
  padding: 8px 12px; border-radius: 10px; color: var(--fg);
  background: var(--bg); border: 1px solid var(--bd);
  -webkit-backdrop-filter: blur(20px) saturate(160%); backdrop-filter: blur(20px) saturate(160%);
  box-shadow: 0 1px 2px rgb(0 0 0 / .12), 0 8px 24px rgb(0 0 0 / .18);
  animation: in .14s ease-out;
}
button:hover { background: var(--bg-h); }
button:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
button { display: inline-flex; align-items: center; gap: 7px; }
svg { width: 13px; height: 13px; }
:host { --fg:#14161f; --bg:rgb(255 255 255 / .78); --bg-h:rgb(255 255 255 / .95); --bd:rgb(20 24 40 / .12); }
:host([data-dark]) { --fg:#f2f3f8; --bg:rgb(36 39 52 / .78); --bg-h:rgb(48 52 68 / .95); --bd:rgb(255 255 255 / .14); }
@keyframes in { from { opacity: 0; transform: translateY(2px) scale(.97); } }
@media (prefers-reduced-motion: reduce) { button { animation: none; } }
`;

const W = 96;
const H = 32;
let host: HTMLElement | null = null;
let btn: HTMLButtonElement | null = null;

function ensure(): HTMLElement {
  if (host) return host;
  host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;display:none;';
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = CSS;
  btn = document.createElement('button');
  btn.type = 'button';
  // Static markup (no page data): the BranchOff mark plus the label.
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21V14M6.5 3V8.5A5.5 5.5 0 0 0 17.5 8.5V3"/></svg><span>Branch off</span>';
  btn.title = 'Open this selection in a BranchOff branch';
  btn.addEventListener('mousedown', (e) => e.preventDefault()); // keep the text selected
  btn.addEventListener('click', onClick);
  root.append(style, btn);
  document.documentElement.append(host);
  return host;
}

function hide() {
  if (host) host.style.display = 'none';
}

function flash(label: string) {
  if (!btn) return;
  const span = btn.querySelector('span')!;
  span.textContent = label;
  setTimeout(() => { span.textContent = 'Branch off'; hide(); }, 1800);
}

async function onClick() {
  const draft = captureDraft();
  if (!draft) return hide();
  try {
    const req: OpenBranchRequest = { type: 'branchoff/open-branch', draft };
    const reply = (await chrome.runtime.sendMessage(req)) as Reply | undefined;
    if (reply?.ok) hide();
    else flash('Could not open');
  } catch {
    flash('Reload the page'); // extension was reloaded; this page's script is orphaned
  }
}

/** ChatGPT no longer sets a `dark` class, so judge by the page's real background colour. */
function pageIsDark(): boolean {
  for (const el of [document.body, document.documentElement]) {
    const m = getComputedStyle(el).backgroundColor.match(/\d+(\.\d+)?/g)?.map(Number);
    if (m && m.length >= 3 && (m[3] ?? 1) > 0) return m[0]! + m[1]! + m[2]! < 384; // skip transparent layers
  }
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

function update() {
  const hit = selectionInMessage();
  if (!hit || !location.pathname.includes('/c/')) return hide();
  const rect = hit.range.getBoundingClientRect();
  if (!rect.width && !rect.height) return hide();
  const el = ensure();
  el.toggleAttribute('data-dark', pageIsDark());
  el.style.left = `${Math.min(Math.max(8, rect.right - W / 2), window.innerWidth - W - 8)}px`;
  el.style.top = `${Math.min(rect.bottom + 8, window.innerHeight - H - 8)}px`;
  el.style.display = 'block';
}

export function initPill() {
  let timer: number | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = window.setTimeout(update, 120);
  };
  document.addEventListener('selectionchange', schedule);
  document.addEventListener('mouseup', schedule);
  window.addEventListener('scroll', hide, { capture: true, passive: true });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hide());
}
