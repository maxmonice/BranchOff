import type { Reply } from '../types/messages';
import { insertIntoComposer } from './composer';
import { findComposer, findMessages, findSendButton, isGenerating } from './selectors';

/**
 * Sends one prompt through ChatGPT's own UI, as a user would: fill the message box, press send, then
 * verify the page really shows the new user message. Nothing is reported as sent until it is seen.
 */

// Whitespace-free: the editor joins our newlines into paragraphs, so textContent and the original text differ in spacing.
const norm = (s: string) => s.replace(/\s+/g, '');
const readBox = (el: HTMLElement) => ('value' in el ? (el as HTMLTextAreaElement).value : el.textContent ?? '');
const userTexts = () =>
  findMessages(document, { guessRoles: false })
    .filter((m) => m.role === 'user')
    .map((m) => norm((m.el as HTMLElement).innerText ?? m.el.textContent ?? ''));

/** Resolves true as soon as `pred` holds (checked on DOM changes, which are not timer-throttled), false on timeout. */
export function waitFor(pred: () => boolean, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (pred()) return resolve(true);
    let t: number;
    const mo = new MutationObserver(() => pred() && done(true));
    const poll = window.setInterval(() => pred() && done(true), 500); // for changes that touch no DOM (URL changes)
    const done = (v: boolean) => { mo.disconnect(); clearTimeout(t); clearInterval(poll); resolve(v); };
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
    t = window.setTimeout(() => done(pred()), ms);
  });
}

function clearBox(el: HTMLElement) {
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand('delete');
}

let busy = false;

export async function sendPrompt(text: string): Promise<Reply> {
  if (busy) return { ok: false, error: 'Another message is being sent.' };
  busy = true;
  try {
    if (isGenerating()) return { ok: false, error: 'ChatGPT is still replying. Wait for it to finish.' };
    const box = findComposer();
    if (!box) return { ok: false, error: 'ChatGPT’s message box is not available. It may need you to sign in or verify.' };
    const head = norm(text).slice(0, 40);
    const existing = norm(readBox(box));
    // Leftover from our own earlier failed attempt (this tab is a background tab): clear it. Anything else is
    // someone's draft and is never overwritten.
    if (existing && existing.startsWith(head)) clearBox(box);
    if (norm(readBox(box))) return { ok: false, error: 'ChatGPT’s message box already contains other text, so nothing was sent. Use “Show ChatGPT tab” to clear it.' };

    const before = userTexts().length;
    const ins = insertIntoComposer(text);
    if (!ins.ok) return ins;
    // Both the hidden context (start) and the user's message (end) must be in the box before anything is submitted.
    const filled = norm(readBox(box));
    if (!filled.startsWith(head) || !filled.endsWith(norm(text).slice(-40))) {
      clearBox(box);
      return { ok: false, error: 'ChatGPT’s message box did not take the whole message, so nothing was sent.' };
    }

    await waitFor(() => { const b = findSendButton(); return !!b && !b.disabled; }, 4000);
    const btn = findSendButton();
    if (btn && !btn.disabled) btn.click();
    else {
      // shortcut: untrusted Enter events are ignored by some editors; if so the check below reports failure.
      const ev = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
      box.dispatchEvent(new KeyboardEvent('keydown', ev));
      box.dispatchEvent(new KeyboardEvent('keyup', ev));
    }

    const seen = await waitFor(() => {
      const t = userTexts();
      return t.length > before && norm(t[t.length - 1]!).startsWith(head);
    }, 20_000);
    if (seen) return { ok: true };

    const cur = findComposer();
    if (cur && norm(readBox(cur)).startsWith(head)) clearBox(cur); // leave the box clean so a retry cannot double up
    const why = !btn ? 'send button not found' : btn.disabled ? 'send button stayed disabled' : 'send button clicked';
    return { ok: false, error: `ChatGPT did not confirm the message (${why}). Check the ChatGPT tab if this keeps happening.` };
  } finally {
    busy = false;
  }
}
