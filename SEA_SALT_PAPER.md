# Sea Salt & Paper

The tenth game on Max & Alina's Game Night. Home: `/sea-salt-paper`; player invitations: `/g/:code`; separate read-only display: `/g/:code/display#token=…`. Two to four people each use a private browser session. Original base game only, with original SVG illustrations and no expansion options.

## Research and deck fidelity

Reviewed 17 November 2026:

- [Bombyx game page](https://studiobombyx.com/en/jeu/sea-salt-paper/).
- [Official English base rulebook EN-3](https://studiobombyx.com/assets/SSAP_rulebook_EN-3.pdf): primary rules authority, including immediate boat effects, end-of-turn exhaustion, and the final-round scoring tiebreaker.
- [Official English game aids](https://studiobombyx.com/assets/SSAP_gameaidcards_EN.pdf), pages 5–6: primary colour-count reference. These confirm **11 colours**: dark blue 9, light blue 9, black 8, yellow 8, green 6, white 4, purple 4, grey 4, light orange 3, pink 2, orange 1.
- [BGA public description](https://en.boardgamearena.com/gamepanel?game=seasaltpaper): digital interaction/rule summary cross-check. No BGA code, artwork or interface was copied.
- [RulesPal rulebook](https://www.rulespal.com/sea-salt-n-paper/rulebook) and [FAQ](https://www.rulespal.com/sea-salt-n-paper/faq), especially [last-card handling](https://www.rulespal.com/sea-salt-n-paper/faq/take-last-card-deck), [exhaustion](https://www.rulespal.com/sea-salt-n-paper/faq/deck-runs-out), and [four mermaids](https://www.rulespal.com/sea-salt-n-paper/faq/four-mermaids-win): secondary cross-checks. Not all linked forum comments could be independently verified; they are not treated as additional official rules.

**The exact original type-to-colour mapping has not been established.** This implementation uses the user-authorized **provisional fixed mapping**, `provisional-fixed-v1`. It satisfies every officially verified colour/type total and makes all four mermaids white. It is never randomized and must not be described as the exact physical deck. The in-game reference discloses this limitation.

The mapping is centralized in `SEA_TYPES` in [shared/seaSaltPaper.ts](shared/seaSaltPaper.ts). Each colour-array position produces a permanent ID, e.g. `sea-crab-1`. Replacing these arrays with a verified transcription is the only catalog change needed. Coordinate replacement for new matches: active rooms persist full card definitions. Validation checks 58 unique instances, all type/colour totals, base-only membership, effect/scoring definitions, illustration IDs and white mermaids.

## Timing conventions and ambiguous cases

These conventions appear in the in-game reference and have dedicated tests. They distinguish literal booklet wording from choices where it does not specify every digital edge case.

1. **Boats are immediate:** a played pair closes this turn and begins a new acquisition for the same player. There is no deferred extra-turn counter. Use other duos or declare before committing boats. Multiple pairs chain only after completing each new acquisition. This ordering follows the rulebook's immediate-turn wording.
2. **LAST CHANCE boats:** extend that opponent's final opportunity; reveal/protect their hand when they end a turn without another boat pair. The caller never re-enters play. The booklet gives no explicit boat exception for final turns; this is the consistent chosen interpretation.
3. **Exhaustion at a boundary:** resolve keep/discard, effects and any four-mermaid reveal first. Ordinary End Turn, a boat boundary or a final-turn boundary with an empty deck ends the round for zero points. Earlier totals survive. Discards are never recycled.
4. **STOP precedes exhaustion:** a qualifying player may STOP in stage three after using the last deck card. LAST CHANCE with an empty deck instead ends the round for zero. Exhaustion during final turns also cancels all round points. This ordering follows stage-three declaration before the end-of-turn special case. The secondary publisher-attributed discussion supports it, but the underlying posts were not all accessible for independent verification.
5. **One remaining card:** keep it directly, without inventing a second card/discard. **Effects without targets** may be played for points/protection and finish without a forced choice. Empty discards remain empty until a real discard fills them.
6. **Four mermaids:** automatically place/reveal all four after a complete acquisition/effect, overriding scores, exhaustion and LAST CHANCE. Draw-two must finish its discard first. This automates the booklet's placement condition without requiring an extra strategic decision. No ordinary round points are awarded for this victory.
7. **Next starter:** follows the player triggering the round end. For resolved LAST CHANCE this is the caller, not the last opponent. For exhaustion it is the player whose turn ended the round.
8. **Final ties:** compare cumulative totals, then final-round earned points; remaining ties share victory.

## Architecture

| Module                                         | Responsibility                                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/seaSaltPaper.ts`                       | Typed public catalog, deck validation, pure detailed scoring, exact-instance pair enumeration, settings/action/view contracts                 |
| `backend-do/src/seaSaltPaper/engine.ts`        | Authoritative transitions, cryptographic shuffle/steal, conservation, duos, declarations, scoring, final turns, timers, histories and rematch |
| `backend-do/src/seaSaltPaper/room.ts`          | Admission/authentication, private projections, HTTP/WebSockets, presence, atomic state/alarm persistence, shared communication access         |
| `frontend/src/components/SeaSaltPaperHome.tsx` | Create/join home, existing usage-override flow, reference                                                                                     |
| `frontend/src/components/SeaSaltPaperGame.tsx` | Sessions/connections, table, exact-card selection, private decisions, public display and host controls                                        |
| `frontend/src/games/sea-salt-paper/`           | Original SVG art/cards, EN/DE dictionary, native accessible dialogs, settings, results and rules                                              |
| `frontend/src/seaSaltPaper.css`                | Scoped ocean/paper design, responsive layouts, short feedback animations, reduced motion                                                      |

Reuses `GAME_DO`, the registered dispatcher/shared lobby namespace, API, session storage, QR invitations, `useGameConnection`, `useRoomCommand`, usage guard, chat sidecar and `commitRoom`. No new dependency, paid API, database migration, binding or account system. Existing uncommitted Wikipedia Race/chat work is preserved.

Every command validates authenticated actor, generation, round, revision, phase, ownership and targets. Persisted ID/content receipts make identical uncertain retries idempotent. Receipts are bounded to 512; older requests cannot pass revision/generation checks. The adapter applies commands to clones and commits atomically, so rejected or failed writes cannot partially mutate a room. Presence-only changes leave otherwise-current decisions valid. Conservation checks every card ID and definition exactly once across the deck, both discards, all hands, played cards and pending draws after every gameplay transition.

Scoring counts hand plus public cards once. Unplayed pairs score; only deliberate play activates effects. Collector sets use their final set values, multipliers count only named types, and mermaids score distinct largest colour groups including white mermaids. The independent colour bonus never enters the seven-point threshold or LAST CHANCE comparison. Results expose card points, colour bonus, actual earned points, totals, bet result and round history.

### Hidden information and recovery

Views are explicit allowlists. Public data includes top discards/counts, played cards, cumulative totals and hand sizes. Only the owner receives private hand/score, pending candidates/discard and the chosen crab pile's contents. Legally revealed/protected hands become visible. No view includes shuffled deck order, random seed, player tokens or command receipts. Hosts receive their own normal view plus the separate display URL; display capabilities grant no seat or mutation rights.

Crab inspection commits to one pile before exposing it; retrieval preserves remaining order and never publicly logs the selected identity. Steals use server randomness and cannot target public/protected cards. Thief and victim receive private received/lost card notices; the public event identifies only the people involved.

HTTP, WebSocket broadcasts and reconnect snapshots use the same per-viewer projection. Pending decisions persist through refresh/eviction. Losing the active player's final socket pauses without making a decision. That player or the host can Resume. Cold restored rooms also pause the active turn because old presence is no longer trustworthy. Host round restart preserves earlier totals. Permanent participant changes require an explicit match reset to lobby, then removal/reordering; player count/target never silently changes mid-match.

At 96 KB the adapter switches from a direct state value to a `sea-chunks-v1` manifest and bounded `sea-part-*` strings. Parts, manifest and next alarm commit in one transaction, below per-value Durable Object limits even with Unicode. The latest 200 round results and 48 public events are retained. Other games' formats remain unchanged.

### Settings and UI

- Official target: 40 / 35 / 30 for 2 / 3 / 4 players; optional custom target/fixed round count clearly labelled house rules.
- Turn timer: 0–600 seconds, disabled by default. Expiry pauses; host can pause/resume/add 30 seconds. No automatic strategy or declaration.
- Random/chosen first player; reorder or randomize seats before start.
- Optional next round after 15 seconds, otherwise manual host progression.
- EN/DE through the shared language preference. Type/colour/acquisition hand sorting, motion and assistance are local; sound is opt-in per browser session. System reduced-motion preference is always respected.
- Host round restart, lobby reset, end-game, public display; rematch keeps the lobby/identities and resets scores.
- Tap-only play, exact-instance card selection and optional duo menu; card inspector, scoring breakdown, complete card/colour reference; native focus-trapped confirmation/detail dialogs.

No unrestricted undo or incomplete expansion switches. Base scoring/effects are centralized extension points. Future Extra Pepper events must be a separate modifier system, not cards shuffled into the base deck.

## Verification and deployment

- `npm run check`: content validation, both TypeScript projects, frontend ESLint and complete Node suite.
- `npm run build`: production Vite output and Wrangler Worker dry run.
- `npx playwright test tests/e2e/sea-salt-paper.spec.ts`: independent phones, mobile/desktop/tablet, invitations, German reference, private draw/refresh, read-only display, complete scored games, LAST CHANCE, rematch and four-seat limit.
- `tests/sea-salt-paper.test.ts`: deck/scoring/effect cases, final turns, exhaustion, instant victory, stale/duplicate/rejected requests, timers/restarts, private projections, long-match chunking and 60 complete randomized games with conservation after every transition.
- `tests/runtime-recovery.test.ts` and `tests/communication-runtime.test.ts`: actual SQLite/Miniflare socket, eviction, failed transaction/alarm, lost acknowledgement and sidecar recovery for this game.
- `tests/fixtures/rooms/sea-salt-paper.json`: initial-schema private pending draw, generated by `npx tsx scripts/capture-sea-salt-paper-fixture.ts`. It is explicitly not supported by pre-game rollback revisions. Existing frozen historical fixtures stay intact; the full registered-game collision matrix still runs.

Production is Pages project **top-ten**, production branch **main**, at <https://top-ten.pages.dev/> and Worker <https://top-ten.maxschimmel17799.workers.dev>, verified with Wrangler. Deploy Worker before frontend; no migrations or new bindings. See [deployment](docs/deployment.md).

Remaining limits: provisional type-to-colour mapping, base game only, latest 200 round results retained. Animations use short card/notification feedback rather than pixel-tracked transfers between every location. The timing conventions above are disclosed choices, not claims of independently verified designer rulings.

### Release verification — 17 November 2026

- Formatting: Prettier 3.6.2 check passed for the new modules, CSS, tests and guide. `git diff --check` passed. No new application dependencies.
- `npm run check`: **471/471 Node tests**, content validators, frontend/backend TypeScript and frontend ESLint passed.
- `npm run test:e2e`: **78/78 browser tests passed** across all ten games (8 minutes). The Node suite includes 60 complete randomized Sea Salt & Paper games. The final component extraction also passed TypeScript/ESLint/build and the live Sea Salt & Paper suites below.
- `npm run build`: Vite production build and Worker deployment dry run passed. Vite reports the existing platform entry chunk over 500 KB; this game is loaded lazily.
- Worker deployed successfully: **50782d2d-811f-4c2d-9d8a-c82a9cf171ee**.
- Pages preview: <https://49f26e96.top-ten.pages.dev>, branch alias <https://sea-salt-paper.top-ten.pages.dev>. **3/3 live browser tests passed** against the production Worker: actual independent two/four-player games, LAST CHANCE, private draws, refresh recovery, display privacy, mobile/tablet/desktop, EN/DE, QR and rematch.
- Production Pages deployment: <https://f6425337.top-ten.pages.dev>, published to **main**. Verified production alias <https://top-ten.pages.dev/> with **2/2 live Sea Salt & Paper browser tests**: homepage/join/QR/localization and a complete two-phone match with private draws, reconnect, read-only display, final victory and rematch.
- `node scripts/verify-live.mjs`: production English/German Just One games, secret filtering, scoring/mobile layout, legacy Top 10 start/end, PWA activation, no cached gameplay API responses and no browser errors all passed.
- Live verification used fresh QA lobbies and ended them afterward. No existing user rooms were reset. Source changes remain uncommitted in the working tree, preserving the user's earlier edits. This was a manual deployment; a later Git-triggered release must include the intended source.
- Recorded previous deployment pair for rollback planning: Worker **c928213f-67a6-4af5-a2cf-0d539164f9cd** and Pages **f9cb49ef-4241-4bb9-baf7-4bbc3ded1a29**. Pre-game Worker versions cannot continue new Sea Salt & Paper rooms; coordinate frontend/backend rollback and keep new-room data.
