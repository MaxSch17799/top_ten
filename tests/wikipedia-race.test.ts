import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createState, elapsed, expireState, nextDeadline, rankResults, serializeForPlayer, type WikiState } from '../backend-do/src/wikipediaRace/engine.js';
import { articleLink, cleanArticle, getArticle, WikiError } from '../backend-do/src/wikipediaRace/articles.js';
import { DEFAULT_WIKI_SETTINGS, checkedWikiSettings, type WikiAction, type WikiArticle, type WikiResult } from '../shared/wikipediaRace.js';
import { GameDurableObject } from '../backend-do/src/game.js';
import { DurableHarness, createRequest, roomRequest } from './support/durable-harness.js';
import { fixture } from './support/historical-source.js';

const base = 2_000_000_000_000;
const pages: Record<string, WikiArticle> = Object.fromEntries([
  ['Start', 1, ['Middle', 'Detour', 'Alias']], ['Middle', 2, ['Goal', 'Start']],
  ['Detour', 3, ['Middle', 'Start']], ['Goal', 4, ['Start']], ['Alias', 4, ['Start']],
].map(([title, pageId, links]) => [title, { title: title === 'Alias' ? 'Goal' : title, pageId, revision: Number(pageId) * 10, language: 'en', links, html: '<p>Realistic test fixture</p>', sourceUrl: 'https://en.wikipedia.org/' }]));
const provider = async (_lang: unknown, title: string) => { if (!pages[title]) throw new WikiError('Missing article', 404); return pages[title]; };
function initial(settings = {}) {
  const s = createState('1234', { playerId: 'host', nickname: 'Anna', token: 'host-token', role: 'HOST', connected: true }, { ...DEFAULT_WIKI_SETTINGS, selection: 'manual', startTitle: 'Start', targetTitle: 'Goal', ...settings }, base);
  s.players.guest = { playerId: 'guest', nickname: 'Ben', token: 'guest-token', role: 'PLAYER', connected: true }; s.order.push('guest'); return s;
}
const action = (s: WikiState, type: WikiAction['type'], extra: Partial<WikiAction> = {}): WikiAction => ({ type, requestId: crypto.randomUUID(), generation: s.generation, round: s.round, revision: s.revision, ...extra });
async function running(settings = {}) {
  const s = initial(settings); await applyAction(s, 'host', action(s, 'prepare'), base, provider);
  await applyAction(s, 'host', action(s, 'start'), base, provider); expireState(s, base + 5000); return s;
}
const move = (s: WikiState, id: string, title: string, ms: number, extra = {}) => applyAction(s, id, action(s, 'navigate', { title, sequence: s.runs[id].route.length - 1, ...extra }), base + 5000 + ms, provider);

