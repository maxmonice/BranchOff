# Accounts, cloud storage and sync: architecture proposal (A1)

Status: **Supabase approved by the owner.** Foundation code (A2-A5) is in the repo; no Supabase project exists yet, so nothing has run against a real backend. No credentials are in the repository.

## 1. Audit of what exists (reusable as is)

| Area | Today | Consequence |
|---|---|---|
| Stack | React 19 + TS + Vite, MV3, side panel + service worker + content script | Backend client runs in the service worker and panel; no new build system |
| Data | One versioned key `branchoff` in `chrome.storage.local`; migrations in `src/storage/schema.ts`; all writes go through `updateState` under a Web Lock | Stays the **local cache and source of truth while offline**. Sync is layered on top, not a replacement |
| Models | `Branch` (+ `description`, `hiddenContext`, `visibleInitialMessage`, `chat: ChatLink`, `deletion`), `Message` (`id`, `role`, `text`, `shown`, `synced`, `delivery`) | Maps cleanly to relational tables. Local-only fields (`delivery`, `tabId`, `connection`, `generating`, `preview`, `needsUser`) are **never** synced |
| ChatGPT sessions | Background tab per branch; `chat.url`/`chatId` are references | Synced as references only. Tab ids, cookies and tokens are never stored or sent |
| Deletion | User deletes the ChatGPT conversation, BranchOff verifies, then removes local data; `removeLocally` | Cloud deletion is a **third, separate** step after local removal (tombstone). The existing safeguards are untouched |
| UI | Glass tokens (`tokens.css`), `.glass`, dialogs, chips, `Splash` (new) | Auth screens reuse these; no new design system |
| Permissions | `storage`, `sidePanel`, host `chatgpt.com` | Accounts add `identity` and one backend host (see §3) |

Git: 51 uncommitted paths from earlier milestones are preserved; nothing is committed.

## 2. Backend options

| | Supabase (Auth + Postgres) | Firebase (Auth + Firestore) | Spring Boot + Postgres |
|---|---|---|---|
| Google/GitHub/email auth, verification, reset | Built in | Built in | Build and maintain all of it (OAuth, PKCE, mail, sessions, refresh) |
| Extension OAuth | `chrome.identity.launchWebAuthFlow` + PKCE, documented pattern | Popup flows are not allowed in MV3; needs `launchWebAuthFlow` plus credential exchange or an offscreen document | Same as Supabase, but you write the server side |
| Relational data (branch tree, ordered messages) | Native Postgres | Document model; tree/ordering queries and integrity are awkward | Native Postgres |
| User isolation | **Row-level security** enforced in the database | Security rules (good, but a separate DSL) | Hand-written authorization in every endpoint |
| Ops and cost | Managed; free tier covers a personal/early product | Managed; free tier; pay-per-read costs can surprise sync-heavy apps | You host and patch a server and DB (cost and on-call) |
| Lock-in | Low (standard Postgres, open source, self-hostable) | High | None |

**Recommendation: Supabase.** It gives every required auth method with the recommended security practices, enforces isolation in the database rather than in code I could get wrong, fits the relational model, and needs no server to operate. A custom Spring Boot backend is the right choice only if you later need server logic beyond CRUD + RLS; the sync protocol below does not depend on Supabase specifics, so that move stays possible.

## 3. Extension-specific design

- **OAuth:** `chrome.identity.launchWebAuthFlow` with PKCE and a per-attempt `state`; redirect `https://<extension-id>.chromiumapp.org/`. Cancellation and failure return clear UI states. The extension id must be fixed (`key` in manifest) so the redirect URL is stable.
- **Secrets:** only the project URL and the **anon (publishable) key** ship in the extension; they are designed to be public and are useless without RLS-permitted sessions. The service-role key and OAuth client secrets live only in the Supabase dashboard, never in the repo or the extension.
- **Sessions:** access token (short-lived) + refresh token in `chrome.storage.local` under a dedicated key, refreshed in the service worker; logout revokes the session and wipes both. Expired/invalid refresh moves the app to a signed-out state with local data intact.
- **Permissions added:** `identity` and host permission for the one Supabase project origin. This is a visible permission increase and will be stated in the README and store listing.
- **Provider extensibility:** an `AuthProvider` id (`email | google | github`) in one table of provider configs; adding Apple/Microsoft/Discord means one config entry plus enabling it in Supabase.

## 4. What is synced (and consent)

Synced, per signed-in user: `profiles`, `branches` (name, description, parent, original conversation ref, status, timestamps, **session reference**: ChatGPT URL/id and sync status), `messages` (id, branch, role, text, order, timestamp, source).

**Not synced, ever:** cookies, tokens, ChatGPT credentials, tab ids, delivery/outbox state, previews.

**Consent:** message text and the captured parent-conversation context (`anchor.context`, `hiddenContext`) can contain private conversations. Proposed default: first sign-in asks once, with three choices: *sync branches only (names, structure, ChatGPT links)*, *also sync message text*, or *stay local*. Content upload is off until the user opts in; it can be changed or withdrawn in Settings (withdrawing deletes the uploaded content).

## 5. Schema sketch (Postgres, RLS on every table)

```
profiles(user_id pk -> auth.users, display_name, avatar_url, settings jsonb, created_at)
branches(id uuid pk, user_id, parent_id, name, description, conversation_url, status,
         chat_url, chat_id, session_state, hidden_context, rev int, created_at, updated_at, deleted_at)
messages(id uuid pk, user_id, branch_id, role, body, position, source, created_at, deleted_at)
policies (each table): USING/WITH CHECK (user_id = auth.uid())   -- the client never supplies the user id
```
`user_id` is set by a database default from `auth.uid()`; the client cannot choose it. Account deletion removes the auth user and cascades to all rows.

## 6. Sync and conflict strategy

- **Local stays authoritative offline.** Every local change is saved first, then queued (outbox of record ids + op), exactly like message delivery today.
- **Branch metadata:** optimistic concurrency with a `rev` counter. Push succeeds only if the server `rev` equals the base `rev` the client last saw; otherwise the client pulls and **merges per field by `updated_at`** (newer wins), never overwriting newer cloud data with older local data. Genuinely simultaneous edits to the same field surface as *Needs attention* with both versions kept.
- **Messages:** append-only, keyed by id, so merging is a set union (duplicates impossible). Order by `position` then time.
- **Deletes:** tombstones (`deleted_at`) so a deletion on one device propagates and is not resurrected by a stale device. Deleting a branch syncs after the existing local/ChatGPT deletion flow finishes.
- **Failures:** the outbox is idempotent (client-generated UUIDs, upserts); interrupted syncs resume; offline shows *Offline* and reconnect triggers a drain.
- **UI states:** Synced, Syncing, Offline, Sync failed, Needs attention.

## 7. First sign-in and migration

On first sign-in: create the profile, look at cloud and local data, and show a confirmation ("Import N branches and M messages to your account?"). Import is keyed by the existing branch/message UUIDs, so re-running or two devices importing the same data cannot duplicate it. Existing cloud rows are never overwritten by an import; differences go through the §6 merge.

## 8. What I need from you (cannot be done by me)

1. Approve Supabase (or choose another option) and approve the added `identity` + one backend host permission.
2. Create the Supabase project and give me the project URL and anon key (no service-role key).
3. Create the Google and GitHub OAuth apps and paste their client id/secret **only into the Supabase dashboard**; I will give the exact redirect URLs.
4. Choose the content-sync consent default (§4).

Until the project exists, auth cannot be tested against a real provider, so milestones A2 onward will not be claimed as working before they are.
