import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomConversation } from '../frontend/src/communication/channel.js';
import { ApiError } from '../frontend/src/lib/http.js';
import { acceptsCommunication, type CommunicationSnapshot } from '../shared/communication.js';
function snapshot(view = 1, messages: CommunicationSnapshot['messages'] = []): CommunicationSnapshot {
  return { roomId: '1234', epoch: 'epoch', stream: 'stream', view, revision: view, gameVersion: 1, serverNow: Date.now(), requestDeadline: Date.now() + 120000,
    phase: 'LOBBY', deadline: null, paused: false, attention: false, viewer: { id: 'me', nickname: 'Me' }, permissions: { read: true, text: true, logistics: true, reactions: true, host: true, reason: '' },
    settings: { text: true, reactions: true, revision: 0 }, messages };
}
const message = (id: string, playerId = 'other') => ({ id, playerId, nickname: playerId, requestId: id, at: Date.now(), text: id });
test('snapshot ordering rejects stale HTTP from the same and previous runtime incarnations', () => {
  const latest = snapshot(5);
  assert.equal(acceptsCommunication(latest, snapshot(4)), false);
  assert.equal(acceptsCommunication(latest, { ...snapshot(1), stream: 'old' }), false);
  assert.equal(acceptsCommunication(latest, { ...snapshot(6), stream: 'new' }), true);
});
test('initial/own/replayed history is read; quiet mode never accumulates a surprise unread backlog', () => {
  const channel = new RoomConversation('1234', async () => { throw Error('unused'); }); channel.bind('token');
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(1, [message('old')]) }); assert.equal(channel.getSnapshot().unread, 0);
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(2, [message('old'), message('new')]) }); assert.equal(channel.getSnapshot().unread, 1);
  channel.setQuiet(true); channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(3, [message('quiet'), message('own', 'me')]) });
  channel.setQuiet(false); assert.equal(channel.getSnapshot().unread, 0);
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(4, [message('quiet'), message('own', 'me')]) }); assert.equal(channel.getSnapshot().unread, 0);
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(5, [message('unread')]) }); assert.equal(channel.getSnapshot().unread, 1);
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(6) }); assert.equal(channel.getSnapshot().unread, 0);
});
test('cleared history and settings replace snapshots even with no new text; changed identity drops stale HTTP', async () => {
  let resolve!: (s: CommunicationSnapshot) => void;
  const channel = new RoomConversation('1234', <T>() => new Promise<T>(r => { resolve = r as typeof resolve; }));
  channel.bind('first'); const refresh = channel.refresh(); channel.bind('second'); resolve(snapshot(5, [message('old identity')])); await refresh;
  assert.equal(channel.getSnapshot().snapshot, null);
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(6, [message('before clear')]) });
  channel.event({ type: 'COMMUNICATION_SYNC', payload: { ...snapshot(7), settings: { text: false, reactions: true, revision: 1 } } });
  assert.equal(channel.getSnapshot().snapshot!.messages.length, 0); assert.equal(channel.getSnapshot().snapshot!.settings.text, false);
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(6, [message('before clear')]) }); assert.equal(channel.getSnapshot().snapshot!.messages.length, 0);
});
test('socket delivery confirms a pending message even when the HTTP acknowledgement is lost', async () => {
  let reject!: (error: Error) => void, submitted: any;
  const channel = new RoomConversation('1234', <T>(_path: string, init?: RequestInit) => {
    if (init?.method === 'POST') { submitted = JSON.parse(String(init.body)); return new Promise<T>((_resolve, r) => { reject = r; }); }
    return Promise.resolve(snapshot(3, [message(submitted.id, 'me')]) as T);
  });
  channel.bind('token'); channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot() });
  const result = channel.send({ type: 'text', text: 'Hello' });
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot(2, [message(submitted.id, 'me')]) });
  reject(new TypeError('Network interrupted'));
  assert.equal(await result, true); assert.equal(channel.getSnapshot().pending, null);
});
test('reactions need a live sync boundary, deduplicate and never queue across visibility changes', () => {
  const channel = new RoomConversation('1234', async () => { throw Error('unused'); }); channel.bind('token'); channel.setLive(true);
  const reaction = { roomId: '1234', id: 'reaction', playerId: 'other', nickname: 'Other', reaction: 'happy', at: Date.now(), expiresAt: Date.now() + 3000 };
  channel.event({ type: 'REACTION', payload: reaction }); assert.equal(channel.getSnapshot().reactions.length, 0);
  channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot() });
  const event = { ...reaction, at: Date.now() + 1 };
  channel.event({ type: 'REACTION', payload: event }); channel.event({ type: 'REACTION', payload: event }); assert.equal(channel.getSnapshot().reactions.length, 1);
  channel.visibility(false); assert.equal(channel.getSnapshot().reactions.length, 0);
  channel.event({ type: 'REACTION', payload: { ...event, id: 'stale' } }); assert.equal(channel.getSnapshot().reactions.length, 0);
});