test('settings bound all modes, durations, language, and optional rules', () => {
  assert.deepEqual(checkedWikiSettings({}), DEFAULT_WIKI_SETTINGS);
  for (const invalid of [{ language: 'fr' }, { timeLimitSeconds: -1 }, { rounds: 11 }, { maxClicks: 101 }, { mode: '__proto__' }, { allowBack: 'yes' }, { rounds: 1.5 }]) assert.throws(() => checkedWikiSettings(invalid));
});
test('one start, canonical destination, server countdown and no early movement', async () => {
  const s = initial(); await applyAction(s, 'host', action(s, 'prepare'), base, provider);
  await assert.rejects(applyAction(s, 'guest', action(s, 'start'), base, provider), /host/);
  await applyAction(s, 'host', action(s, 'start'), base, provider);
  assert.equal(nextDeadline(s), base + 5000); assert.deepEqual(s.runs.host.route, s.runs.guest.route);
  await assert.rejects(move(s, 'host', 'Middle', -1), /not running/);
  expireState(s, base + 5000); await move(s, 'host', 'Middle', 1000);
  assert.equal(s.runs.host.route.length, 2); assert.equal(s.runs.guest.route.length, 1);
});
test('forged target jumps, stale sequences, foreign identities and client counters cannot change a route', async () => {
  const s = await running(); const before = structuredClone(s);
  await assert.rejects(move(s, 'host', 'Goal', 100), /not linked/); assert.deepEqual(s, before);
  await assert.rejects(move(s, 'host', 'Middle', 100, { sequence: 9 }), /page has changed/);
  await assert.rejects(applyAction(s, 'forged', action(s, 'navigate'), base, provider), /Unknown player/);
  await move(s, 'host', 'Middle', 1000, { clicks: -10, elapsedMs: 0, finishedMs: 1, path: ['Goal'] });
  assert.equal(s.runs.host.route.length - 1, 1); assert.equal(s.runs.host.route[1].enteredMs, 1000); assert.equal(s.runs.host.finishedMs, null);
});
test('duplicate navigation is idempotent before and after finish; canonical redirect recognizes arrival', async () => {
  const s = await running(); const a = action(s, 'navigate', { title: 'Alias', sequence: 0 });
  await applyAction(s, 'host', a, base + 6000, provider); const before = structuredClone(s);
  assert.equal(s.runs.host.finishedMs, 1000); assert.equal(s.runs.host.route[1].title, 'Goal');
  assert.equal(await applyAction(s, 'host', a, base + 7000, provider), false); assert.deepEqual(s, before);
});
test('source revision is pinned, repeated visits count, and backtracking is explicit and counted', async () => {
  const s = await running({ allowBack: true }); const seen: unknown[] = [];
  const tracked = async (lang: unknown, title: string, revision?: number) => { seen.push([title, revision]); return provider(lang, title); };
  await applyAction(s, 'host', action(s, 'navigate', { title: 'Middle', sequence: 0 }), base + 6000, tracked);
  assert.deepEqual(seen[0], ['Start', 10]);
  await applyAction(s, 'host', action(s, 'back', { sequence: 1 }), base + 7000, provider);
  assert.deepEqual(s.runs.host.route.map(v => v.title), ['Start', 'Middle', 'Start']);
  assert.equal(s.runs.host.route[0].leftMs, 1000); assert.equal(s.runs.host.route[1].leftMs, 2000);
  assert.equal(serializeForPlayer(s, 'host').canBack, false);
  await assert.rejects(applyAction(s, 'host', action(s, 'back', { sequence: 2 }), base + 8000, provider), /no earlier article/);
  const twice = await running({ allowBack: true }); await move(twice, 'host', 'Detour', 100); await move(twice, 'host', 'Middle', 200);
  await applyAction(twice, 'host', action(twice, 'back', { sequence: 2 }), base + 5300, provider);
  await applyAction(twice, 'host', action(twice, 'back', { sequence: 3 }), base + 5400, provider);
  assert.deepEqual(twice.runs.host.route.map(v => v.title), ['Start', 'Detour', 'Middle', 'Detour', 'Start']);
  const disabled = await running(); await assert.rejects(applyAction(disabled, 'host', action(disabled, 'back', { sequence: 0 }), base + 6000, provider), /disabled/);
});
test('sprint end policies and shortest path ranking preserve remaining players', async () => {
  const s = await running({ ending: 'first' }); await move(s, 'host', 'Alias', 1000); assert.equal(s.phase, 'COMPLETED');
  assert.equal(s.results[0].results[1].finishedMs, null); assert.equal(s.results[0].results[1].route[0].leftMs, 1000);
  const shortest = await running({ mode: 'shortest', ending: 'first' });
  await move(shortest, 'host', 'Middle', 100); await move(shortest, 'host', 'Goal', 200);
  assert.equal(shortest.phase, 'RACING'); await move(shortest, 'guest', 'Alias', 5000);
  assert.equal(shortest.results[0].results[0].playerId, 'guest'); assert.equal(shortest.results[0].results[0].clicks, 1);
});
test('pause excludes paused time, locks settings and moves; deadline alarm saves partial routes', async () => {
  const s = await running(); await applyAction(s, 'host', action(s, 'pause'), base + 6000, provider);
  assert.equal(elapsed(s, base + 100_000), 1000); assert.equal(nextDeadline(s), s.expiresAt);
  await assert.rejects(move(s, 'guest', 'Middle', 2000), /not running/);
  await assert.rejects(applyAction(s, 'host', action(s, 'settings', { settings: DEFAULT_WIKI_SETTINGS }), base + 8000, provider), /locked/);
  await applyAction(s, 'host', action(s, 'resume'), base + 16000, provider); assert.equal(elapsed(s, base + 17000), 2000);
  expireState(s, s.deadline!); assert.equal(s.phase, 'COMPLETED'); assert.equal(s.results[0].durationMs, 300000);
  assert.ok(s.results[0].results.every(r => r.finishedMs === null && r.route[0].leftMs === 300000));
});
test('tournament points, subsequent races and restart generations are persistent and bounded', async () => {
  const s = await running({ mode: 'tournament', rounds: 2, ending: 'first' }); await move(s, 'host', 'Alias', 1000);
  assert.equal(s.phase, 'RESULTS'); assert.equal(serializeForPlayer(s, 'host').players[0].total, 5);
  await applyAction(s, 'host', action(s, 'next'), base + 8000, provider); assert.equal(s.round, 2); assert.equal(s.phase, 'LOBBY');
  await assert.rejects(applyAction(s, 'host', action(s, 'prepare'), base + 8000, provider), /already played/);
  await applyAction(s, 'host', action(s, 'settings', { settings: { ...s.settings, startTitle: 'Middle' } }), base + 8000, provider);
  await applyAction(s, 'host', action(s, 'prepare'), base + 8000, provider); await applyAction(s, 'host', action(s, 'start'), base + 8000, provider); expireState(s, base + 13000);
  await move(s, 'guest', 'Goal', 9000); assert.equal(s.phase, 'COMPLETED'); assert.equal(s.results.length, 2);
  const old = action(s, 'end'); await applyAction(s, 'host', action(s, 'restart'), base + 20000, provider);
  assert.equal(s.generation, 2); assert.equal(s.results.length, 0); assert.equal(s.order.length, 2);
  await assert.rejects(applyAction(s, 'host', old, base + 20000, provider), /earlier race/);
});
test('equal authoritative metrics share place and tournament points', () => {
  const r = (id: string, time: number, clicks: number): WikiResult => ({ playerId: id, nickname: id, route: [], clicks, finishedMs: time, elapsedMs: time, place: null, points: 0, stopped: false });
  const results = rankResults([r('a', 100, 2), r('b', 100, 2), r('c', 100, 3)], 'sprint');
  assert.deepEqual(results.map(r => [r.place, r.points]), [[1, 5], [1, 5], [3, 2]]);
});
test('live projection never exposes another route, page, tokens or request receipts', async () => {
  const s = await running(); await move(s, 'guest', 'Detour', 1000);
  const own = serializeForPlayer(s, 'host'), json = JSON.stringify(own);
  assert.equal(own.current?.title, 'Start'); assert.equal(own.results.length, 0);
  for (const secret of ['Detour', 'guest-token', 'host-token', 'requestIds', 'requests']) assert.ok(!json.includes(secret), secret);
});
test('click limits close a run without awarding completion and simultaneous finishes serialize', async () => {
  const limited = await running({ maxClicks: 1 }); await move(limited, 'host', 'Middle', 100);
  assert.equal(limited.runs.host.stopped, true); await assert.rejects(move(limited, 'host', 'Goal', 200), /already complete/);
  const s = await running(); await move(s, 'host', 'Alias', 1000); await move(s, 'guest', 'Alias', 1000);
  assert.deepEqual(s.results[0].results.map(r => r.place), [1, 1]);
});
test('sanitizer preserves content and strips scripts, style, forms, active media, foreign and utility links', () => {
  const a = cleanArticle({ title: 'Start', pageid: 1, revid: 10, links: [{ ns: 0, title: 'Middle', exists: true }, { ns: 0, title: 'Hidden', exists: true }, { ns: 14, title: 'Category:Science', exists: true }], text: '<script>alert(1)</script><style>body{display:none}</style><iframe src="https://evil.test"></iframe><p onclick="bad()">Hello <a href="./Middle">next</a><a href="#section">section</a><a href="https://de.wikipedia.org/wiki/Middle">foreign</a><a href="javascript:bad()">bad</a><a href="/wiki/Category:Science">category</a></p><div class="navbox"><a href="/wiki/Hidden">hidden</a></div><table class="infobox"><tr><td><img src="//thumb.wikimedia.org/example.png" onerror="bad()" /></td></tr></table><img src="https://evil.test/pixel">' }, 'en');
  assert.deepEqual(a.links, ['Middle']); assert.ok(a.html.includes('infobox')); assert.ok(a.html.includes('https://thumb.wikimedia.org/example.png'));
  assert.ok(a.html.includes('href="#section"')); assert.ok(!/script|onclick|onerror|iframe|javascript|evil.test|style=/.test(a.html));
});
test('internal URL normalization supports Unicode, relative links, anchors, and rejects alternate origins', () => {
  assert.equal(articleLink('./M%C3%BCnchen#Geschichte', 'de', 'Berlin')?.title, 'München');
  assert.equal(articleLink('/wiki/Quantum_mechanics', 'en', 'Start')?.title, 'Quantum mechanics');
  for (const href of ['javascript:alert(1)', '//evil.test/wiki/Goal', 'https://de.wikipedia.org/wiki/Moon', '/w/index.php?title=Goal', '//en.wikipedia.org:8080/wiki/Goal']) assert.equal(articleLink(href, 'en', 'Start'), null);
});
test('upstream failures, missing pages, size limits, and Retry-After do not create a move', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ error: { code: 'missingtitle' } }), { status: 200 }));
  await assert.rejects(getArticle('en', 'UniqueMissingTest'), /does not exist/);
  t.mock.method(globalThis, 'fetch', async () => new Response('large', { headers: { 'Content-Length': '4000001' } }));
  await assert.rejects(getArticle('en', 'UniqueHugeTest'), /too large/);
  t.mock.method(globalThis, 'fetch', async () => new Response('limited', { status: 429, headers: { 'Retry-After': '7' } }));
  await assert.rejects(getArticle('en', 'UniqueRateTest'), (e: WikiError) => e.status === 429 && e.retryAfter === 7);
});
test('actual dispatcher preserves an in-progress race across eviction, retries and failed commits', async t => {
  t.mock.method(Date, 'now', () => base + 7000);
  const s = await running(); const h = new DurableHarness({ 'wikipedia-race': s }); let room = new GameDurableObject(h.ctx, h.env);
  const read = async () => { const r = await room.fetch(roomRequest('1234', 'state', 'host-token')); assert.equal(r.status, 200); return r.json() as Promise<any>; };
  assert.equal((await room.fetch(roomRequest('1234', 'state', 'fake'))).status, 401);
  assert.equal((await read()).current.title, 'Start');
  const a = action(s, 'pause'); h.failNext = 'setAlarm';
  assert.equal((await room.fetch(roomRequest('1234', 'action', 'host-token', a))).status, 503);
  assert.equal((await read()).paused, false);
  assert.equal((await room.fetch(roomRequest('1234', 'action', 'host-token', a))).status, 200);
  room = new GameDurableObject(h.ctx, h.env); const paused = await read(); assert.equal(paused.paused, true);
  assert.equal((await room.fetch(roomRequest('1234', 'action', 'host-token', a))).status, 200); assert.deepEqual(await read(), paused);
  assert.equal((await room.fetch(createRequest('skyjo'))).status, 409); await h.drain();
});
test('captured paused race restores all viewer projections and resumes exactly once after reload', async t => {
  const f = fixture('wikipedia-race'); t.mock.method(Date, 'now', () => f.now);
  assert.equal(f.source.supportsHistoricalRollback, false); assert.match(f.source.sha256, /^[a-f0-9]{64}$/);
  const h = new DurableHarness({ [f.key]: f.state }); let room = new GameDurableObject(h.ctx, h.env);
  for (const id of f.state.order) {
    const response = await room.fetch(roomRequest('1234', 'state', f.state.players[id].token));
    assert.deepEqual(await response.json(), f.views[id]);
  }
  const send = () => room.fetch(roomRequest('1234', 'action', f.token, f.command.body));
  assert.equal((await send()).status, 200); const saved = h.snapshot();
  room = new GameDurableObject(h.ctx, h.env); assert.equal((await send()).status, 200); assert.deepEqual(h.snapshot(), saved);
});
test('long Unicode tournament histories are atomically chunked below DO value limits and restored', async t => {
  t.mock.method(Date, 'now', () => base + 7000);
  const s = await running();
  for (let i = 1; i < 200; i++) s.runs.host.route.push({ title: `München ${i} ${'界'.repeat(150)}`, pageId: 1000 + i, revision: 2000 + i, enteredMs: i * 5, leftMs: i * 5 + 5 });
  const h = new DurableHarness({ 'wikipedia-race': s }); let room = new GameDurableObject(h.ctx, h.env);
  const a = action(s, 'pause'); assert.equal((await room.fetch(roomRequest('1234', 'action', 'host-token', a))).status, 200);
  const saved = h.snapshot(); assert.equal((saved['wikipedia-race'] as any).format, 'wiki-chunks-v1');
  for (const [key, value] of Object.entries(saved)) if (key.startsWith('wiki-part-')) assert.ok(new TextEncoder().encode(value as string).length <= 64000);
  room = new GameDurableObject(h.ctx, h.env); const response = await room.fetch(roomRequest('1234', 'state', 'host-token')); const restored = await response.json() as any;
  assert.equal(restored.route.length, 200); assert.equal(restored.paused, true); assert.equal(restored.current.pageId, 1199);
  assert.equal((await room.fetch(roomRequest('1234', 'action', 'host-token', a))).status, 200); assert.deepEqual(h.snapshot(), saved);
});
test('twelve seats, joining boundaries and simultaneous lobbies remain isolated in the real dispatcher', async t => {
  t.mock.method(Date, 'now', () => base + 7000);
  const s = await running(); const one = new DurableHarness({ 'wikipedia-race': s }), two = new DurableHarness({ 'wikipedia-race': s });
  const a = new GameDurableObject(one.ctx, one.env), b = new GameDurableObject(two.ctx, two.env);
  const before = two.snapshot(); assert.equal((await a.fetch(roomRequest('1234', 'action', 'host-token', action(s, 'pause')))).status, 200);
  assert.deepEqual(two.snapshot(), before);
  assert.equal((await b.fetch(roomRequest('1234', 'join', undefined, { nickname: 'Too late' }))).status, 409);
  const h = new DurableHarness(), room = new GameDurableObject(h.ctx, h.env); assert.equal((await room.fetch(createRequest('wikipedia-race'))).status, 200);
  for (let i = 1; i < 12; i++) assert.equal((await room.fetch(roomRequest('1234', 'join', undefined, { nickname: `Explorer ${i}` }))).status, 200);
  assert.equal((await room.fetch(roomRequest('1234', 'join', undefined, { nickname: 'Thirteenth' }))).status, 409);
  await h.drain();
});
