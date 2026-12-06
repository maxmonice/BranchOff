import type { Reply } from '../types/messages';
import { findComposer } from './selectors';

const read = (el: HTMLElement) => ('value' in el ? (el as HTMLTextAreaElement).value : el.textContent ?? '');

/**
 * Appends text to the ChatGPT composer. Never presses send or submits the form.
 * ChatGPT's composer is a rich-text editor, so we try a synthetic paste first
 * (it preserves newlines), then execCommand, and verify the text actually landed.
 */
export function insertIntoComposer(text: string): Reply {
  const el = findComposer();
  if (!el) {
    const n = document.querySelectorAll('[contenteditable="true"], textarea').length;
    return { ok: false, error: `Could not find the ChatGPT message box (${n} editable elements on the page).` };
  }
  el.focus();

  if (el instanceof HTMLTextAreaElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(el, el.value ? `${el.value}\n\n${text}` : text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true };
  }

  const sel = window.getSelection()!;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);

  const payload = read(el).trim() ? `\n\n${text}` : text;
  const before = read(el);
  const data = new DataTransfer();
  data.setData('text/plain', payload);
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  if (read(el) === before) document.execCommand('insertText', false, payload);
  return read(el) === before
    ? { ok: false, error: 'ChatGPT did not accept the inserted text. Its message box may have changed.' }
    : { ok: true };
}
