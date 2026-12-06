# ChatGPT side chats, deletion and failure handling

Details moved out of the README. Back to the [README](../README.md).

## ChatGPT side chats (background sessions)

A branch can run as a **real ChatGPT conversation in a background tab** (no API key, no private endpoints; it uses your existing ChatGPT login and ChatGPT's own page):

1. **Create and send.** In the new-branch form you see the exact starter message. Pressing *Create and send* opens an inactive chatgpt.com tab (it does not take focus) and sends that message through ChatGPT's own message box. Nothing is sent without that confirmation.
2. **Chat from BranchOff.** The composer's *ChatGPT* mode sends your message to that branch's own tab only. Your message is saved locally first and shows *Sending…*, then it is confirmed once the page really shows it. The reply streams as a live indicator and is stored only after ChatGPT finishes it.
3. **No duplicates.** Messages are matched by role and text, so reloads, retries and re-syncs never add a message twice (`src/services/chat.ts`).
4. **Merging** builds a reviewable message (branch link, original question, answer and context) for the original conversation. It is submitted only when you press *Send to ChatGPT*; *Insert only* leaves it in the message box.

Per branch, BranchOff remembers the conversation URL and id (in `chrome.storage.local`). Tab ids are only a cache: after a browser restart or a closed tab it reopens the stored URL in the background when you send or press *Reconnect*.

### One branch, one conversation, hidden context

- Every new branch gets its **own brand-new ChatGPT conversation** in a new background tab; a tab or conversation is never reused for another branch. Before sending, the page is checked: no messages on it, a signed-in page, an empty message box. (BranchOff can see that you are signed in, not which account.)
- Branch form: **Name**, **Description**, **Selected text**, **Message**. BranchOff shows only your message. The context (selected text, surrounding messages, description) is stored as the branch's `hiddenContext` and submitted to ChatGPT together with your message in one submission, with both checked in the message box first. It appears in the real ChatGPT conversation, never in BranchOff's history.
- Later messages in a branch go to that same conversation. Messages you type directly in a branch's ChatGPT conversation are captured into that branch; no branch is created.

### Deleting a branch

BranchOff never clicks ChatGPT's Delete for you. You do that, and BranchOff checks:

1. Delete asks for confirmation. Nested branches go with their parent, each with its own conversation; siblings and the original conversation are never touched.
2. BranchOff opens that branch's conversation in ChatGPT and shows a guide: click the ⋯ by the chat title, Delete, confirm, then press **I've deleted it**.
3. BranchOff reopens the stored conversation URL. If ChatGPT redirects away from it, the conversation is treated as gone. If it still opens, you are told so and nothing is removed. A redirect is strong evidence, not proof (a different account looks the same), and a closed tab is never treated as a deletion.
4. Only when every conversation is confirmed gone are the tab and local data removed. **Cancel** removes nothing; **Remove from BranchOff only** drops BranchOff's copy without checking and leaves any ChatGPT conversation in your history.

Automatic clicking of ChatGPT's menus was tried and removed: ChatGPT's menus did not open reliably from an extension, and a wrong click could hit another chat.

### Failure handling

- A send that is not confirmed becomes **Not sent** with *Retry*. Retry first reads the page; if the message arrived after all it is marked delivered and **not** sent again. Nothing is ever resent automatically.
- A tab closed or a browser restart marks unconfirmed sends as failed and flags an interrupted reply. Captured history is kept.
- If ChatGPT shows a login or verification page, the branch shows *Needs attention* with **Show ChatGPT tab**, the only action that brings the tab forward.

### Limitations (honest list)

- Chrome may throttle, freeze or discard hidden tabs (for example with Memory Saver). BranchOff keeps a Web Lock in the tab and detects the end of a reply from page changes rather than timers, but this is not guaranteed; if a tab is discarded it is reloaded on the next send.
- Sending and reply detection depend on ChatGPT's page markup (message box, send button, stop button), which can change. If it does, you get a clear error and your history is safe.
- Replies arriving while the browser or the tab is closed are picked up when the conversation is reopened.
- The side chat only knows the starter message, not the whole parent conversation.
- ChatGPT's own UI selectors were checked against a synthetic page, not against live ChatGPT in an automated run.

