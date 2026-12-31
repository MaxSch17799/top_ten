# Room chat and universal joining

The homepage accepts a four-digit lobby number and opens the existing `/g/:code` route. Leading zeroes are preserved. That route discovers the game, reuses a saved seat or presents its existing join form. Entering a code never automatically obtains a seat or bypasses admission rules. Missing rooms and connection failures have separate messages and a code-correction form.

## Player experience

Top 10, Just One, Sounds Fishy, UNO, Monopoly Deal, Flip 7, Skyjo, Wikipedia Race, Sea Salt & Paper and Pompen of verzuipen share one communication service and drawer. Wavelength deliberately keeps its existing discussion chat. This release adds social communication alongside existing gameplay; it does not make verbal game modes fully playable through text.

Chat starts closed, with no sounds. The toolbar reserves space above the game. Desktop uses a nonmodal drawer; narrow screens use a modal panel fitted to the visual viewport. Return to game is always available. Each adapter supplies the current viewer's action-needed indicator and public deadline; chat never pauses a game. An open panel keeps its draft when decisions arrive.

- Enter sends; Shift+Enter inserts a line; IME composition does not send. Drafts survive closing the drawer and refresh for up to 24 hours in this tab. A pending send captures its text separately, so its acknowledgement cannot erase a newer draft.
- Initial history, own messages and repeated snapshots do not increase unread counts. Clear and trimming remove deleted messages from the unread badge. Quiet mode suppresses badges and reaction effects; disabling it does not produce a backlog.
- The host independently controls text and reactions, and can clear the shared history after confirmation. These controls remain available when normal speaking is restricted.
- Six reactions use a short effect in a fixed rail, with a three-second identity cooldown, an aggregate limit, at most three effects and no queue. Reduced motion removes animation. Hidden, quiet, disconnected and expired events are dropped; reconnect does not replay effects.
- Removed or invalid saved seats show an explicit forget/rejoin choice. Only that room's credential is removed, along with the legacy current credential if it belongs to the same room. Rejoining may still fail under normal game admission rules.

Just One allows free text in lobby, selection and results. Clue collection, review, guessing and answer review allow only fixed logistical messages. Sounds Fishy permits public elimination discussion and results, with only logistics during preparation/private collection. These rules apply to hosts too. Logistics are Be right back, Connection trouble, Ready and Please explain the rules. Pending/spectator identities can read but cannot send. Displays receive neither transcript nor reactions from the shared service. Wavelength retains its legacy snapshot behavior, which includes its existing transcript in authenticated display data even though its display UI hides discussion.

## Implementation boundaries

| Boundary | Files |
| --- | --- |
| Public protocol, reaction/logistics codes and snapshot ordering | `shared/communication.ts` |
| Bounded history, settings, receipts, limits and broadcasts | `backend-do/src/platform/communication.ts` |
| Read-only game-owned membership, lifecycle and speaking policy | `backend-do/src/platform/communicationAccess.ts`, each opted-in `room.ts` |
| Serialization of HTTP, alarms and socket mutations | `backend-do/src/game.ts`, `platform/execution.ts`, `platform/transport.ts`, Top 10's socket wrapper |
| Existing connection's credential/events/wake/poll bridge | `frontend/src/hooks/useGameConnection.ts` |
| Snapshot merger, pending requests, unread and transient effects | `frontend/src/communication/channel.ts` |
| Drawer, accessibility, drafts and scoped CSS | `frontend/src/communication/RoomCommunications.tsx`, `communication.css` |
| Lobby-code entry and existing discovery | `components/LobbyCodeForm.tsx`, `GameSelection.tsx`, `GameRoute.tsx` |

`RoomAdapter.communication()` is optional. It returns an authoritative projection, never secrets for the browser, and must not run rules or write game state. Normal game operations and alarms still advance due decisions. The dispatcher refreshes communication permissions after those transitions. The frontend reuses the actual `useGameConnection` instance and opens no additional game socket. Old `/info` responses without `communication: true` do not mount the new feature.

Authenticated GET/POST `/api/game/:code/communication` and `COMMUNICATION_SYNC` carry bounded full snapshots. `REACTION` is ephemeral. Current membership is checked for each request and recipient; displays and removed players are excluded. Knowing a code alone does not authenticate, although normal joins remain self-service where the game permits them.

Socket and HTTP responses enter the same ordered merger. A runtime stream/view, durable revision, game version and server timestamp prevent a stale response restoring cleared history or old permissions. Identity replacement invalidates outstanding responses. Full snapshots recover missed deletions/settings even when no new message follows. A socket snapshot containing an own message's request ID can confirm a send whose HTTP response was lost.

