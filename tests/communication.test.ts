import test from 'node:test';
import assert from 'node:assert/strict';
import { GameDurableObject } from '../backend-do/src/game.js';
import { COMMUNICATION_KEY } from '../backend-do/src/platform/communication.js';
import { GAME_TYPES } from '../shared/games.js';
import type { CommunicationAction, CommunicationSnapshot } from '../shared/communication.js';
import { DurableHarness, createRequest, roomRequest } from './support/durable-harness.js';
import { fixture, importHistorical, ROLLBACK } from './support/historical-source.js';

async function room(type = 'skyjo') {
  const h = new DurableHarness(), object = new GameDurableObject(h.ctx, h.env);
  const created = await object.fetch(createRequest(type)); assert.equal(created.status, 200);
  const host = await created.json() as { playerToken: string; playerId: string };
  const joined = await object.fetch(roomRequest('1234', 'join', undefined, { nickname: 'Guest' })); assert.equal(joined.status, 200);
  const guest = await joined.json() as typeof host;
  return { h, object, host, guest };
}
const read = async (object: GameDurableObject, token: string) => {
  const r = await object.fetch(roomRequest('1234', 'communication', token)); assert.equal(r.status, 200); return await r.json() as CommunicationSnapshot;
};
const command = (s: CommunicationSnapshot, action: CommunicationAction, expiry = s.requestDeadline) => ({ ...action, epoch: s.epoch, id: `c1.${expiry}.${crypto.randomUUID()}` });
const post = (object: GameDurableObject, token: string, body: unknown) => object.fetch(roomRequest('1234', 'communication', token, body));