test('uncertain retry keeps the same request and expired retries retain text without resending', async t => {
  let now = 2_000_000_000_000; t.mock.method(Date, 'now', () => now);
  const commands: any[] = [];
  const channel = new RoomConversation('1234', async <T>(_path: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return snapshot(2) as T;
    commands.push(JSON.parse(String(init.body)));
    if (commands.length === 1) throw new TypeError('Lost response');
    throw new ApiError('Expired', 'COMMUNICATION_EXPIRED', {}, 409);
  });
  channel.bind('token'); channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot() });
  assert.equal(await channel.send({ type: 'text', text: 'Keep my draft' }), false);
  assert.equal(channel.getSnapshot().pending?.uncertain, true);
  assert.equal(await channel.retry(), false); assert.deepEqual(commands[0], commands[1]);
  assert.equal(channel.getSnapshot().pending?.expired, true);
  assert.equal(await channel.retry(), false); assert.equal(commands.length, 2);
  assert.equal(channel.dismissExpired(), 'Keep my draft'); assert.equal(channel.getSnapshot().pending, null);
  now += 120001;
});

test('credential replacement during deadline refresh cancels an old send instead of sending as the new player', async () => {
  let resolve!: (s: CommunicationSnapshot) => void, posts = 0;
  const channel = new RoomConversation('1234', <T>(_path: string, init?: RequestInit) => {
    if (init?.method === 'POST') posts++;
    return new Promise<T>(r => { resolve = r as typeof resolve; });
  });
  channel.bind('old');
  const sending = channel.send({ type: 'text', text: 'Belongs to the old player' });
  channel.bind('new'); resolve(snapshot());
  assert.equal(await sending, false); assert.equal(posts, 0); assert.equal(channel.getSnapshot().pending, null);
});

test('concurrent sends waiting for one deadline refresh cannot start overlapping commands', async () => {
  let resolve!: (s: CommunicationSnapshot) => void, posts = 0;
  const channel = new RoomConversation('1234', <T>(_path: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts++; return new Promise<T>(() => {}); }
    return new Promise<T>(r => { resolve = r as typeof resolve; });
  });
  channel.bind('token');
  void channel.send({ type: 'text', text: 'First' });
  const second = channel.send({ type: 'text', text: 'Second' }); resolve(snapshot());
  assert.equal(await second, false); assert.equal(posts, 1);
});

test('a pre-wake in-flight refresh cannot make background reaction events live again', async t => {
  let now = 2_000_000_000_000; t.mock.method(Date, 'now', () => now);
  let resolve!: (s: CommunicationSnapshot) => void;
  const channel = new RoomConversation('1234', <T>() => new Promise<T>(r => { resolve = r as typeof resolve; }));
  channel.bind('token'); channel.setLive(true); channel.event({ type: 'COMMUNICATION_SYNC', payload: snapshot() });
  const old = snapshot(2), inFlight = channel.refresh(); now += 1000; channel.visibility(true); resolve(old); await inFlight;
  channel.event({ type: 'REACTION', payload: { roomId: '1234', id: 'background', playerId: 'other', nickname: 'Other', reaction: 'happy', at: now - 500, expiresAt: now + 2500 } });
  assert.equal(channel.getSnapshot().reactions.length, 0);
});
