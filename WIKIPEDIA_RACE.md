# Wikipedia Race

The ninth game on the existing platform, at `/wikipedia-race`. Supports 1–12 players, including a participating host and solo time trials. Uses the same four-digit lobby codes, player sessions, QR invites, connection hook, serialized Durable Object dispatcher, atomic persistence and reconnect flow as the other games. No new Cloudflare resource, paid API, account or database is required.

## Play and settings

1. Create a lobby and invite friends. The host saves settings, then selects **Prepare challenge**.
2. Everyone sees the start and destination. **Start the countdown** sets a server start time five seconds ahead and preloads the starting article. Article browsing unlocks when the server begins the race.
3. Follow blue links. The server validates and records each move. Finish detection is automatic; finished players wait while others compete.
4. Results include placement, elapsed time, clicks, unique articles, total visits, completed and partial routes, fastest finisher and fewest clicks. Tournament standings accumulate across rounds.
5. Replay all or selected players together. Play/pause, restart, speed (1–16×) and a time scrubber control an SVG route diagram. Each player has a lane and color; the moving marker follows their recorded timing. Shared pages have meeting dots. Node tooltips and a complete text route retain full titles, repeated visits and dwell times. Long routes scroll horizontally; player lanes scroll vertically. Reduced motion disables decorative motion and replay remains user controlled.

Modes:

| Mode | Ranking | Round ending |
| --- | --- | --- |
| Sprint (default) | Completion milliseconds, then clicks; identical metrics share a place | First, top three (or number of entrants if fewer), everyone, or timer |
| Shortest Path | Fewest clicks, then completion milliseconds | Everyone finishes/stops, host ends, or timer; an early finisher never prevents a better route |
| Tournament | 1–10 rounds, using Sprint or Shortest Path | 5/3/2/1 points for places 1–4; ties share place and points; equal total scores share the win |

Defaults: English Wikipedia, medium difficulty, curated challenge, five-minute limit, all finish or timer, no back button, no click limit. The settings form offers English/German, easy/medium/hard/random difficulty, curated/generated/custom pairs, tournament length/scoring, a 1–30 minute limit, sprint ending, counted backtracking and a 0–100 click limit. The API also permits a 30-second limit. Rules lock from countdown until results. Host pause freezes elapsed time and navigation; resume shifts the server deadline. Ending saves partial routes. Restart keeps players and tokens and increments the game generation. Solo games use identical rules.

## Real content and proof milestone