for (const type of GAME_TYPES.filter(id => id !== 'wavelength')) {
  test(`${type}: common conversation authenticates, excludes displays and preserves game/alarm state`, async () => {
    const { h, object, host, guest } = await room(type);
    const key = Object.keys(h.snapshot())[0], before = h.snapshot()[key], alarm = h.alarm;
    assert.equal((await object.fetch(roomRequest('1234', 'communication'))).status, 401);
    const s = await read(object, host.playerToken);
    assert.equal((await post(object, host.playerToken, command(s, { type: 'text', text: 'Hello everyone' }))).status, 200);
    const g = await read(object, guest.playerToken);
    assert.equal(g.messages[0].text, 'Hello everyone'); assert.equal(g.messages[0].nickname, 'Fixture Host');
    const serialized = JSON.stringify(g);
    assert.ok(!serialized.includes(host.playerToken)); assert.ok(!serialized.includes('displayToken'));
    assert.deepEqual(h.snapshot()[key], before); assert.equal(h.alarm, alarm);
    const display = (before as { displayToken?: string }).displayToken;
    if (display) assert.equal((await object.fetch(roomRequest('1234', 'communication', display))).status, 401);
  });

  if (!['wikipedia-race', 'sea-salt-paper', 'pompen-of-verzuipen'].includes(type)) test(`${type}: a populated communication key survives pinned rollback gameplay and current reload`, async t => {
    const f = fixture(type); t.mock.method(Date, 'now', () => f.now);
    const h = new DurableHarness({ [f.key]: f.state }), object = new GameDurableObject(h.ctx, h.env);
    const token = type === 'top10' ? f.state.players[f.actor].playerToken : f.token;
    const s = await read(object, token);
    assert.equal((await post(object, token, command(s, { type: 'logistics', logistics: 'ready' }))).status, 200);
    const conversation = h.snapshot()[COMMUNICATION_KEY];
    const { GameDurableObject: RollbackRoom } = await importHistorical(ROLLBACK, 'backend-do/src/game.ts');
    const rollback = new RollbackRoom(h.ctx, h.env);
    const response = await rollback.fetch(roomRequest('1234', f.command.route, f.token, f.command.body));
    assert.equal(response.status, 200, await response.clone().text());
    assert.deepEqual(h.snapshot()[COMMUNICATION_KEY], conversation);
    assert.equal((await read(new GameDurableObject(h.ctx, h.env), token)).messages.length, 1);
  });
}
test('Wavelength retains existing discussion and does not advertise the new channel', async () => {
  const { object } = await room('wavelength');
  const info = await (await object.fetch(roomRequest('1234', 'info'))).json() as { communication?: boolean };
  assert.equal(info.communication, undefined);
  assert.equal((await object.fetch(roomRequest('1234', 'communication', 'forged'))).status, 404);
});
test('receipts survive reload, clear cannot resurrect text, and duplicate contents conflict', async () => {
  const { h, object, host } = await room(), s = await read(object, host.playerToken);
  const a = command(s, { type: 'text', text: 'One delivery' });
  assert.equal((await post(object, host.playerToken, a)).status, 200);
  const reloaded = new GameDurableObject(h.ctx, h.env);
  assert.equal((await post(reloaded, host.playerToken, a)).status, 200);
  assert.equal((await read(reloaded, host.playerToken)).messages.length, 1);
  assert.equal((await post(reloaded, host.playerToken, { ...a, text: 'Different' })).status, 409);
  const fresh = await read(reloaded, host.playerToken);
  assert.equal((await post(reloaded, host.playerToken, command(fresh, { type: 'clear' }))).status, 200);
  assert.equal((await post(reloaded, host.playerToken, a)).status, 200);
  assert.equal((await read(reloaded, host.playerToken)).messages.length, 0);
  assert.ok(!JSON.stringify(h.snapshot()[COMMUNICATION_KEY]).includes('One delivery'));
});
test('expired IDs never become fresh sends and unsupported future IDs are rejected', async t => {
  let now = 2_000_000_000_000; t.mock.method(Date, 'now', () => now);
  const { object, host } = await room(), s = await read(object, host.playerToken);
  const a = command(s, { type: 'text', text: 'Accepted once' });
  assert.equal((await post(object, host.playerToken, a)).status, 200);
  assert.equal((await post(object, host.playerToken, command(s, { type: 'text', text: 'Future' }, now + 120001))).status, 409);
  now += 120001;
  assert.equal((await post(object, host.playerToken, a)).status, 409);
  assert.equal((await read(object, host.playerToken)).messages.length, 1);
});
test('host disable is serialized against sends; settings use optimistic concurrency and actual host authority', async () => {
  const { h, object, host, guest } = await room(), s = await read(object, host.playerToken);
  const off = command(s, { type: 'settings', expectedRevision: s.settings.revision, text: false, reactions: true });
  const send = command(s, { type: 'text', text: 'Too late' });
  const responses = await Promise.all([post(object, host.playerToken, off), post(object, guest.playerToken, send)]);
  assert.deepEqual(responses.map(r => r.status), [200, 403]);
  assert.equal((await read(object, guest.playerToken)).permissions.reactions, true);
  assert.equal((await post(object, host.playerToken, command(s, { type: 'settings', expectedRevision: 0, text: true, reactions: true }))).status, 409);
  const stored = h.snapshot().skyjo as any;
  stored.players[host.playerId].role = 'PLAYER'; stored.players[guest.playerId].role = 'HOST';
  await h.ctx.storage.put('skyjo', stored);
  const reload = new GameDurableObject(h.ctx, h.env), next = await read(reload, host.playerToken);
  assert.equal(next.permissions.host, false);
  assert.equal((await post(reload, host.playerToken, command(next, { type: 'clear' }))).status, 403);
});
test('failed communication writes leave game and conversation atomic and recover the same request', async () => {
  const { h, object, host } = await room(), s = await read(object, host.playerToken), before = h.snapshot();
  const a = command(s, { type: 'text', text: 'Recover' }); h.failNext = 'put';
  assert.equal((await post(object, host.playerToken, a)).status, 503);
  assert.deepEqual(h.snapshot(), before);
  assert.equal((await post(object, host.playerToken, a)).status, 200);
  assert.equal((await read(object, host.playerToken)).messages.length, 1);
});
for (const type of ['just-one', 'sounds-fishy']) {
  test(`${type}: secret phases allow only fixed logistics; spectators stay read-only`, async () => {
    const f = fixture(type), h = new DurableHarness({ [f.key]: f.state });
    const state = h.snapshot()[f.key] as any; state.expiresAt = Date.now() + 600000;
    await h.ctx.storage.put(f.key, state);
    const object = new GameDurableObject(h.ctx, h.env), s = await read(object, f.token);
    assert.equal(s.permissions.text, false); assert.equal(s.permissions.logistics, true); assert.equal(s.permissions.reactions, false);
    assert.equal((await post(object, f.token, command(s, { type: 'text', text: 'Secret hint' }))).status, 403);
    assert.equal((await post(object, f.token, command(s, { type: 'logistics', logistics: 'brb' }))).status, 200);
    assert.equal((await post(object, f.token, { ...command(s, { type: 'logistics', logistics: 'ready' }), logistics: 'Secret hint' })).status, 400);
    assert.ok(!JSON.stringify(await read(object, f.token)).includes('Secret hint'));
    state.players[Object.keys(state.players)[0]].pending = true;
    await h.ctx.storage.put(f.key, state);
    const readOnly = await read(new GameDurableObject(h.ctx, h.env), state.players[Object.keys(state.players)[0]].token);
    assert.equal(readOnly.permissions.logistics, false);
  });
}
test('historical completion is read-only; rematch retains history and each message expires', async t => {
  let now = 2_000_000_000_000; t.mock.method(Date, 'now', () => now);
  const { h, object, host } = await room(), s = await read(object, host.playerToken);
  await post(object, host.playerToken, command(s, { type: 'text', text: 'Before rematch' }));
  const state = h.snapshot().skyjo as any; state.phase = 'COMPLETED';
  await h.ctx.storage.put('skyjo', state);
  // A completion not witnessed by this object must not fabricate a new grace period.
  const cold = new GameDurableObject(h.ctx, h.env);
  assert.equal((await read(cold, host.playerToken)).permissions.text, false);
  state.phase = 'LOBBY'; state.generation++; state.expiresAt = now + 2 * 86400000;
  await h.ctx.storage.put('skyjo', state);
  const restart = new GameDurableObject(h.ctx, h.env);
  assert.equal((await read(restart, host.playerToken)).messages.length, 1);
  now += 86400001;
  assert.equal((await read(restart, host.playerToken)).messages.length, 0);
});

