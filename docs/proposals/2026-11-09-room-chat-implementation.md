# Room communication: audit revision and implementation specification

9 November 2026; baseline `0fbacdb`. Supersedes the original proposal. Implementation is authorized locally; deployment is outside this task.

## Confirmed decisions

The owner selected shared social chat alongside existing gameplay, phase-aware limits with logistical messages, history through rematches, 30 minutes after automatic completion, per-message 24-hour expiry, and preservation of Wavelength's existing discussion initially. No product questions remain for this release.

Keep default text/reactions on, the panel closed and sound off. Include independent host switches, clear history and personal quiet mode. Defer individual moderation/hiding, TV presentation, player anchors, artwork/docking, full text-only game conversions and Wavelength unification.

## Current seams and operation ordering

Top 10 isolation, registration, `SerialExecutor`, atomic game persistence, transport utilities, shared command retries and interface language already exist. Build on them, without repeating the refactor or moving unrelated files.

Add a small optional adapter method exposing authoritative membership, current host, safe speaking permissions, lifecycle and existing sockets. Game-private state and phase enums remain in adapters; the shared service never guesses internal storage shapes. Wavelength does not opt in.

Dispatcher requests/alarms and socket mutations share the executor. Explicitly route socket callbacks through it without recursive/nested queuing. Direct adapter tests retain a fallback gate when no dispatcher is registered. The existing game requests/alarms advance due transitions and then publish fresh permissions. Communication accessors are read-only: chat never triggers or extends game timers; the service checks room expiry independently. Capture the previous game lifecycle before a cold request/alarm/socket transition so a witnessed completion can start its grace window. An already completed historical room gets no fabricated grace.

