/** The server room: what each identity is told, and what it may do. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { GameDurableObject } from '../backend-do/src/game.js';
import type { PompenView } from '../shared/pompenOfVerzuipen.js';
import { DurableHarness, createRequest, roomRequest } from './support/durable-harness.js';

const KEY = 'pompen-of-verzuipen';
const VIEW_KEYS = ['gameType', 'gameId', 'version', 'generation', 'phase', 'paused', 'settings', 'round', 'totalRounds', 'turn', 'turnsInRound', 'maxWater', 'tides', 'players', 'yourHand', 'yourChoice', 'lastTurn', 'results', 'winners', 'endedReason', 'deadline', 'advanceAt', 'turnStartedAt', 'serverNow', 'yourPlayerId', 'yourRole', 'displayUrl'];
const SEAT_KEYS = ['playerId', 'nickname', 'role', 'connected', 'waiting', 'level', 'waterCards', 'buoys', 'startBuoys', 'drowned', 'chosen', 'auto', 'total'];

interface Seat { playerId: string; playerToken: string; status?: string }
async function table(names = ['Ben', 'Cleo'], settings?: unknown) {
  const h = new DurableHarness(), object = new GameDurableObject(h.ctx, h.env);
  const created = await object.fetch(createRequest(KEY, settings));
  assert.equal(created.status, 200, await created.clone().text());
  const host = await created.json() as Seat;
  const guests: Seat[] = [];
  for (const nickname of names) {
    const joined = await object.fetch(roomRequest('1234', 'join', undefined, { nickname }));
    assert.equal(joined.status, 200, await joined.clone().text());
    guests.push(await joined.json() as Seat);
  }
  const state = () => h.snapshot()[KEY] as any;
  const view = async (token: string, target = object) => {
    const response = await target.fetch(roomRequest('1234', 'state', token));
    assert.equal(response.status, 200, await response.clone().text());
    return await response.json() as PompenView;
  };
  let sequence = 0;
  const command = (type: string, payload: Record<string, unknown> = {}) => {
    const s = state();
    return { id: `command-${++sequence}`, type, payload, generation: s.generation, round: s.round, turn: s.turn };
  };
  const send = (token: string, body: unknown) => object.fetch(roomRequest('1234', 'action', token, body));
  const act = async (seat: Seat, type: string, payload: Record<string, unknown> = {}) => {
    const response = await send(seat.playerToken, command(type, payload));
    assert.equal(response.status, 200, await response.clone().text());
  };
  const display = () => state().displayToken as string;
  return { h, object, host, guests, seats: [host, ...guests], state, view, command, send, act, display };
}

/** Nothing a client receives may carry somebody else's secrets or the server's bookkeeping. */
function assertSafe(payload: PompenView, state: any, viewer: Seat | null) {
  for (const key of Object.keys(payload)) assert.ok(VIEW_KEYS.includes(key), `unexpected field ${key}`);
  for (const seat of payload.players) assert.deepEqual(Object.keys(seat).sort(), [...SEAT_KEYS].sort());
  const text = JSON.stringify(payload);
  for (const [id, player] of Object.entries(state.players) as [string, any][])
    if (id !== viewer?.playerId) assert.ok(!text.includes(player.token), 'another player token leaked');
  const isHost = viewer && state.players[viewer.playerId].role === 'HOST';
  assert.equal(text.includes(state.displayToken), !!isHost, 'only the host is given the display link');
}

test('each phone is sent its own hand and nothing else', async () => {
  const t = await table();
  await t.act(t.host, 'start');
  const state = t.state();
  for (const seat of t.seats) {
    const view = await t.view(seat.playerToken);
    assert.deepEqual(view.yourHand, state.hands[seat.playerId]);
    assert.equal(view.yourPlayerId, seat.playerId);
    assert.equal(view.yourHand.length, 12);
    assertSafe(view, state, seat);
  }
  const screen = await t.view(t.display());
  assert.deepEqual(screen.yourHand, []);
  assert.equal(screen.yourChoice, null);
  assert.equal(screen.yourRole, 'DISPLAY');
  assertSafe(screen, state, null);
});

test('a hidden pick and another hand cannot change what a player sees', async () => {
  const t = await table();
  await t.act(t.host, 'start');
  const [, ben, cleo] = t.seats, base = t.state();
  const seenByAnna = async (mutate: (s: any) => void) => {
    const s = structuredClone(base); mutate(s);
    const h = new DurableHarness({ [KEY]: s });
    return t.view(t.host.playerToken, new GameDurableObject(h.ctx, h.env));
  };
  const pick = (index: number) => (s: any) => { s.choices[ben.playerId] = s.hands[ben.playerId][index]; };
  const first = await seenByAnna(pick(0)), other = await seenByAnna(pick(5));
  assert.deepEqual({ ...first, serverNow: 0 }, { ...other, serverNow: 0 });
  assert.equal(first.players.find(p => p.playerId === ben.playerId)!.chosen, true);
  const untouched = await seenByAnna(() => {});
  const swapped = await seenByAnna(s => { [s.hands[ben.playerId], s.hands[cleo.playerId]] = [s.hands[cleo.playerId], s.hands[ben.playerId]]; });
  assert.deepEqual({ ...untouched, serverNow: 0 }, { ...swapped, serverNow: 0 });
});