`backend-do/src/wikipediaRace/articles.ts` calls the official [MediaWiki parsing API](https://www.mediawiki.org/wiki/API:Parsing_wikitext):

```text
https://en.wikipedia.org/w/api.php?action=parse&page=Einstein&redirects=1&prop=text|links|revid&format=json&formatversion=2
```

This returns rendered article HTML, canonical title/page ID, revision and namespace/existence metadata for links in one response. A live probe verified the English `Einstein → Albert Einstein` redirect, German `Mond`, and the English `Mercury` disambiguation page before the multiplayer work. The subsequent live verifier checks sanitized content, images, infoboxes, tables, internal transitions and all six curated routes. Browser tests use the actual local Worker and live Wikipedia, with no article-response interception.

Each visited page stores its canonical ID and revision. Subsequent reader loads and outgoing-link validation use `oldid=<revision>`. Readers and rules therefore use the same source revision even if the live article is edited during a race. A linked redirect counts as one click; arrival compares canonical page IDs, not user-entered strings. English and German requests remain in their selected edition.

The Worker sanitizes with `sanitize-html`, using a tag/attribute allowlist and a real HTML parser. It removes scripts, styles, event handlers, forms, frames, embedded objects, most utility chrome and navigation templates. It rewrites legal article anchors into inert in-app links and normalizes same-page references/sections. Only existing namespace-zero links remaining in the displayed HTML are legal moves. The browser applies DOMPurify again before rendering, delegates clicks to the command sender, and uses local scrolling for section anchors. There is no Wikipedia iframe, browser URL replacement, search bar, external site navigation or client-authored encyclopedia.

Images use only HTTPS `upload.wikimedia.org` and `thumb.wikimedia.org`. Real images, paragraphs, lists, headings, infoboxes, tables and math remain where supported. Third-party Wikipedia styles are omitted; local reader CSS provides responsive typography, image sizing, scrollable tables and stacked mobile infoboxes. Article HTML and game snapshots use separate responses, so large HTML is not retransmitted on WebSocket progress updates.

## Fairness and persistence

`engine.ts` owns scoring and transitions; `room.ts` authenticates sessions and supplies the Wikipedia I/O. No client-supplied timer, click counter, finish declaration or route is accepted. A navigation action must include the current generation, round, own sequence and a request ID. The source revision must contain the requested article link. Only after the destination resolves does the server append the visit, increment the click count and recognize a finish.

The Durable Object executor orders incoming actions. Timing is measured at server processing/acceptance, including ordinary network latency; client clocks and claimed timestamps never affect rankings. The timestamp is captured before upstream resolution so a validated request accepted before the deadline remains legal if Wikipedia is slow. There is no latency compensation or claim of measuring the physical instant someone tapped. Disconnected players remain entrants, their clocks continue, and the default round deadline prevents an offline player holding a race indefinitely. Refresh restores the same route/current article. Joins are permitted in lobby/preparation only.

Receipts retain the last 256 request IDs per player; stale sequences prevent a second click even after receipt pruning. Navigation has a 200-move safety cap; completed runs cannot move again. Room state, receipts and the next alarm commit atomically. Failed/unconfirmed writes invalidate the room cache and reconnect clients. Very large histories switch to a versioned chunk manifest with 16,000-character parts in the same transaction, keeping each value below Durable Object size limits. History is bounded to twelve entrants, ten rounds and 200 moves per entrant per round. Old unused part keys are bounded by the largest saved match and may remain until the room is discarded.

Only a player's own current article and route are projected during racing. Other players expose connection/finish status and statistics. Results/routes unlock after the round ends. Shared room chat works in the lobby/results; free text is disabled during countdown/racing to discourage route sharing. Wikipedia Race has no dedicated TV display; the existing unsupported-display explanation handles that URL.

## Challenge bank and generation

`shared/wikipediaRace.ts` contains six candidate routes (three per language). Every edge is revalidated against current sanitized Wikipedia content before a race can use it. The route is an example, not a mathematically shortest path or a guarantee of subjective difficulty. To expand the bank, add a stable ID/language/difficulty/name and a complete route; run the live verifier below.

Generated challenges take a bounded forward walk from a familiar curated seed: two links for easy, three for medium and four for hard. Easy and medium prefer a bank of broad, familiar subjects among each page’s actual links; hard allows less familiar connections. Random chooses a difficulty without a preference. Walks exclude repeated canonical pages and some unhelpful title patterns, and have a concrete witnessed example path. Difficulty is heuristic; the live Wikipedia graph can provide shortcuts or obscure pages. Custom pairs resolve both exact titles/redirects, reject identical canonical pages, and explicitly display that reachability is unverified. Previously played tournament pairs cannot be reused in the same language; select a fresh pair for the next race.

Verified on 10 November 2026:

- EN easy: Earth → Moon → Apollo 11
- EN medium: Albert Einstein → Physics → Astronomy → Moon
- EN hard: Chocolate → Mesoamerica → Mexico → Pacific Ocean → Japan
- DE easy: Erde → Mond → Apollo 11
- DE medium: Albert Einstein → Sonne → Sonnensystem → Mond
- DE hard: Schokolade → Mexiko → Pazifischer Ozean → Japan

## Attribution, upstream use and limits

Follow Wikimedia's [access policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy), [API etiquette](https://www.mediawiki.org/wiki/API:Etiquette) and [rate-limit documentation](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits). Requests identify `PartyWikipediaRace/1.0` with the app's public contact URL, use `maxlag=5`, serialize upstream fetches within an isolate, and deduplicate concurrent requests for the same article/revision. The proxy has a one-hour Cloudflare edge cache and a bounded in-memory cache (24 keys and a 12 MB HTML weight budget). Authentication/snapshots never enter a shared public cache.

Upstream requests time out after fifteen seconds and responses are bounded to four megabytes. HTTP 429/503 and Action API maxlag/rate-limit responses produce a retryable user message; `Retry-After` (seconds or HTTP date) establishes an isolate cooldown. Failed fetches do not count moves. Concurrency coordination and cooldown are per Worker isolate, not a global Wikimedia quota service. Very high traffic would require stronger cross-isolate coordination. No offline fallback fabricates content. Wikipedia outages, exceptionally large articles and later changes to curated links may require another challenge or a retry.

Each reader attributes Wikipedia contributors, links its exact source revision/authors, identifies the [CC BY-SA 4.0 text license](https://creativecommons.org/licenses/by-sa/4.0/), and states formatting modifications. An expandable image-credit list links original Wikipedia file pages containing the individual authors and licenses. Those credit/source links open separately and never count as race moves. Wikipedia is a Wikimedia Foundation trademark; the game is independent and noncommercial.

## Verification and release

```sh
npm run check
npm run build
npx tsx scripts/verify-wikipedia.ts --challenges --generated
npx playwright test tests/e2e/wikipedia-race.spec.ts
```

`tests/wikipedia-race.test.ts` exercises synchronization, premature/forged/stale moves, canonical redirects, pinned revisions, duplicates, loops, counted backtracking, sprint/shortest/tournament scoring, ties, pause/resume/deadlines, click limits, projection privacy, unsafe HTML/URLs, upstream errors, size/rate limits, failed commits, eviction recovery and large Unicode histories. The current capture in `tests/fixtures/rooms/wikipedia-race.json` has source-file hash provenance and a meaningful paused navigation decision. The older pinned rollback commits predate this game; their unchanged compatibility tests still cover all eight existing games, while the full nine-game collision matrix includes Wikipedia Race.

Browser tests cover real English/German reading, two independent devices, QR joining, synchronized starts, invalid requests, refresh, pause/resume, automatic finish, route privacy, results/replay controls, a two-round tournament, Unicode titles, 320/360/390-pixel phones, desktop/tablet layouts and reduced motion. Physical iOS/Android devices and WebKit are not automatically covered by the Chromium suite.

Deploy through the existing [Cloudflare workflow](docs/deployment.md): Worker first, then Pages. No resource migration is needed. A rollback to a Worker revision predating Wikipedia Race cannot serve its new rooms; keep a compatible Worker when rolling back the frontend. Release details and final check counts are recorded in the task handoff.

### Release verification — 10 November 2026

- `npm run check`: 418 passing tests, including all prior games, actual SQLite socket/write recovery, clientless race expiry and the nine-game collision matrix. TypeScript and ESLint passed.
- `npm run build`: frontend production build and Worker dry run passed. The existing large shared frontend bundle warning remains; Wikipedia Race is loaded separately.
- 29 selected browser scenarios passed, covering Wikipedia Race plus the platform, chat, command retries and unsupported displays. The two Wikipedia scenarios passed again after moving host pause/end-round controls into the sticky race bar.
- Live API probes verified all six curated challenges, real English/German content and generated connected challenges.
- Worker version: `c928213f-67a6-4af5-a2cf-0d539164f9cd` (includes counted backtracking that rewinds to the start and survives refresh).
- Pages production deployment: <https://f9cb49ef.top-ten.pages.dev>, published to <https://top-ten.pages.dev/> on the existing `main` production branch.
- The production Worker passed English `Earth → Moon` and German `Erde → Mond` races, including server-validated automatic completion and idempotent replay of the finish request. Only newly created QA rooms were used and ended.
- Both complete browser scenarios also passed against the final production alias: English two-player racing (including counted Back, pause/resume, refresh and replay), and a German two-round tournament with Unicode titles. All QA lobbies were ended.
- The previous production pair was Worker `d8c33d1d-884c-4bb3-8874-9d126062c4da` and Pages `fd85d4e2-2711-4efa-9171-dddf1b834f0d`; these predate this game and cannot serve its rooms.

To repeat the backend production check explicitly (creates and ends new QA rooms only):

```sh
npx tsx scripts/verify-wikipedia-production.ts https://top-ten.maxschimmel17799.workers.dev
```