test('a cold room witnesses automatic completion, keeps a thirty-minute grace, then reopens on rematch', async t => {
  let now = 2_000_000_000_000; t.mock.method(Date, 'now', () => now);
  const f = fixture('skyjo'), state = f.state;
  state.expiresAt = now + 86400000; state.pausedAt = null; state.deadline = now + 45000;
  state.finisher = state.order[0]; state.finalTurns = [state.turn]; state.settings.rules.fixedRounds = 1;
  const h = new DurableHarness({ skyjo: state }), object = new GameDurableObject(h.ctx, h.env);
  const s = await read(object, f.token);
  assert.equal((await post(object, f.token, command(s, { type: 'text', text: 'Last turn' }))).status, 200);
  const cold = new GameDurableObject(h.ctx, h.env), actor = state.players[state.turn];
  const response = await cold.fetch(roomRequest('1234', 'action', actor.token, {
    id: crypto.randomUUID(), type: 'replace', payload: { index: 0 }, generation: state.generation, revision: state.revision, round: state.round,
  }));
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await read(cold, f.token)).phase, 'COMPLETED');
  now += 29 * 60000;
  assert.equal((await read(new GameDurableObject(h.ctx, h.env), f.token)).permissions.text, true);
  now += 60001;
  const reload = new GameDurableObject(h.ctx, h.env), closed = await read(reload, f.token);
  assert.equal(closed.permissions.text, false);
  const complete = h.snapshot().skyjo as any;
  const restart = await reload.fetch(roomRequest('1234', 'action', f.token, { id: crypto.randomUUID(), type: 'lobby', payload: {}, generation: complete.generation, revision: complete.revision, round: complete.round }));
  assert.equal(restart.status, 200);
  const lobby = await read(reload, f.token); assert.equal(lobby.permissions.text, true); assert.equal(lobby.messages.length, 1);
});

test('Unicode/history byte budgets are enforced and receipt saturation never forgets accepted IDs', async t => {
  let now = 2_000_000_000_000; t.mock.method(Date, 'now', () => now);
  const { h, object, host } = await room(), s = await read(object, host.playerToken);
  const emoji = '😊'.repeat(300), a = command(s, { type: 'text', text: emoji });
  assert.equal((await post(object, host.playerToken, a)).status, 200);
  assert.equal((await post(object, host.playerToken, command(s, { type: 'text', text: emoji + 'x' }))).status, 400);
  assert.equal((await post(object, host.playerToken, command(s, { type: 'text', text: 'x'.repeat(5000) }))).status, 413);
  for (let i = 0; i < 85; i++) {
    now += 2000;
    const next = await read(object, host.playerToken);
    assert.equal((await post(object, host.playerToken, command(next, { type: 'text', text: emoji }))).status, 200);
  }
  const saved = h.snapshot()[COMMUNICATION_KEY] as any;
  assert.ok(saved.messages.length < 80);
  assert.ok(new TextEncoder().encode(JSON.stringify(saved.messages)).length <= 65536);
  const retained = saved.receipts[0];
  while (saved.receipts.length < 256) saved.receipts.push({ ...retained, id: `c1.${now + 120000}.${crypto.randomUUID()}`, expires: now + 120000 });
  await h.ctx.storage.put(COMMUNICATION_KEY, saved);
  const reload = new GameDurableObject(h.ctx, h.env), fresh = await read(reload, host.playerToken);
  assert.equal((await post(reload, host.playerToken, command(fresh, { type: 'text', text: 'No receipt space' }))).status, 429);
  assert.equal((await post(reload, host.playerToken, command(fresh, { type: 'clear' }))).status, 200);
  assert.equal((h.snapshot()[COMMUNICATION_KEY] as any).receipts.filter((r: any) => !r.host).length, 256);
});

