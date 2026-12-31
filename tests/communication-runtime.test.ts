import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { COMMUNICATION_KEY } from '../backend-do/src/platform/communication.js';
import type { CommunicationAction, CommunicationSnapshot } from '../shared/communication.js';

let runtime: Miniflare, sequence = 0, roomName = '';
beforeEach(() => { roomName = `communication-${++sequence}`; });
before(async () => {
  const bundled = await build({ entryPoints: ['tests/support/runtime-probe.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022' });
  runtime = new Miniflare(convertV4MiniflareOptions({ name: 'communication-probe', modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-01-14', durableObjects: { ROOMS: { className: 'RuntimeProbe', useSQLite: true } } }));
});
after(async () => { await runtime?.dispose(); });
const call = (route: string, body?: unknown, token?: string) => runtime.dispatchFetch(`http://local.test/${route}`, {
  method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'X-Probe-Room': roomName, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const inspect = async () => await (await call('inspect')).json() as any;
const read = async (token: string) => {
  const r = await call('api/game/1234/communication', undefined, token);
  assert.equal(r.status, 200, await r.clone().text()); return await r.json() as CommunicationSnapshot;
};
const command = (s: CommunicationSnapshot, action: CommunicationAction) => ({ ...action, epoch: s.epoch, id: `c1.${s.requestDeadline}.${crypto.randomUUID()}` });
const post = (token: string, body: unknown) => call('api/game/1234/communication', body, token);
async function create(gameType: string) {
  const r = await call('api/internal/create', { gameId: '1234', gameType, hostNickname: 'Host' });
  assert.equal(r.status, 200, await r.clone().text()); return await r.json() as { playerId: string; playerToken: string };
}

for (const game of ['top10', 'just-one', 'sounds-fishy', 'uno', 'monopoly-deal', 'flip7', 'skyjo', 'sea-salt-paper']) {
  for (const fault of ['put', 'afterCommit']) {
    test(`SQLite ${game}: ${fault} preserves game alarm and identical retry after eviction`, async () => {
      const host = await create(game), s = await read(host.playerToken), before = await inspect();
      const a = command(s, { type: 'text', text: 'One committed message' });
      await call('fault', { operation: fault });
      assert.equal((await post(host.playerToken, a)).status, 503);
      const failed = await inspect();
      const gameKey = Object.keys(before.values).find(key => key !== COMMUNICATION_KEY)!;
      assert.deepEqual(failed.values[gameKey], before.values[gameKey]); assert.equal(failed.alarm, before.alarm);
      assert.equal(failed.values[COMMUNICATION_KEY].messages.length, fault === 'put' ? 0 : 1);
      await runtime.unsafeEvictDurableObject('communication-probe', 'RuntimeProbe', { name: roomName });
      assert.equal((await post(host.playerToken, a)).status, 200);
      assert.equal((await read(host.playerToken)).messages.length, 1);
      assert.equal((await post(host.playerToken, { ...a, text: 'Conflicting content' })).status, 409);
      assert.equal((await inspect()).alarm, before.alarm);
    });
  }
}

test('SQLite sockets receive viewer-specific permission updates; displays receive no conversation or reactions', async () => {
  const host = await create('skyjo');
  const joined = await call('api/game/1234/join', { nickname: 'Guest' }), guest = await joined.json() as typeof host;
  const stored = await inspect(), displayToken = stored.values.skyjo.displayToken;
  const connect = async (token: string) => {
    const frames: any[] = [];
    const r = await runtime.dispatchFetch(`http://local.test/api/game/1234/ws?token=${token}`, { headers: { Upgrade: 'websocket', 'X-Probe-Room': roomName } });
    assert.equal(r.status, 101); const ws = r.webSocket!;
    ws.addEventListener('message', e => frames.push(JSON.parse(String(e.data)))); ws.accept();
    return { ws, frames };
  };
  const waitFor = async (condition: () => boolean) => {
    for (let i = 0; i < 100 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(condition(), 'Expected socket event within one second');
  };
  const h = await connect(host.playerToken), g = await connect(guest.playerToken), d = await connect(displayToken);
  try {
    const s = await read(host.playerToken);
    assert.equal((await post(host.playerToken, command(s, { type: 'text', text: 'Everyone at the table' }))).status, 200);
    await waitFor(() => g.frames.some(f => f.type === 'COMMUNICATION_SYNC' && f.payload.messages.length === 1));
    const latest = g.frames.filter(f => f.type === 'COMMUNICATION_SYNC').at(-1).payload;
    assert.equal(latest.viewer.id, guest.playerId); assert.equal(latest.permissions.host, false);
    assert.ok(!JSON.stringify(latest).includes(host.playerToken)); assert.ok(!JSON.stringify(latest).includes(displayToken));
    const before = await inspect();
    assert.equal((await post(host.playerToken, { type: 'reaction', reaction: 'happy' })).status, 200);
    await waitFor(() => g.frames.some(f => f.type === 'REACTION'));
    assert.deepEqual(await inspect(), before, 'Reactions are not persisted');
    assert.equal((await post(host.playerToken, command(s, { type: 'settings', expectedRevision: 0, text: false, reactions: false }))).status, 200);
    await waitFor(() => g.frames.some(f => f.type === 'COMMUNICATION_SYNC' && !f.payload.permissions.text));
    assert.equal((await post(guest.playerToken, command(s, { type: 'text', text: 'Blocked' }))).status, 403);
    assert.ok(!d.frames.some(f => ['COMMUNICATION_SYNC', 'REACTION'].includes(f.type)));
  } finally { h.ws.close(); g.ws.close(); d.ws.close(); }
});

for (const game of ['uno', 'monopoly-deal']) {
  test(`SQLite ${game}: an unconfirmed explicit ending cannot open automatic-completion chat grace`, async () => {
    const host = await create(game); await read(host.playerToken);
    const before = await inspect(), state = before.values[game];
    await call('fault', { operation: 'afterCommit' });
    const r = await call('api/game/1234/action', { id: crypto.randomUUID(), type: 'end', payload: {}, generation: state.generation, revision: state.revision, round: state.round }, host.playerToken);
    assert.equal(r.status, 503);
    assert.equal((await read(host.playerToken)).permissions.text, false);
    await runtime.unsafeEvictDurableObject('communication-probe', 'RuntimeProbe', { name: roomName });
    assert.equal((await read(host.playerToken)).permissions.text, false);
  });
}
