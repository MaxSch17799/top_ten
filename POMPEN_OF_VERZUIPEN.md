# Pompen of verzuipen

The eleventh game on Max & Alina's Game Night. Home: `/pompen-of-verzuipen`; player invitations: `/g/:code`; read-only TV: `/g/:code/display#token=…`. Three to six people, one phone each.

A private fan-made table for Stefan Dorra's card game *Land Unter* (published in English as *Turn the Tide*; "Pompen of verzuipen" is the name used here). The sheep are boats in this version. All artwork and rules text are original.

## Rules

**Cards.** 60 weather cards numbered 1–60. Cards 25–36 show one lifebuoy, cards 13–24 and 37–48 show half a lifebuoy, the rest show none. 24 water cards, two each of 1–12.

**Setup.** Each player gets 12 weather cards. Your lifebuoys for the round are the lifebuoys drawn on your whole hand, added up and rounded down.

**A turn.**

1. Two water cards are turned up.
2. Everyone secretly picks one weather card; all are revealed together.
3. The highest weather card takes the lower water card, the second highest takes the other. Your newest water card is your water level.
4. The player with the highest water level loses a lifebuoy. Everyone tied for highest loses one.
5. If you must lose a lifebuoy and have none, you drown: you are out for the rest of the round. If nobody at that level could pay, the next highest level pays too.

**Round end.** After the last card, or as soon as only two players remain. Survivors score one point per lifebuoy left, plus one for the lowest water level (ties each get it). Drowned players score −1.

**Match.** Every hand, with its lifebuoys, then moves one player on. After as many rounds as there are players, everyone has played every hand. Most points wins; ties share the win.

**Six players** are not part of the printed rules. This table follows the Board Game Arena variant: 10 weather cards each and water cards 1–10.

### Sources