test('forged, missing and foreign credentials are refused; the shared screen is read-only', async () => {
  const t = await table(), other = await table();
  for (const token of [undefined, 'forged', other.host.playerToken, other.display()])
    assert.equal((await t.object.fetch(roomRequest('1234', 'state', token))).status, 401);
  const before = t.h.snapshot();
  assert.equal((await t.send(t.display(), t.command('start'))).status, 403);
  assert.equal((await t.send('forged', t.command('start'))).status, 401);
  for (const type of ['start', 'end', 'pause', 'settings', 'remove', 'restart', 'lobby', 'reorder'])
    assert.equal((await t.send(t.guests[0].playerToken, t.command(type))).status, 403, type);
  assert.deepEqual(t.h.snapshot(), before);
});

test('malformed and oversized requests change nothing', async () => {
  const t = await table(), before = t.h.snapshot();
  const raw = (body: string) => t.object.fetch(new Request('https://local.test/api/game/1234/action', {
    method: 'POST', headers: { Authorization: `Bearer ${t.host.playerToken}` }, body,
  }));
  assert.equal((await raw('x'.repeat(9000))).status, 413);
  for (const body of ['not json', '[]', 'null', '{}', '{"id":1,"type":"start"}']) assert.equal((await raw(body)).status, 400, body);
  assert.deepEqual(t.h.snapshot(), before);
});

test('joining: unique names, six seats, and latecomers wait for the next game', async () => {
  const t = await table(['Ben', 'Cleo']);
  const join = (nickname: string) => t.object.fetch(roomRequest('1234', 'join', undefined, { nickname }));
  assert.equal((await join('ben')).status, 409);
  assert.equal((await join('   ')).status, 400);
  await t.act(t.host, 'start');
  const late = await (await join('Dirk')).json() as Seat;
  assert.equal(late.status, 'PENDING');
  const view = await t.view(late.playerToken);
  assert.deepEqual(view.yourHand, []);
  assert.equal(view.players.find(p => p.playerId === late.playerId)!.waiting, true);
  assert.equal((await t.send(late.playerToken, t.command('choose', { card: 1 }))).status, 403);
  await join('Eva'); await join('Femke');
  assert.equal((await join('Gijs')).status, 409);
});

test('a retried command applies once, and simultaneous picks resolve one flip', async () => {
  const t = await table();
  await t.act(t.host, 'start');
  const state = t.state();
  const picks = t.seats.map(seat => ({ seat, body: t.command('choose', { card: state.hands[seat.playerId][0] }) }));
  const responses = await Promise.all(picks.flatMap(({ seat, body }) => [t.send(seat.playerToken, body), t.send(seat.playerToken, body)]));
  assert.deepEqual(responses.map(r => r.status), Array(6).fill(200));
  const after = t.state();
  assert.equal(after.phase, 'REVEAL');
  assert.equal(after.lastTurn.plays.length, 3);
  for (const seat of t.seats) assert.equal(after.hands[seat.playerId].length, 11);
  const saved = t.h.snapshot();
  assert.equal((await t.send(picks[0].seat.playerToken, picks[0].body)).status, 200);
  assert.deepEqual(t.h.snapshot(), saved);
});

test('a reloaded server gives everyone the same table and keeps their secret pick', async () => {
  const t = await table();
  await t.act(t.host, 'start');
  await t.act(t.guests[0], 'choose', { card: t.state().hands[t.guests[0].playerId][3] });
  const h = new DurableHarness(t.h.snapshot()), reloaded = new GameDurableObject(h.ctx, h.env);
  for (const seat of t.seats) {
    const before = await t.view(seat.playerToken), afterwards = await t.view(seat.playerToken, reloaded);
    assert.deepEqual({ ...afterwards, serverNow: 0 }, { ...before, serverNow: 0 });
  }
});

test('the alarm plays for people who run out of time', async t => {
  let now = Date.UTC(2026, 11, 31);
  t.mock.method(Date, 'now', () => now);
  const room = await table(['Ben', 'Cleo'], { turnSeconds: 30, revealSeconds: 6, autoNextRound: false });
  await room.act(room.host, 'start');
  assert.equal(room.h.alarm, now + 30_000);
  now += 30_001;
  await room.object.alarm();
  const state = room.state();
  assert.equal(state.phase, 'REVEAL');
  assert.ok(state.lastTurn.plays.every((p: any) => p.auto));
  assert.equal(room.h.alarm, now + 6_000);
  now += 6_001;
  await room.object.alarm();
  assert.equal(room.state().phase, 'PLAY');
  assert.equal(room.state().turn, 2);
});