test('conversation reads and writes never advance an overdue game decision or extend expiry', async t => {
  const f = fixture('skyjo'), now = f.now + 86400000;
  t.mock.method(Date, 'now', () => now);
  f.state.expiresAt = now + 60000; f.state.deadline = now - 1; f.state.pausedAt = null;
  const h = new DurableHarness({ [f.key]: f.state }), object = new GameDurableObject(h.ctx, h.env);
  const s = await read(object, f.token), before = h.snapshot()[f.key];
  assert.equal((await post(object, f.token, command(s, { type: 'text', text: 'Timer remains authoritative' }))).status, 200);
  assert.deepEqual(h.snapshot()[f.key], before); assert.equal(h.alarm, null);
});

for (const type of ['uno', 'monopoly-deal']) {
  test(`${type}: inactivity closes chat immediately before and after the game expiry transition`, async t => {
    let now = 2_000_000_000_000; t.mock.method(Date, 'now', () => now);
    const { h, object, host } = await room(type); await read(object, host.playerToken);
    const state = h.snapshot()[type] as any; now = state.expiresAt + 1;
    assert.equal((await read(object, host.playerToken)).permissions.text, false);
    assert.equal((await object.fetch(roomRequest('1234', 'state', host.playerToken))).status, 200);
    const s = await read(object, host.playerToken);
    assert.equal(s.phase, 'COMPLETED'); assert.equal(s.permissions.text, false);
    assert.equal((await post(object, host.playerToken, command(s, { type: 'text', text: 'After expiry' }))).status, 403);
  });
}
test('explicit host ending closes conversation without changing game or communication alarms', async () => {
  const { h, object, host } = await room(), s = await read(object, host.playerToken);
  const state = h.snapshot().skyjo as any;
  const action = { id: crypto.randomUUID(), generation: state.generation, revision: state.revision, round: state.round, type: 'end', payload: {} };
  assert.equal((await object.fetch(roomRequest('1234', 'action', host.playerToken, action))).status, 200);
  const next = await read(object, host.playerToken);
  assert.equal(next.permissions.text, false); assert.equal(h.alarm, null);
  assert.equal((await post(object, host.playerToken, command(s, { type: 'text', text: 'After ending' }))).status, 403);
});
test('orphan communication never identifies a room and cannot attach history to a new owner', async () => {
  const first = await room(), s = await read(first.object, first.host.playerToken);
  await post(first.object, first.host.playerToken, command(s, { type: 'text', text: 'Old room' }));
  const h = new DurableHarness({ [COMMUNICATION_KEY]: first.h.snapshot()[COMMUNICATION_KEY] });
  const object = new GameDurableObject(h.ctx, h.env);
  assert.equal((await object.fetch(roomRequest('1234', 'communication', first.host.playerToken))).status, 404);
  const created = await object.fetch(createRequest('skyjo')); assert.equal(created.status, 200);
  const host = await created.json() as { playerToken: string };
  assert.equal((await read(object, host.playerToken)).messages.length, 0);
});
test('text and reaction limits apply across clients, while host controls retain their own quota', async () => {
  const { object, host } = await room(), s = await read(object, host.playerToken);
  for (let i = 0; i < 2; i++) assert.equal((await post(object, host.playerToken, command(s, { type: 'text', text: 'Burst' }))).status, 200);
  assert.equal((await post(object, host.playerToken, command(s, { type: 'text', text: 'Throttle' }))).status, 429);
  assert.equal((await post(object, host.playerToken, command(s, { type: 'clear' }))).status, 200);
  assert.equal((await post(object, host.playerToken, { type: 'reaction', reaction: 'happy' })).status, 200);
  assert.equal((await post(object, host.playerToken, { type: 'reaction', reaction: 'sad' })).status, 429);
});
