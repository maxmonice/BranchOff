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
button:focus-visible { outline: 2px solid #5b6cf0; outline-offset: 2px; }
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
  btn.textContent = 'Branch off';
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
  btn.textContent = label;
  setTimeout(() => { if (btn) btn.textContent = 'Branch off'; hide(); }, 1800);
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

// TEMP diagnostic: remove once the button is confirmed working.
const dbg = (s: string) => { document.documentElement.dataset.branchoff = s; };

function update() {
  const hit = selectionInMessage();
  if (!hit) { dbg('no-selection-in-message'); return hide(); }
  if (!location.pathname.includes('/c/')) { dbg('not-a-conversation'); return hide(); }
  const rect = hit.range.getBoundingClientRect();
  if (!rect.width && !rect.height) { dbg('empty-rect'); return hide(); }
  dbg('shown');
  const el = ensure();
  el.toggleAttribute('data-dark', document.documentElement.classList.contains('dark'));
  el.style.left = `${Math.min(Math.max(8, rect.right - W / 2), window.innerWidth - W - 8)}px`;
  el.style.top = `${Math.min(rect.bottom + 8, window.innerHeight - H - 8)}px`;
  el.style.display = 'block';
}

export function initPill() {
  dbg('loaded');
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