## Persistence and lifecycle

Only the additive key `platform:communication:v1` is written. It is tied to a hash of the existing room's stable server-only capability, so orphan data cannot attach to a new owner. It never identifies or reserves a room during dispatch. Existing game values, namespace/class/binding names and browser session keys are preserved.

Communication writes use their own transaction, never `commitRoom` or alarm APIs. Persist the cloned message, receipt and durable admission counters together before publishing memory/broadcasting. A failed or uncertain transaction invalidates the cache. Broadcast failure cannot reject an accepted send. Reactions do not write storage.

Request IDs contain an immutable absolute expiry: `c1.<expiry-ms>.<uuid>`. The window is at most 120 seconds using server time. Identical actor-scoped retries return the retained receipt; different content under the same ID conflicts. Expired IDs reject rather than becoming fresh sends. Clear removes message bodies and preserves receipt digests, so retry cannot resurrect text. A receipt confirms persistence, not reading. The client never automatically replaces an uncertain request with a new ID. After expiry it offers an explicit return of the text to the draft, with delivery still described as unconfirmed.

Text/logistics use a per-player token bucket of one message per two seconds, burst two; the room aggregate is two per second, burst four. Host controls have their own one-per-second, burst-two allowance and settings revision check. Reserve 256 normal and 128 host receipts through expiry. Receipt capacity applies backpressure instead of discarding live receipts. Bounds are 300 Unicode code points per message, 4 KiB per request, 80 messages/64 KiB encoded history, 512 bytes per receipt/192 KiB receipts, and 288 KiB total encoded state. Metadata and UTF-8 bytes count toward these limits; 80 retained messages is a ceiling, not a guarantee.

History survives rematches. A witnessed automatic completion grants 30 minutes of posting, persisted through eviction. Unknown historical completion times are read-only. Explicit host ending and inactivity close posting immediately. Rematch reopens according to current membership/phase. Each message expires after 24 hours; new conversation cannot extend older messages. Expired content is filtered on read and pruned on later writes. This is lazy expiry, not exact-time physical deletion of idle storage. Clear cannot retract copies already received by other devices.

The transcript is plain text, sent with `no-store`, excluded from the PWA API cache, and omitted from usage tracking. Do not add message bodies to logs or analytics. Unsent drafts stay in session storage. Pending retry commands currently live in memory for the current page; a refresh does not automatically resend them.

## Verification and rollback

Run the normal root checks/builds and local browser suite. Focused commands using existing dependencies:

```sh
npx tsx --test tests/communication.test.ts tests/communication-client.test.ts tests/communication-runtime.test.ts
npm run test:e2e -- tests/e2e/communication.spec.ts --trace off
```

Tests cover seven adapters, Wavelength exclusion, pinned rollback with populated communication storage, orphans, current host/spectator/display authority, secret phases, lifecycle, Unicode/byte budgets, saturation, exact retries, clear, stale responses and ephemeral effects. SQLite tests inject failed writes/lost commit acknowledgements and evict objects, and use real local WebSockets to verify recipient-specific sync and display exclusion. Browser scenarios exercise two devices, one active game socket per device, mobile sizing/focus/drafts, lost HTTP acknowledgements, independent switches, clear/reconnect, quiet/reactions, gameplay attention, invalid-seat recovery and joining all eight games.

Emulated viewport changes do not certify physical iOS/Android software keyboards. Check those devices before release. This work includes no deployment or production-lobby tests.

Verified locally on 10 November 2026 at baseline `0fbacdb` plus the uncommitted implementation:

- Both TypeScript projects, ESLint, all 393 Node tests, frontend production build and Worker deployment dry run passed.
- The full 71-scenario browser run passed all 56 existing scenarios and 14 new ones. One new display assertion incorrectly counted frontend module/CSS downloads as transcript requests. After correcting its API-path matcher and adding the held-chat-readback assertion, all 15 communication/join scenarios passed in the focused rerun.
- No game engines, generated banks, lockfiles or Wrangler configuration changed. HEAD stayed at the inspected baseline; no commit, push, deployment or data migration was performed.

Rollback can remove the optional communication capability/provider or return to the preceding application version. The sidecar is inert to old ownership/game code; tests run pinned historical gameplay with it present. Preserve the key during rollback and never delete game keys, change resource identities or migrate lobbies as part of disabling chat. Wavelength unification, individual moderation, TV chat and a durable client outbox remain separate work.

The [revised specification](proposals/2026-11-09-room-chat-implementation.md) records the audit corrections and product decisions; the original proposal retains the external UX research.