[Condensed rules with lifebuoy values](https://ns1.edp.org/Games/LandUnter.pdf), [Dutch rules](https://www.spellenlab.be/media/files/0012f5718e870d2166af018faf7bbda54048d416.pdf) (−1 for drowning) and the [Board Game Arena help page](https://en.doc.boardgamearena.com/Gamehelpturnthetide) (−1 and the six-player variant). The sources differ on whether drowning costs a point; this table counts it.

## Playing on phones

- Tap a card, then **Play**. Until the flip you may swap your pick.
- The host deals, orders the seats, and controls pause, restart, return to lobby and end. **Host controls** also opens the TV link.
- A missing player does not get skipped automatically. The table waits; the host can choose **Play for …** to use a random card. That appears when the player is offline, or has been connected but idle for 60 seconds. A returning player takes their cards back.
- If the host is away, any seated player can use **Play for …**, **Continue** and **Next round**.
- Latecomers watch and are dealt in at the next game, as long as fewer than six are seated.
- Sound is off by default. Phones that support it vibrate on a new turn and on losing a lifebuoy.

### Settings

| Setting | Choices | Default |
| --- | --- | --- |
| Turn timer (then a random card is played) | off, 30, 60, 90 s | off |
| Flipped cards stay up | 4, 6, 10 s, or until the host continues | 6 s |
| Deal the next round automatically (after 20 s) | on, off | off |

Settings are validated on the server against these lists (`checkedPompenSettings`).

## Architecture

| Module | Responsibility |
| --- | --- |
| `shared/pompenOfVerzuipen.ts` | Public contract: card values, table sizes, settings, action and view types |
| `backend-do/src/pompenOfVerzuipen/engine.ts` | Pure, deterministic rules: dealing, flips, drowning, scoring, timers, permissions, per-viewer projection |
| `backend-do/src/pompenOfVerzuipen/room.ts` | Authentication, HTTP and WebSockets, presence, atomic state and alarm persistence, room chat access |
| `frontend/src/components/PompenHome.tsx`, `PompenGame.tsx` | Create and join, session, lobby, table, TV view |
| `frontend/src/games/pompen-of-verzuipen/` | Original SVG art, hand, boats, flip and results, host controls, rules, sound |
| `frontend/src/pompen.css` | Theme and responsive layout, scoped to `.pv` |

It uses the shared pieces every newer game uses: the room registry and code namespace, `commitRoom`, `useGameConnection`, `useRoomCommand`, the QR invite panel, the chat toolbar and the usage guard. It adds no dependency, binding or database migration.

### Phases

```text
LOBBY ──start──▶ PLAY ──everyone picked──▶ REVEAL ──continue/timer──▶ PLAY (next turn)
                  ▲                           │
                  │                           └─last card, or two left──▶ ROUND_END ──next-round──┐
                  └───────────────────────────────────────────────────────────────────────────────┘
                                              REVEAL ──final round over──▶ COMPLETED
restart ▶ PLAY (new generation)   lobby ▶ LOBBY (new generation)   end ▶ COMPLETED (no winner)
```

A pause freezes `PLAY`, `REVEAL` and `ROUND_END`; resuming shifts every timer by the time paused. A lobby closes after 30 idle minutes and a game after 24 idle hours.

### Messages

All requests go to the shared Worker. Players authenticate with their session token (`Authorization: Bearer …`); the TV uses its own read-only token.

| Request | Purpose |
| --- | --- |
| `POST /api/game/create` `{gameType, hostNickname, settings}` | New room |
| `POST /api/game/:code/join` `{nickname}` | Take a seat (`status: PENDING` mid-game) |
| `GET /api/game/:code/state?sinceVersion=n` | Snapshot for the caller, or 204 |
| `POST /api/game/:code/action` | A command, below |
| `GET /api/game/:code/ws?token=…` | Pushes `{type:'STATE', payload: view}`; `PING`/`PONG` keep-alive |

```ts
{ id: string; type: string; generation: number; round: number; turn: number; payload?: object }
```

| Type | Who | Payload |
| --- | --- | --- |
| `choose` | any seated player | `{card}` |
| `start`, `pause`, `resume`, `restart`, `lobby`, `end` | host | |
| `settings` | host | `{settings}` |
| `reorder` (lobby) | host | `{order: playerId[]}` |
| `remove` (lobby or latecomers) | host | `{playerId}` |
| `continue`, `next-round` | host, or any seated player while the host is away | |
| `autoplay` | same as above | `{playerId}` |

An `id` already applied for the same player changes nothing, so retries are safe (the last 300 are remembered). Commands for an earlier game, round or turn are rejected with 409.

### Secrets

`serializeForPlayer` builds every view from an explicit list of fields. A phone receives only its own hand and its own pending pick. Others see *that* someone picked, never what. No view contains other hands, the dealt hands awaiting later rounds, the water deck order, player tokens or command receipts. Only the host is given the TV link. Shuffles and random cards use Web Crypto.

## Development and testing

Run locally as described in [development](docs/development.md).

```sh
npx tsx --test tests/pompen-of-verzuipen.test.ts tests/pompen-of-verzuipen-room.test.ts
npx playwright test tests/e2e/pompen-of-verzuipen.spec.ts
```

The browser suite also runs in WebKit, the engine behind iPhone browsers:

```sh
npx playwright install webkit
PLAYWRIGHT_BROWSER=webkit npx playwright test tests/e2e/pompen-of-verzuipen.spec.ts
```

The engine accepts a seed for reproducible deals. `scripts/capture-pompen-fixture.ts` regenerates the stored-room fixture used by the recovery and room-code collision tests. Regenerate it only for a deliberate change of the stored format, and keep older rooms loadable.

## Deployment and rollback

See [deployment](docs/deployment.md). A push to `main` builds both the Pages site and the Worker. There is nothing to migrate and no new secret or binding.

To roll back, revert the release commit on `main`, or roll back both the Pages and the Worker deployment in the Cloudflare dashboard. Older code does not know this game: open Pompen rooms stop working, and every other game is unaffected.

## Known limitations

- The six-player table is a variant, not part of the printed game.
- Game screens are in English. The home page tile and the chat toolbar also have German.
- A seated player cannot be removed during a game. Use **Play for …**, restart, or return to the lobby.
- A seat lives in one browser. Clearing its storage gives it up.
- Automated checks use desktop Chromium and WebKit with phone, tablet and TV sized windows, not physical devices.
- iPhones ignore the vibration cue.
- The screens are designed for a phone held upright. Held sideways, you have to scroll to see the boats above your cards.

To add another game, follow [adding a game](docs/adding-a-game.md).