test('an abandoned lobby closes and stops scheduling work', async t => {
  let now = Date.UTC(2026, 11, 31);
  t.mock.method(Date, 'now', () => now);
  const room = await table();
  now += 31 * 60_000;
  await room.object.alarm();
  assert.equal(room.state().phase, 'COMPLETED');
  assert.ok(room.state().endedReason);
  assert.equal(room.h.alarm, null);
  assert.equal((await room.object.fetch(roomRequest('1234', 'join', undefined, { nickname: 'Late' }))).status, 409);
});

// Real workerd WebSockets: every frame a phone or screen receives is inspected.
let runtime: Miniflare;
before(async () => {
  const bundled = await build({ entryPoints: ['tests/support/runtime-probe.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022' });
  runtime = new Miniflare(convertV4MiniflareOptions({ name: 'probe', modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-01-14', durableObjects: { ROOMS: { className: 'RuntimeProbe', useSQLite: true } } }));
});
after(async () => { await runtime?.dispose(); });

async function until<T>(read: () => T | undefined | false, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const value = read();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

test('WebSocket frames stay private through a flip, a disconnect, a stand-in play and a reconnect', { timeout: 30_000 }, async () => {
  const post = (path: string, body: unknown, token?: string) => runtime.dispatchFetch(`http://local.test/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
  });
  const host = await (await post('api/internal/create', { gameType: KEY, gameId: '1234', hostNickname: 'Anna' })).json() as Seat;
  const ben = await (await post('api/game/1234/join', { nickname: 'Ben' })).json() as Seat;
  const cleo = await (await post('api/game/1234/join', { nickname: 'Cleo' })).json() as Seat;
  const stored = async () => (await (await runtime.dispatchFetch('http://local.test/inspect')).json() as any).values[KEY];
  const displayToken = (await stored()).displayToken as string;

  const connect = async (token: string) => {
    const response = await runtime.dispatchFetch(`http://local.test/api/game/1234/ws?token=${token}`, { headers: { Upgrade: 'websocket' } });
    assert.equal(response.status, 101);
    const socket = response.webSocket!, frames: PompenView[] = [];
    socket.addEventListener('message', e => { const data = JSON.parse(String(e.data)); if (data.type === 'STATE') frames.push(data.payload); });
    socket.accept();
    return { socket, frames, last: () => frames.at(-1) };
  };
  const anna = await connect(host.playerToken), benPhone = await connect(ben.playerToken), cleoPhone = await connect(cleo.playerToken), screen = await connect(displayToken);

  let sequence = 0;
  const act = async (seat: Seat, type: string, payload: Record<string, unknown> = {}) => {
    const s = await stored();
    const response = await post(`api/game/1234/action`, { id: `ws-${++sequence}`, type, payload, generation: s.generation, round: s.round, turn: s.turn }, seat.playerToken);
    assert.equal(response.status, 200, await response.clone().text());
  };
  await act(host, 'start');
  await until(() => screen.last()?.phase === 'PLAY' && anna.last()?.yourHand.length === 12, 'the deal');
  const dealt = (await stored()).hands as Record<string, number[]>;

  benPhone.socket.close();
  await until(() => anna.last()?.players.find(p => p.playerId === ben.playerId)?.connected === false, 'Ben to show as offline');
  await act(host, 'choose', { card: dealt[host.playerId][0] });
  await act(cleo, 'choose', { card: dealt[cleo.playerId][0] });
  await until(() => anna.last()?.players.filter(p => p.chosen).length === 2, 'two picks');
  assert.equal(anna.last()!.phase, 'PLAY', 'the game waits for the missing player');
  await act(host, 'autoplay', { playerId: ben.playerId });
  await until(() => screen.last()?.phase === 'REVEAL', 'the flip');
  assert.ok(screen.last()!.lastTurn!.plays.find(p => p.playerId === ben.playerId)!.auto);

  const benAgain = await connect(ben.playerToken);
  await until(() => benAgain.last()?.yourHand.length === 11 && anna.last()?.players.find(p => p.playerId === ben.playerId)?.auto === false, 'Ben back in control');

  const state = await stored();
  for (const [phone, seat] of [[anna, host], [benPhone, ben], [benAgain, ben], [cleoPhone, cleo], [screen, null]] as const) {
    assert.ok(phone.frames.length > 0);
    for (const frame of phone.frames) {
      assertSafe(frame, state, seat);
      assert.equal(frame.yourPlayerId, seat?.playerId ?? null);
      const own = seat ? dealt[seat.playerId] : [];
      assert.ok(frame.yourHand.every(card => own.includes(card)), 'a frame carried a card from another hand');
      if (frame.yourChoice !== null) assert.ok(own.includes(frame.yourChoice));
    }
  }
  for (const open of [anna, cleoPhone, screen, benAgain]) open.socket.close();
});
