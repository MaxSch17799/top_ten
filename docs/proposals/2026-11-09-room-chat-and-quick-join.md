# Proposal: shared room chat, reactions and joining by lobby number

**Superseded for implementation:** read the [audit revision and confirmed decisions](2026-11-09-room-chat-implementation.md). This original proposal is retained as review history; its open questions and Wavelength transition are not the implementation specification.

Status: proposal only. No application implementation is part of this document.

Prepared 9 November 2026. Inspection began at HEAD `3003ddb` with another agent's compatibility, documentation and unsupported-display work already in the working tree. That agent committed those changes as `f6bd355` during this review. Those files were observed but not edited. Source paths and line numbers below describe that inspected code; the ongoing refactor may relocate them.

## Recommended experience

Add one room-wide communication feature to all eight games: a small **Chat** launcher, an optional panel, and a short reaction picker. Reuse the current room identity and connection. Keep communication separate from game actions and game rendering, while allowing each game to decide when speaking would break its rules.

On the main game-selection page, put **Join a lobby** above the game cards. A guest enters four digits and presses Join or Enter. They land directly in the correct game, reconnecting to their existing seat or entering a nickname through the existing join flow. Choosing a game first is unnecessary.

Prioritize the direct-join form, then reliable text chat, then reactions. Do not make a complete platform refactor a prerequisite for the homepage improvement. For chat, establish the shared authentication, session and serialized-command seams before integrating eight games.

## What the repository already provides

| Observation | Evidence in the inspected checkout | Consequence |
| --- | --- | --- |
| The homepage lists games but has no universal code-entry form. | [GameSelection.tsx](../../frontend/src/components/GameSelection.tsx), lines 5-43 | The missing join feature is predominantly frontend work. |
| `/g/:gameId` already resolves a code through `/api/game/:code/info` and selects the game renderer. | [App.tsx](../../frontend/src/App.tsx), line 34; [GameRoute.tsx](../../frontend/src/components/GameRoute.tsx), lines 28-45 and 78-94 | Reuse this route. Do not invent a second room directory, lookup service or game-selection step. |
| Codes are four-digit strings in one Durable Object namespace. | [index.ts](../../backend-do/src/index.ts), lines 193-220 and 504-507 | Preserve leading zeroes, code ownership and dispatch precedence. |
| All eight games use the existing connection hook. It receives `STATE`, reconnects, polls and sends heartbeats. | [useGameConnection.ts](../../frontend/src/hooks/useGameConnection.ts), lines 8-140 | Extend the existing connection to carry a separate communication channel. Do not open another socket per game. |
| Sessions use `party-session-<code>` plus a legacy fallback; successful joins currently update state inside individual game components. | [session.ts](../../frontend/src/lib/session.ts), lines 3-27; for example [SkyjoGame.tsx](../../frontend/src/components/SkyjoGame.tsx), lines 197-222 | A global overlay needs an explicit reactive room-session source. Reading localStorage once at route level would miss same-tab joins. |
| Wavelength already has discussion chat with real gameplay restrictions. | [WavelengthGame.tsx](../../frontend/src/components/WavelengthGame.tsx), lines 105-168 and 1207-1208; [wavelength/engine.ts](../../backend-do/src/wavelength/engine.ts), lines 752-781 | Preserve it during rollout. A parallel unrestricted global chat would bypass Psychic/spectator restrictions. |
| Wavelength chat uses the game command envelope, updates snapshot version/expiry, and shares game storage. | [wavelength/engine.ts](../../backend-do/src/wavelength/engine.ts), lines 512-521 and 965-970; [wavelength/room.ts](../../backend-do/src/wavelength/room.ts), lines 16-35 | Do not copy this transport/storage coupling into the other seven engines. Treat its eventual replacement as an explicit compatibility change. |
| Player/display authentication and lifecycle handling still live in individual adapters; Top 10 remains embedded in the dispatcher. | [game.ts](../../backend-do/src/game.ts), lines 154-174 and 280-356; [skyjo/room.ts](../../backend-do/src/skyjo/room.ts), lines 237-261 | One service is feasible, but the route cannot safely authenticate by guessing a common internal state shape. |

This proposal builds on the boundaries in the revised [roadmap](../roadmap.md) and the frozen-state protections in [compatibility.md](../compatibility.md). It does not require implementing their eventual directory layout first.

## Lessons from comparable products

These are observations from public product/help pages, not hands-on multiplayer testing or claims about their internal implementation. Recommendations in the final column are design judgments for this repository.

