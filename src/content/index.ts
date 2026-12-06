import type { InsertRequest, Reply } from '../types/messages';
import { insertIntoComposer } from './composer';
import { initPill } from './pill';
import { sendPrompt } from './prompt';
import { initSync } from './sync';

initPill();
initSync();

// Side panel asks us to put text in the composer. Only our own extension may.
chrome.runtime.onMessage.addListener((msg: Partial<InsertRequest>, sender, sendResponse: (r: Reply) => void) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'branchoff/insert') return;
  if (typeof msg.text !== 'string' || !msg.text.trim() || msg.text.length > 100_000) {
    sendResponse({ ok: false, error: 'Nothing to insert.' });
  } else if (msg.send === true) {
    // Fills the box, presses send, and reports success only after the page shows the new message.
    void sendPrompt(msg.text).then(sendResponse);
    return true; // async response
  } else {
    sendResponse(insertIntoComposer(msg.text));
  }
});
