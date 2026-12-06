# BranchOff

Git-like branching for ChatGPT conversations (Chrome, Manifest V3). Status: M1 foundation; no branching features yet.

## Develop

```
npm install
npm test        # unit tests
npm run build   # typecheck + build to dist/
```

## Load in Chrome

1. Run `npm run build`.
2. Open `chrome://extensions`, enable Developer mode.
3. Load unpacked, choose the `dist/` folder.
4. Click the BranchOff toolbar icon to open the side panel.

## Permissions

`storage` (local branch data), `sidePanel`, and host access to `https://chatgpt.com/*` only. Nothing is sent to external services.

## Storage

Data lives in `chrome.storage.local` under one versioned key. Migrations are in `src/storage/schema.ts`; data from a newer version is refused rather than overwritten.
