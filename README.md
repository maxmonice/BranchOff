<div align="center">

<img src="docs/images/banner.png" alt="BranchOff: Git-like branching for ChatGPT conversations" width="100%">

<br>

![Chrome Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-black?logo=googlechrome&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-black?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-black?logo=typescript&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-black?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-optional-black?logo=supabase&logoColor=white)
![Vitest](https://img.shields.io/badge/tests-Vitest-black?logo=vitest&logoColor=white)
![MIT License](https://img.shields.io/badge/license-MIT-black)

</div>

## Overview

**BranchOff** is a Chrome extension that adds Git-style branching to ChatGPT conversations. Long chats tend to wander: you want to explore a side question, try a different approach, or follow a tangent, but doing it in the same thread derails the original. BranchOff lets you select text in a ChatGPT message, branch off from exactly that point, and keep working in a separate thread. The original conversation is never altered.

Branches are organised in a side panel as a tree, so you can see where each one started, continue it, nest further branches inside it, archive it, or merge useful messages back.

<p align="center"><img src="docs/images/main-panel.png" alt="BranchOff side panel showing a branch tree and a branch conversation" width="900"></p>

## Features

Everything in this list is implemented in the code. Items marked *not verified* are covered by unit tests with a mocked `chrome` API but have not been exercised in a real browser session.

**Branching**
- Select text in a ChatGPT message and click the floating **Branch off** button (content script, `src/content/pill.ts`), or start a branch manually from the side panel.
- Name a branch, add an optional description and the selected text it starts from.
- **Nested branches**: branch from a branch ("Branch from here").
- Branches show as a Git-style graph with status markers: active, merged, archived.
- Rename, archive and restore branches. Each branch records where it started.
- **Merge to chat**: pick messages (or the whole branch) and recreate the question and answer in the original conversation. You review an editable message that starts with a link to the branch, then press **Send to ChatGPT** (or **Insert only** to send it yourself). ChatGPT cannot open BranchOff links, so the question, answer and needed context are written into the message. Nothing is sent without that button press.

**ChatGPT side chats** (optional per branch)
- A branch can run as a real ChatGPT conversation in a background tab, using your own ChatGPT login and ChatGPT's own page. No API key and no undocumented endpoints are used. Messages typed in BranchOff are confirmed against the page before they count as sent, and replies are captured once ChatGPT finishes them.
- Each branch gets its own brand-new conversation, so branches never share context by accident.
- **Branch deletion** stays safe: BranchOff never clicks ChatGPT's Delete. You delete the conversation in ChatGPT, BranchOff verifies it is gone, and only then removes its local copy. See [docs/SIDE-CHATS.md](docs/SIDE-CHATS.md) for the full flow, failure handling and honest limitations.
- Live ChatGPT behaviour depends on ChatGPT's page markup and was checked against a synthetic page, not live ChatGPT in an automated run (*not verified* end to end).

**Accounts** (optional, needs your own Supabase project)
- Email and password registration and sign-in, with email verification and password reset by code.
- **Google** and **GitHub** sign-in (OAuth with PKCE through `chrome.identity.launchWebAuthFlow`).
- Profile (display name), sign out, and account deletion (server-side function, cascades to all your rows).
- A privacy setting for what may sync. **Cloud sync of branches is not built yet**, so today signing in manages your account only. See [Roadmap](#roadmap).
- Without a configured project the extension works fully local and the Account screen says so.
- Real Google and GitHub sign-in against a live project is *not verified* by the automated tests (the flow is unit-tested with mocks).

**Interface**
- Chrome **side panel** UI built with React.
- **Themes**: System default, Light, Dark and Monochrome (flat black and white), applied before first paint and remembered.
- **Settings** with a horizontally scrollable segmented tab bar (Profile, Account, Appearance, General, Privacy), sliding indicators, density (comfortable or compact) and a reduce-motion option.
- Glass-inspired surfaces and edge-fading ("liquid") scrolling.
- **General → Enable Side Panel on Other Websites** (default on). Off limits the panel to ChatGPT tabs, using `chrome.sidePanel.setOptions`. The panel show/hide behaviour is *not verified* in a real browser; the API calls are unit-tested with a mocked `chrome`.

## Screenshots

All screenshots are of the real built side panel, captured headlessly from the production build. Because a normal web page has no Chrome extension APIs, the capture harness supplies a mocked `chrome.storage` seeded with **sample branches and a sample account ("Ada Lovelace")**. The UI is real; the data is demo data.

| Branch creation | Branch management |
|---|---|
| <img src="docs/images/branch-creation.png" alt="New branch form" width="380"> | <img src="docs/images/branch-management.png" alt="Branch actions menu" width="380"> |

| Sign in | Account |
|---|---|
| <img src="docs/images/login.png" alt="Sign in with Google, GitHub or email" width="380"> | <img src="docs/images/account.png" alt="Signed-in profile" width="380"> |

| Settings |
|---|
| <img src="docs/images/settings.png" alt="Settings tabs" width="380"> |

**Themes**

| Light | Dark | Monochrome |
|---|---|---|
| <img src="docs/images/theme-light.png" alt="Light theme" width="290"> | <img src="docs/images/theme-dark.png" alt="Dark theme" width="290"> | <img src="docs/images/theme-monochrome.png" alt="Monochrome theme" width="290"> |

## Installation

Requirements: Node.js 18 or newer (required by Vite 6), npm, and Google Chrome 116 or newer (the manifest's `minimum_chrome_version`).

```powershell
git clone https://github.com/maxmonice/BranchOff.git
cd BranchOff
npm install
npm run build
```

`npm run build` type-checks, builds the side panel and service worker, then builds the content script, into `dist/`.

Load it in Chrome:

1. Open `chrome://extensions/`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `dist/` folder.
4. Open a conversation on [chatgpt.com](https://chatgpt.com) and click the BranchOff toolbar icon to open the side panel.

**After changing code:** run `npm run build` again, click the reload icon on the BranchOff card at `chrome://extensions/`, then refresh any open ChatGPT tab so the new content script loads.

Other scripts: `npm test` (Vitest) and `npm run typecheck`.

### Enabling accounts (optional)

Cloud accounts need a Supabase project. Without one, skip this section: BranchOff runs locally and nothing is sent anywhere.

1. Copy `.env.example` to `.env.local` and fill in two values:

   ```
   VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR-ANON-PUBLIC-KEY
   ```

   Use only the project URL (origin) and the **anon / publishable** key from Supabase, Settings, API. `.env.local` is git-ignored.
2. Rebuild with `npm run build`. When a project is configured, the build adds the `identity` permission and that single Supabase host to `dist/manifest.json`.

## Supabase configuration

1. **Create a project** at [supabase.com](https://supabase.com).
2. **Run the migration.** In the SQL editor, run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql). It creates `profiles`, `branches` and `messages` with row level security, a new-user profile trigger and the `delete_my_account()` function.
3. **Environment variables.** Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as above.
4. **Email authentication.** Enable the Email provider under Authentication, Providers. BranchOff verifies sign-up and password reset with an emailed code, so add `{{ .Token }}` to the *Confirm signup* and *Reset password* email templates (Authentication, Email Templates).
5. **Redirect URL.** Open BranchOff, go to Settings, Profile and expand *Google or GitHub not returning here?* on the sign-in form (without a configured project, the "Cloud accounts are off" screen shows it too). It shows the exact address, which has the form `https://<extension-id>.chromiumapp.org/`. Add it under Authentication, URL Configuration, **Redirect URLs**. A load-unpacked extension's id depends on its folder path, so re-add the address if the id changes.
6. **Google.** Create an OAuth client in Google Cloud Console (type *Web application*), set its authorised redirect URI to your Supabase callback `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`, then enable Google in Supabase and paste the client id and secret **into the Supabase dashboard only**.
7. **GitHub.** Create an OAuth App in GitHub (Settings, Developer settings) with the same Supabase callback URL, then enable GitHub in Supabase and paste its client id and secret into the dashboard only.

**Security notes**
- Never put the service-role key or any OAuth client secret in this repository, `.env.local` or the extension. The build only reads the two `VITE_` values above, and the anon key is designed to be public.
- Isolation is enforced by the database: every table has row level security with `user_id = auth.uid()` policies.
- If a sign-in fails with Chrome's "Authorization page could not be loaded", the cause is almost always a missing Redirect URL (step 5) or a provider callback mismatch (steps 6 and 7). The app shows Supabase's own error text where it can.

## Tech stack

Taken from `package.json`, the manifest and the build config.

| Area | Technology |
|---|---|
| Language | TypeScript 5 (strict mode) |
| UI | React 19 (side panel) |
| Build | Vite 6, `@vitejs/plugin-react`; a second Vite build for the content script |
| Extension | Chrome Manifest V3: side panel API, service worker, content script, `chrome.storage.local`, `chrome.identity`, `chrome.tabs` |
| Styling | Plain CSS with design tokens (`src/styles/`); no CSS framework |
| State | React hooks and context (`useBranches`, `useSettings`, `useAuth`); no state library |
| Auth and cloud | `@supabase/supabase-js` 2 (Supabase Auth and Postgres, optional) |
| Local storage | `chrome.storage.local`, one versioned key with migrations |
| Testing | Vitest |

## Architecture

```mermaid
flowchart LR
  subgraph Chrome
    CS["Content script<br/>(chatgpt.com)"]
    BG["Service worker<br/>(background)"]
    SP["Side panel<br/>(React)"]
    ST[("chrome.storage.local")]
  end
  GPT["ChatGPT page"]
  SB[("Supabase<br/>Auth + Postgres + RLS")]

  CS <-->|"selection, sync"| GPT
  CS -->|messages| BG
  SP <-->|messages| BG
  BG <--> ST
  SP <--> ST
  SP -->|"auth (optional)"| SB
```

```
src/
  background/   service worker: side panel gating, branch bindings, side-chat tabs
  content/      runs on chatgpt.com: selection pill, composer access, conversation sync
  sidepanel/    React app: pages, components, hooks, account and settings screens
  services/     branch logic, merge, deletion, outbox, chat de-duplication
  storage/      versioned local store, schema migrations
  auth/         Supabase client, provider registry, sign-in service, consent prefs
  settings/     theme and preference store
  styles/       tokens, layout, components, settings, brand layer
supabase/migrations/   database schema and RLS policies
docs/                  design notes and images
```

- **Branches** live in `chrome.storage.local` as the source of truth. All writes go through one function under a Web Lock, and the schema is versioned; data from a newer version is refused rather than overwritten.
- **Side panel and ChatGPT.** The content script, which only runs on `https://chatgpt.com/*`, reads selections and the page, and talks to the service worker by messages. The side panel never touches the ChatGPT page directly. Inserting text (merge) goes through the content script and fills (or, after you press Send to ChatGPT, submits) the message box of the original conversation only.
- **Authentication.** `signInWithOAuth` produces the provider URL with a PKCE challenge, `chrome.identity.launchWebAuthFlow` runs the provider flow, and the returned code is exchanged for a session. The session is kept in `chrome.storage.local`, not page storage.
- **Database.** `profiles`, `branches` and `messages` exist with RLS. At present the client reads and writes only the profile (display name) and calls `delete_my_account()`; branch and message tables are in place for the planned sync.

More design detail: [docs/ACCOUNTS-ARCHITECTURE.md](docs/ACCOUNTS-ARCHITECTURE.md) (an early proposal; where it differs from the code, the code and this README are current).

## Privacy and security

- **Local by default.** Branches, messages and settings stay in `chrome.storage.local` on your device. With no Supabase project configured nothing is sent to any service, and the only host permission is `https://chatgpt.com/*`.
- **With accounts on.** The build adds the `identity` permission and one Supabase host. Sign-in sends credentials or the provider code to Supabase. Your display name is stored in the `profiles` table. **Branches and messages are not uploaded by the current version**, whatever the sync preference says, because sync is not implemented.
- **Sync preference.** Settings, Privacy lets you choose This device only (default), Branches only, or Branches and messages. It is stored on the device and records your consent for the future sync feature.
- **Credentials.** Only the project URL and the public anon key are in the build. Service-role keys and OAuth client secrets are never used by the extension and must stay in the Supabase dashboard.
- **Row level security.** Every table enables RLS with `user_id = auth.uid()` policies, and `user_id` defaults from the database session, so a client cannot write rows as someone else.
- **ChatGPT.** BranchOff uses your existing ChatGPT login through ChatGPT's own page, never sees your password, and does not call private ChatGPT APIs. It only submits into your original conversation when you press Send to ChatGPT in the merge dialog.

## Roadmap

**Done**
- Branching from selected text, nested branches, archive and merge flow
- ChatGPT side chats with confirmed delivery, de-duplication and verified deletion
- Side panel UI, four themes, settings, side-panel scope toggle
- Email, Google and GitHub authentication, profile, account deletion
- Supabase schema with RLS

**In development / not built yet**
- Cloud sync of branches and messages (schema ready, sync engine not written)
- Importing existing local branches into an account on first sign-in

**Planned ideas** (no commitments)
- Real-browser end-to-end tests for the side panel and ChatGPT flows
- More sign-in providers (the provider list is a single registry in `src/auth/providers.ts`)

## Contributing

1. Fork the repository and create a branch for your change.
2. `npm install`, then `npm run build` and `npm test`. Both must pass; `npm run typecheck` is part of the build.
3. Keep changes focused, add or update Vitest tests for new logic, and keep the UI working in all four themes.
4. Never commit `.env.local` or any secret.
5. Open a pull request describing what changed, why, and how you tested it. Mention anything you could only test with mocks.

Issues and ideas are welcome.

## License

Released under the [MIT License](LICENSE).