| Reference | Observed pattern | Recommendation here |
| --- | --- | --- |
| [PlayingCards.io](https://playingcards.io/) | The homepage has a room-code field. Players choose a game when creating a room, while guests join directly by code. It explicitly expects conversation through another service. | Copy the direct entry pattern. Supply optional text chat because this platform should also work when another communication service is unavailable. |
| [Jackbox: how to play](https://www.jackboxgames.com/how-to-play) | Players use a common joining website and the code on the host screen; phones become controllers. | Keep the guest's task to entering the code. They should not need to know which game or display mode the host selected. |
| [Colonist patch notes](https://colonist.io/patch-notes) | Its release history records minimizing chat, retaining unsent mobile messages when closing it, correcting keyboard/send behavior, and preventing unwanted autoscroll. | Make minimization, draft preservation, keyboard handling and reading position acceptance criteria, rather than later polish. |
| [Clash Royale: emotes](https://support.supercell.com/clash-royale/en/articles/emotes-5.html) | An emote picker expresses emotions during play, with a mute control available from that feature. | Use a small, discoverable picker and put personal reaction muting beside it. Avoid a collection/shop system. |
| [Brawl Stars: pins](https://support.supercell.com/brawl-stars/en/articles/pins-3.html) | Pins include happy, sad and angry expressions; they are visible to other players, have a cooldown, and can be muted. | Sender-attributed, rate-limited reactions fit the requested playful feedback. Make disabling them equally easy. |
| [Lichess: Zen mode](https://lichess.org/page/zen) | A focus mode removes peripheral interface elements while retaining the board, clock and game controls. | Provide a personal quiet preference that keeps gameplay prominent without requiring the host to disable communication for the whole room. |

The exact launcher placement, animation duration and limits below are proposed defaults to test, not requirements inferred from these products.

## Chat and reaction interface

### Closed by default, easy to find

- Use one labelled launcher such as **Chat** or **Chat · 3**, with a nearby smile/reaction button. Avoid an unexplained icon as the only entry point.
- Place it in shared room chrome with reserved space. On small phones it may sit above the action bar and safe area; it must never cover a hand, grid target, dial control or host decision. Let each game expose a chrome slot rather than applying an arbitrary fixed position over every board.
- Keep the panel closed initially. Show a small, coalesced unread badge for other players' text messages. No message-preview toast, sound, vibration, flashing or forced opening by default.
- Preserve open/closed state during ordinary game updates and live Normal/TV switching. Do not reopen it on every round, response or reconnection. Reset identity-scoped state when the viewer or room changes.
- Offer **Quiet mode** locally: no unread badge, previews, sounds or reaction overlays. The launcher remains available. Host configuration and personal quiet mode are distinct.

### When opened

- Desktop: a roughly 320-360 px drawer. Mobile: a bottom sheet using the available dynamic viewport, initially around two thirds of its height, with room to expand for the keyboard.
- Include the conversation, sender names, clear send status, a text field, Send, Close and the reaction picker. Display a concise reason when sending is disabled.
- Closing preserves the unsent draft. Keep it in memory during normal play; sessionStorage may preserve it across refresh, keyed to room and viewer with a short lifetime. Never write drafts into the shared transcript or store player credentials in a preference key.
- Enter sends; Shift+Enter adds a line. Do not send while an input method is composing text. A visible Send button must work without first dismissing the mobile keyboard.
- Show **Sending**, **Sent**, and **Couldn't confirm delivery — retry** appropriately. Clear the draft only after acknowledgement, keeping enough pending-message data to retry the same request.
- Append new messages without moving someone who is reading older text. Show a **New messages** button instead. Preserve scroll position when history is trimmed or a message is removed.
- Use a properly labelled, keyboard-operable sheet/dialog with Escape/Close and focus restoration. Apply focus containment only while the modal sheet is open; do not trap the board when chat is closed. Announce new content politely when appropriate, without reading a full backlog on reconnect.
- Opening chat never pauses the game. Keep the timer/turn status visible where practical, and provide a clear return-to-game action. Avoid incoming chat taking focus away from a required decision.

A desktop pinned/docked layout would help frequent remote conversation, but should follow layout testing. It is not needed for the first release: making all eight boards reflow beside a sidebar is a larger task than adding an overlay.

### Quick reactions

Start with six labelled choices: happy, laugh, sad, frustrated, celebrate and applause. Use small emoji/CSS visuals initially; custom artwork can replace their renderer later.

- A reaction is a broadcast to the room, attributed to its sender. Do not introduce targeting another player, private reactions, custom text or a large sticker catalogue.
- Play a small 1-2 second pop/fade near an optional public player anchor, or in a common reaction rail when that player is off-screen. An anchor is an optional renderer detail, never a requirement for game rules.
- Keep effects clear of card choices and timers; use `pointer-events: none`. No whole-screen tint, camera shake or flashing.
- Start with a three-second per-player cooldown, server-enforced across tabs, plus a room-wide burst limit. Coalesce bursts into at most three visible effects and discard excess/stale effects rather than building a long queue.
- Give each event a unique ID, server timestamp and short expiry. Do not replay it after reconnect, refresh or returning from a background tab. Use a communication clock, not a paused game's `serverNow` clock.
- Respect reduced motion with a brief static sender/emoji label. Personal reaction mute hides the effect entirely. Reaction events do not create unread-message badges.
- Reactions are best effort: no offline queue, automatic retry or historical replay. When the live connection is unavailable, explain that reactions are temporarily unavailable while text can still use its reliable HTTP fallback.

## Host controls, permissions and rules

Put **Room communication** in the existing host tools and make it accessible from the chat header for hosts. Use two independent switches, **Text chat** and **Reactions**. Both changes apply immediately and are enforced by the server. Turning text off does not silently turn reactions off; the two states are visible together.

Recommended default: both enabled, panel closed, notification sounds off. The UI distinguishes **Off by host**, **Unavailable during this part of the game**, **Read-only viewer**, and a local quiet preference. A host can restrict communication further but cannot override a game's mandatory secrecy rules.

Host utilities should include removing a message, clearing the visible transcript, and temporarily muting one participant's communication without changing their seat or interrupting gameplay. An explicit confirmation is appropriate for clearing the whole transcript. Players can also hide another player's messages/reactions locally. Those local controls do not remove the sender from the room or globally mute them.

| Viewer | Default access |
| --- | --- |
| Current host | Same speaking restrictions as their game role; additional communication administration |
| Admitted player | Read and send when room settings and game policy allow |
| Existing authenticated spectator/pending participant | Read-only, subject to the game's membership policy |
| Dedicated TV display | No posting or administration. Hide and omit chat content by default; a host may explicitly enable a read-only public presentation if wanted |
| Someone who knows only the room number | Lookup/join flow only; no transcript, reactions or posting |

Resolve the current host from authoritative room state for every administration command. Recovered/transferred hosting must revoke the former host's privileges immediately. Never treat a client-supplied nickname, role, player ID or display flag as authentication.

### One implementation, with game-specific speaking permissions

Reactions can give hints just as text can. Apply the same game-specific restrictions to both channels. Do not hard-code a growing collection of game-ID checks into the overlay. Each adapter supplies a small policy returning `canRead`, `canSendText`, `canReact` and a safe explanation for that viewer; the service evaluates it again when a command executes.

Recommended starting policies for product/playtesting review:

| Game | Proposed behavior |
| --- | --- |
| UNO, Monopoly Deal, Flip 7, Skyjo | Public conversation during lobby, play and results for participating players. Never attach private cards or targets automatically. |
| Top 10 | Public conversation can carry the spoken-style answers needed for remote play. Remind players not to type their secret number. Chat is informal conversation; it does not submit/rank answers or change the round. |
| Just One | Permit free conversation in lobby/results. Suppress free text and reactions during private word/clue/guess phases so they do not become an extra clue channel. Existing clue/guess/review controls remain the official inputs. Consider fixed logistical phrases later if remote play needs them. |
| Sounds Fishy | Permit free conversation in lobby/results. Keep preparation, written submissions and elimination on the game's existing official controls; suppress an additional free-chat/reaction channel during those phases initially. A text-only version of verbal bluffing is a separate game-flow feature. |
| Wavelength | Preserve the existing authoritative Psychic silence, spectator and pause restrictions. Discussion remains available to eligible players. The host acting as Psychic has no exemption. |

The Just One/Fishy defaults are proposed new product behavior; they are not descriptions of an existing shared policy. Playtest whether they make remote coordination too difficult. Chat cannot prevent deliberate collusion through outside channels, and should not claim to. It should avoid inadvertently adding unrestricted hints where the application currently enforces silence.

Pausing a game is not universally the same as turning chat off: card-game players may need to discuss a break, whereas Wavelength currently rejects chat while paused. Keep this distinction explicit in game policy until a deliberate product change is chosen.

## Shared implementation boundary

```mermaid
flowchart LR
    UI[Shared chat sheet and reaction renderer] --> Store[Room session and communication store]
    Store --> Connection[Existing room connection]
    Connection --> DO[Existing room Durable Object]
    DO --> Social[Shared communication service]
    DO --> Adapter[Active game adapter]
    Adapter --> Engine[Game rules and private state]
    Adapter --> Context[Authenticated viewer and speaking policy]
    Context --> Social
    Social --> History[Bounded communication storage]
```

### Frontend

Mount the overlay once in a shared room-experience wrapper around the active game, after room lookup and with an authenticated viewer. Do not place a separate Chat implementation in eight renderers, or mount it globally on admin/home pages.

First establish a reactive session interface: bootstrap through the existing storage helper; successful joins/rejoins update the same provider/store. Switching room or viewer clears communication subscriptions and identity-specific UI. Existing display-token formats remain accepted by the adapter; the overlay does not parse eight varieties of token itself.

Extend `useGameConnection` with stable subscriptions for additional typed room events. Keep `STATE` processing and its gameplay version/`receivedAt` separate. A chat update should rerender chat, not replace a player's game projection or reset the game's clock offset. Avoid putting the entire transcript into every ordinary game snapshot.

A shared communication store/hook handles initial history, merging by server sequence and message ID, pending sends, unread position and fallback polling. It uses the existing socket and lifecycle listeners. When sockets fail, fetch communication updates on the existing reconnect/poll cadence with a separate cursor; do not create an always-running second polling loop per game.

Public contract, frontend UI and server service can eventually live under the proposed `shared/platform`, frontend `platform`/`ui`, and backend `platform` directories. Their responsibilities matter more than their initial filenames. Keep them out of individual rules engines.

### Backend and protocol

Run the communication service inside the existing room Durable Object. Reuse current player/display capabilities and the active adapter's membership checks. No separate namespace, D1 chat database, third-party messaging provider or new account system is necessary for this private-room feature.

Add an authenticated communication endpoint beneath the existing room route, handled once by the platform dispatcher. For example, GET `/api/game/:code/communication?after=<cursor>` and POST to that same endpoint with typed commands for send, settings, mute, remove and clear. Exact naming can follow the refactor; do not put chat into each game's `/action` switch.

Use separate socket envelopes, for example `COMMUNICATION_SYNC`, `CHAT_MESSAGE`, `COMMUNICATION_UPDATED` and `REACTION`. Keep existing `STATE` and `PING` behavior intact. Existing clients ignore unfamiliar events; new clients show the feature only when the server advertises support. Roll out server support before the UI.

Durable communication state has its own epoch/cursor and policy revision. It must not increment game `revision`, `generation`, round IDs or snapshot version, consume game replay IDs, change random state, or extend gameplay/host inactivity deadlines. A pending legal move must remain legal when another player chats or the host disables chat.

All membership/policy reads and communication commands must run through the same room serialization boundary as relevant game/host changes. Otherwise a cached role or phase could let a message through after a host transfer, removal or transition to silence. Recompute the viewer's communication permissions after relevant gameplay transitions even if no new chat message exists. Avoid nested locking and independent writers; integrate at the command boundary being established by the refactor.

For text sends: authenticate -> recognize a retained identical request -> evaluate current permissions/rate limits -> validate -> clone/apply to communication state -> persist -> publish in memory -> acknowledge/broadcast. Use server-assigned sender identity, nickname-at-send, timestamp and sequence. Do not serialize internal game state into communication events.

A retry carries the identical client request ID and content. Deduplicate across tabs/reconnects and a Durable Object reload within a documented retry window; return the original receipt without rebroadcasting. Retain receipts independently of visible message deletion/clearing. Bound their storage, but do not silently evict unexpired receipts and still promise safe retries: apply backpressure when needed. After the supported retry window, show that delivery cannot be reconfirmed rather than automatically inventing a new ID. Reactions need only short-lived live-event deduplication and never promise durable delivery.

Host settings commands also have IDs and expected communication-policy versions to avoid silently overwriting another host change. Broadcast their accepted order. A message accepted before disabling chat may be delivered; one processed afterward must be rejected. The client preserves the draft in the rejected case.

### Storage, lifecycle and limits

- Store chat and policy separately from existing game keys, for example one additive `platform:communication:v1` value. Missing state means an empty conversation with defaults; enabling chat must not rewrite a legacy game's saved state.
- A communication-only key never constitutes a game room, wins dispatch precedence or reserves/recycles a code by itself. Resolve a real existing owner before serving it; never create rooms on chat requests.
- Keep up to 80 recent messages and a 64 KiB encoded history budget, whichever is reached first. Count UTF-8 bytes including metadata, not just text length. Reserve separate bounded room for receipts/policy and enforce an overall size budget. These are conservative application budgets, to validate against the deployed storage backend's actual limits.
- Start with 300 Unicode characters per message and a small request-byte cap. Reject whitespace-only content, oversized requests, malformed commands and unknown reaction IDs server-side. Use an explicit definition of character counting and test emoji/combining characters.
- Start text rate limiting around one message per two seconds with a small burst allowance, plus an aggregate room cap. Apply limits to the authenticated identity across tabs; do not punish an entire in-person group merely for sharing an IP. Communicate retry timing clearly.
- Keep ordinary rounds in the same conversation. Specify restart/history-clear behavior explicitly; clearing the visible history does not invalidate replay receipts. Cursor epochs let clients distinguish a reset from a missed event and request a fresh bounded sync when needed.
- Propose short-lived room history, available only while the room is valid, with a maximum retention window such as 24 hours. Explicit room ending/expiry closes posting; automatic match completion can allow brief result conversation if its adapter reports the room still open. Final retention/completion behavior is a product decision, not an assumed universal phase name.
- Lazy cleanup can make expired content unreadable immediately on access, but cannot guarantee physical deletion at an exact deadline in an idle Durable Object. If timed physical cleanup is required, add it to the shared alarm scheduler. Chat must never replace the game's scheduled alarm with its own alarm.
- No permanent transcript archive, D1 admin transcript, attachment storage or message bodies in usage/error telemetry. Aggregate operational counters are sufficient.

Render text and nicknames as text, without HTML/Markdown interpretation or automatic link embeds. Keep authenticated communication responses `no-store` and outside the PWA cache. The room number is a lookup address, not authority to read chat.

### Existing Wavelength discussion

Do not ship an unrestricted second channel alongside the existing discussion UI. Integrate Wavelength deliberately after a card-game pilot. Recommend a clear refresh requirement for chat participants, rather than maintaining two writable transcript formats:

1. Enforce its current speaking policy on the new service, including reactions.
2. Let the shared drawer present legacy discussion as read-only history with stable namespaced IDs, without mutating the old `wavelength` storage value just to initialize chat.
3. Put new messages into the separate communication state and remove the inline discussion composer from upgraded clients. Retain the legacy action endpoint, but in rooms where shared chat is enabled reject new legacy chat sends with an explicit refresh-required error. All unrelated legacy gameplay actions continue working. Before a room enables the feature, its old discussion behavior remains available.
4. Preserve historical fixtures and test mixed old/new clients, ordering, duplicates, mute/clear behavior and rollback. Clearing shared history also records a cutoff for the read-only legacy section so deleted conversation does not reappear on refresh. Do not delete the legacy stored field or endpoint in this feature's initial release.

This is a real protocol transition: modern messages will not automatically appear in an old client's game-only transcript. Validate that the old UI displays the refresh-required response clearly before enabling Wavelength; otherwise defer that integration or implement a tested read/compatibility bridge. Do not claim seamless mixed-client chat compatibility. If rollback occurs, the additive history can remain stored while the feature is unavailable; it must not prevent game loading.

## Universal join flow

Place a single labelled **Lobby number** input and **Join lobby** button before the game grid on `/`. Keep the game cards as the creation/browsing path. A concise helper can say: **Already invited? Enter the four-digit number.**

```mermaid
flowchart LR
    Home[Homepage: enter 0042] --> Route["/g/0042"]
    Route --> Info[Existing room info lookup]
    Info --> Game[Matching game component]
    Game --> Saved[Existing session: reconnect]
    Game --> New[New visitor: enter nickname and join]
```

- Use a string input with numeric keyboard hint, visible label, four-digit validation, paste support and Enter submission. Preserve `0042`; never parse codes as integers.
- Navigate straight to `/g/<code>` on submit. Let `GameRoute` perform the lookup once, instead of fetching from the homepage and repeating it after navigation. Do not redirect through a game home page or encode a game type into the URL.
- Keep an explicit Join action rather than navigating on the fourth keystroke; that permits correcting a mistyped code before entering a room. The task still requires no prior game selection.
- Support changing the code from a failed lookup. Distinguish a definite missing room from a connectivity problem when response information permits; avoid asserting expiry when it could be an outage. Keep Retry connection and a route back home.
- Looking up a room must not create a player. A new visitor still needs the nickname/seat join step; a saved valid token should reconnect without another nickname prompt. Do not silently replace an existing host/player identity when a stored token is rejected.
- Preserve per-game late-join/full-room rules. The universal form finds the game; it does not guarantee admission, create a spectator seat or bypass a full lobby.
- Retain existing invitation, QR, game-specific joining and legacy `/host` URLs. Never turn a plain numeric entry into a display capability.
- Full invitation-URL paste can be a later convenience with explicit own-site parsing. Do not accept arbitrary URLs or guess four digits from unrelated pasted text in the first version.
- Add English/German interface copy through the ongoing language-service boundary, preserving current preferences. No new backend endpoint or room-code index is needed.

## Delivery plan and verification

| Delivery | Scope and dependency | Evidence before moving on |
| --- | --- | --- |
| 1. Universal join | Small homepage form using the existing route. Coordinate with the agent editing GameRoute; no storage or game-engine changes. | All eight games resolve correctly; leading zeroes; keyboard/paste; invalid/missing/offline cases; existing-session reconnect; full/started-room behavior; old links unchanged. |
| 2. Shared communication contract | After the refactor establishes viewer authentication, session updates and command serialization. Add additive storage, permissions and typed connection events behind support detection. | No game-state/version/timer changes; identity isolation; host transfer/removal races; failed writes/reload; deduplication; byte/rate bounds; old rooms and old clients still play. |
| 3. Text-chat pilot | Integrate Skyjo and Flip 7 through one service and overlay, including host text/reaction switches even before animated reactions ship. | Real local multi-browser exchange; draft/keyboard/scroll handling; reconnect and polling; pending choices; phone/TV layouts; readonly displays; quiet mode; no extra socket or polling loop. |
| 4. Reactions | Add shared picker, expiring live events and renderer. | Happy/sad/frustrated effects reach other live clients once; cooldown across tabs; burst bounds; no replay on refresh/wake; reduced motion; mute; no blocked controls. |
| 5. Remaining integrations | UNO/Deal, Top 10/Just One/Fishy, then the Wavelength transition. Each supplies identity/lifecycle and speaking policy, not a copied chat implementation. | Per-game private-state and speaking-policy tests; host/regular/spectator/display viewers; chat cannot invalidate concurrent game decisions; mixed-client and rollback policy exercised. |
| 6. Optional polish | Desktop docking, logistical quick phrases, intentional artwork and chosen TV presentation. Driven by playtesting. | Remote usability improves without adding clutter to in-person play; responsive screenshots and interaction checks across all adopters. |

Use frozen room fixtures from the current refactor, not regenerated current-engine states alone. Add local-runtime tests for persistent text delivery and role/phase races; in-memory storage mocks are insufficient for all Durable Object failure behavior. Browser tests should explicitly override backend URLs to local services and include two independent lobbies.

Critical regressions to cover: chat arriving while a legal game action is in flight; host disables chat while another player sends; a required choice remains pending while the chat opens; switching display mode while typing; reload after accepted text but before acknowledgement; removing/clearing messages followed by an identical retry; duplicate sockets receiving an event; and no chat/private information appearing for an unauthenticated code lookup.

Do not install dependencies, change Cloudflare identities/configuration, deploy, migrate production data, move all folders or rewrite game rules as part of the initial feature. No additional messaging vendor is proposed. Measure payload and broadcast cost at Wavelength's 24-player size before increasing history or effects.

## Defaults to confirm through product decisions/playtesting

1. **Initial availability:** recommend chat and reactions enabled but quiet/collapsed, rather than inferring in-person versus online from Normal/TV mode. Should new hosts optionally choose a remembered communication preset?
2. **Rule-sensitive games:** confirm the proposed Just One/Fishy phase restrictions and whether fixed logistical messages are needed. Preserve Wavelength's existing restrictions until intentionally changed.
3. **TV presentation:** recommend hidden by default, optionally public and read-only. A phone/controller's personal quiet choice must not determine what a separate TV shows.
4. **Retention and completion:** confirm whether post-match conversation is wanted and for how long. Recommend a short-lived bounded transcript, no permanent archive, and explicit clear behavior across rematches.
5. **Wavelength mixed versions:** choose either a tested compatibility bridge or a clear refresh requirement before enabling the shared experience there.

Private/team chat, voice/video, file attachments, rich text, accounts, public matchmaking and a permanent moderation/archive system are outside this proposal. None is required to deliver a useful room chat, playful reactions and one-step room discovery.