Communication persistence uses its own transaction and never alarm APIs. Do not use `commitRoom`, which sets/deletes the game alarm. There is one scheduled alarm per object. Physical timed cleanup is deferred. [Cloudflare alarms](https://developers.cloudflare.com/durable-objects/api/alarms/).

## Interface and game policies

One room-scoped overlay, mounted around the registered game, uses a reserved toolbar rather than covering fixed decision controls. Nonmodal desktop drawer; mobile dialog sized to the visual viewport including keyboard. Include public phase/turn/timer status and Return to game. Decision arrival shows a return prompt, not forced closure. Mobile focus containment applies only while open; restore focus to a surviving launcher and stop typing shortcuts reaching the board. Timers continue.

Preserve drafts/reading position. Enter sends except during IME composition; Shift+Enter inserts a line. Capture immutable text per pending send: subsequent edits cannot be erased by its acknowledgement. Initial history, own messages, reactions and reconnect replay do not count as unread. Quiet mode suppresses badges/effects and advances the local read baseline. Autoscroll only when already at the bottom.

Happy/laugh/sad/frustrated/celebrate/applause reactions use one rail, 1–2 second effects, maximum three simultaneous effects and no queue. Three-second per-identity cooldown plus room burst bound. Drop events while hidden and all effects on backgrounding; establish a fresh live boundary on wake. Reduced motion uses static labels. No offline retry/replay. Displays receive no transcript or reactions.

| Game | Free text/reactions | Fixed logistics |
| --- | --- | --- |
| UNO, Deal, Flip 7, Skyjo | Participating players in lobby/play/results | Available |
| Top 10 | Active admitted players; never insert secret numbers automatically | Available |
| Just One | Lobby, selection, result/completed; suppress hints during clues/review/guess/adjudication | Available to participants during silence |
| Sounds Fishy | Lobby, public elimination discussion, results/completed; suppress preparation/private collection | Available to participants during silence |
| Wavelength | Existing discussion and permissions unchanged | No additional channel |

Logistics are fixed codes for Be right back, Connection trouble, Ready and Please explain the rules. No arbitrary text/reactions through that command. They share host text controls and message admission limits. Hosting never overrides speaking restrictions. Pending/spectator identities are read-only; only the requesting viewer's safe permissions are returned, not a hidden-role permission roster.

## Connection and authoritative synchronization

Reuse the actual connection instance. A stable room bridge receives the hook's effective credential/reactive same-tab joins, not a second hook or one-time localStorage read. Preserve existing session keys/precedence and `clearSession()` behavior. Invalid credentials offer an explicit room-specific forget/rejoin choice, never silent replacement or guaranteed admission.

GET/POST `/api/game/:code/communication`, one `COMMUNICATION_SYNC` envelope and ephemeral `REACTION`. `/info` advertises support additively. Old servers/fixtures without support do not mount it. Existing `STATE/PING` remain intact. Fallback shares the existing poll/wake cadence.

Communication readback runs independently of gameplay readback: a slow or failed conversation request must not hold game command locks or controls. Identity replacement cancels sends still waiting for a deadline refresh; simultaneous sends waiting for that same refresh cannot open overlapping submissions.

Use bounded full snapshots, not a durable delta log. Include room, epoch, monotonic view ordering, durable change revision, current permissions/settings/history, real server time and a request deadline. Subscribe before initial fetch. Socket and HTTP pass through the same merger: reject older responses and previous identities/incarnations; replace history authoritatively. Permission-only game transitions, clear and settings changes cause sync even without a message. GET always evaluates current permissions. Reconnect establishes a fresh incarnation boundary. A socket snapshot containing a pending request ID can confirm persistence despite a lost HTTP acknowledgement.

Chat must not change gameplay snapshot version/received-at clocks, revisions, generations, replay IDs, random state, pending decisions or inactivity/turn deadlines. A committed chat broadcast failure must not turn persistence into a rejected send.

## Enforceable requests, receipts and bounds

IDs are `c1.<absolute-expiry-ms>.<uuid>`: expiry is part of the immutable complete ID. Obtain deadlines from server sync; reject elapsed IDs and deadlines more than 120 seconds ahead. A missing expired receipt cannot turn an old ID into a fresh send. Changing expiry changes the ID.

Authenticate; validate ID/deadline; find the actor-scoped receipt; compare SHA-256 command digest. Identical retries return the original acknowledgement without rebroadcasting or restoring deleted text. Different content under the same ID conflicts. Receipts contain a digest/acknowledgement, not a second message body. They confirm persistence, not reading by others.

For new commands: recheck current permission/limits; clone; atomically persist message/receipt/durable admission counters; publish memory; acknowledge/broadcast. On uncertain commit invalidate memory and recover from storage on the same-ID retry. Retain receipts through expiry, independently of visible history. Saturation rejects new commands with retry timing rather than discarding unexpired receipts.

Concrete capacity:

- Retry window 120 seconds. Player text/logistics: one token/two seconds, burst two. Aggregate text: two/second, burst four, allowing at most 244 unexpired receipts; reserve 256 slots.
- Host settings/clear have a separate one/second, burst-two allowance: reserve 128 slots. Text flooding cannot consume this control quota.
- Maximum 384 receipts and 512 encoded bytes each, 192 KiB receipt budget. History: at most 80 messages and 64 KiB encoded including metadata. Bounded metadata/limits plus overall 288 KiB serialized ceiling.
- Text: at most 300 Unicode code points; command request at most 4 KiB. Test emoji/combining characters. Rate limits apply across tabs to identity, not a shared household IP.
- Host settings carry an expected settings revision. A send before disable may deliver; one processed afterward rejects and retains the draft. Reaction rate limits are separate and do not consume text receipts.

These are conservative application budgets for this repository's SQLite objects, not the legacy comment's presumed universal 128 KiB platform limit. [Cloudflare storage limits](https://developers.cloudflare.com/durable-objects/platform/limits/).

## Lifecycle and compatibility

One additive communication value is tied to a stable server-only room-incarnation fingerprint. Orphan values never identify/reserve/create rooms; mismatched fingerprints start fresh. Preserve all game keys, class/binding/namespace identities, credentials, browser keys and routes.

Expire each message after 24 hours on access/write; newer conversation cannot extend old content. Keep history through rematches. Persist the timestamp of witnessed automatic completion and allow 30 minutes of result conversation. Unknown historical completion times are read-only rather than receiving a fabricated grace period. Explicit ending/inactivity expiry closes posting immediately; rematch reopens according to current membership and phase. Lazy access expiry does not promise exact-time physical deletion in idle objects. Cleanup never changes the game alarm/key.

Clear removes retained bodies but preserves receipts and publishes replacement history. It cannot retract copies already received. Use plain text, `no-store`, no authenticated PWA caching and no message bodies in logs/usage telemetry. Code knowledge alone grants no read/post endpoint; joining remains self-service wherever existing game rules permit it.

Keep Wavelength's transcript, endpoint and inline discussion intact for this release. Its later unified rollout needs explicit mixed-version/new-lobby policy and browser coverage; a refresh error alone is insufficient. No legacy-history bridge now. Rollback can disable new communication but must continue loading games with the additive key present.

## Universal joining

Homepage labelled string input, numeric keyboard hint, exact four digits, paste/Enter and explicit Join. Preserve `0042`; navigate directly to `/g/<code>`. Existing route performs the lookup once, then reconnects a valid saved session or presents the existing nickname/admission flow. No backend directory or new URL.

Differentiate definite missing rooms from network failures; retain retry and code correction. Explicit invalid-seat recovery forgets only the chosen room, preserving unrelated sessions and existing `clearSession` semantics. Full/started/late-join rules remain authoritative. Translate shared copy through the current interface-language service. Preserve all invitation/QR/legacy routes.

## Delivery and verification

Implement universal join, then server contract/serialization, text bridge/overlay (Skyjo, Flip 7, UNO, Deal, then Top 10/Just One/Fishy), then reactions/logistics. Adopt through one service, with small game policies; no copied infrastructure. Wavelength is deliberately deferred.

Test frozen fixtures with populated/orphan communication storage, ownership/collisions, failed writes and lost acknowledgements in the local SQLite runtime, reload/rollback, deadlines/byte limits, expiry/conflicting duplicate IDs/saturation, clear followed by retry, host transfer/removal/silence/disable races, stale HTTP after socket snapshots and permission updates without new text.

Browser checks: separate rooms, two live players, pending/display permissions, actual socket counts, reconnect/polling, draft edits during pending sends, scroll/focus/IME/mobile viewport, decision arrival, quiet/unread baseline, hidden/wake/cooldown/reduced-motion effects. Desktop emulation cannot certify every physical software keyboard; record that limitation. Use explicitly local services and existing dependencies, then typecheck/lint/build and relevant existing game regressions. Do not deploy or contact production.

Research references remain in the original proposal: PlayingCards.io/Jackbox for direct joining; Colonist for minimized chat/drafts/mobile handling; Supercell for muted/cooldown reactions; Lichess for personal focus. They support interaction patterns, not our protocol or exact limits.

## Implementation record

Local implementation followed this scope, using the existing application baseline and no package/config/resource migration. The [maintainer guide](../communication.md) describes the delivered behavior, extension points, verification and rollback. Wavelength unification, individual moderation, displays, physical-device keyboard certification and a durable client outbox remain outside this release. No deployment is included.
