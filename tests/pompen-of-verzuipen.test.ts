import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPlayer, applyAction, createState, expireState, nextDeadline, serializeForPlayer, setPresence, activeSeats,
  waterLevel, GameError, PACE_MS, AUTO_ROUND_MS, GAME_LIFETIME_MS, LOBBY_LIFETIME_MS,
  type PompenState, type StoredPlayer,
} from '../backend-do/src/pompenOfVerzuipen/engine.js';
import {
  buoyHalves, checkedPompenSettings, handBuoys, tableShape, STALLED_TURN_MS, type PompenAction, type PompenView,
} from '../shared/pompenOfVerzuipen.js';

const T0 = 1_800_000_000_000;
let serial = 0;
const person = (i: number, connected = true): StoredPlayer => ({
  playerId: `p${i}`, nickname: `Player ${i}`, role: i === 0 ? 'HOST' : 'PLAYER', token: `secret-token-${i}`,
  connected, disconnectedAt: connected ? null : T0, waiting: false,
});
function lobby(n: number, settings: unknown = {}, seed = 7): PompenState {
  const s = createState('1234', person(0), 'secret-display-token', settings, T0, seed);
  for (let i = 1; i < n; i++) addPlayer(s, person(i), T0);
  return s;
}
function send(s: PompenState, actor: string, type: string, payload: Record<string, unknown> = {}, now = T0, extra: Partial<PompenAction> = {}) {
  return applyAction(s, actor, { id: `a${++serial}`, type, payload, generation: s.generation, round: s.round, turn: s.turn, ...extra }, now);
}
function started(n: number, settings: unknown = {}, seed = 7) {
  const s = lobby(n, settings, seed);
  send(s, 'p0', 'start');
  return s;
}
/** Commit one card per listed player, in order. The last commit flips the turn. */
function play(s: PompenState, cards: Record<string, number>, now = T0) {
  for (const [id, card] of Object.entries(cards)) send(s, id, 'choose', { card }, now);
}
/** Arrange an exact position: hands, water stacks, lifebuoys and the two showing water cards. */
function rig(s: PompenState, position: { hands: number[][]; water?: number[][]; buoys?: number[]; tides: [number, number] }) {
  s.order.forEach((id, i) => {
    s.hands[id] = [...position.hands[i]];
    s.water[id] = [...(position.water?.[i] ?? [])];
    s.buoys[id] = position.buoys?.[i] ?? 3;
  });
  s.tides = position.tides;
}
const rejects = (fn: () => unknown, status: number) => assert.throws(fn, (e: unknown) => e instanceof GameError && e.status === status);

test('the 60 weather cards carry exactly the 24 lifebuoys in the box', () => {
  const cards = Array.from({ length: 60 }, (_, i) => i + 1);
  assert.equal(cards.reduce((sum, c) => sum + buoyHalves(c), 0), 48);
  assert.deepEqual([1, 12, 13, 24, 25, 36, 37, 48, 49, 60].map(buoyHalves), [0, 0, 1, 1, 2, 2, 1, 1, 0, 0]);
  assert.equal(handBuoys([13]), 0, 'a leftover half is dropped');
  assert.equal(handBuoys([13, 24, 37]), 1);
  assert.equal(handBuoys([25, 36, 13, 48]), 3);
});

test('table shape follows the box for 3-5 players and the ten-card variant for six', () => {
  for (const n of [3, 4, 5]) assert.deepEqual(tableShape(n), { handSize: 12, maxWater: 12 });
  assert.deepEqual(tableShape(6), { handSize: 10, maxWater: 10 });
});

test('settings are an allowlist', () => {
  assert.deepEqual(checkedPompenSettings({ turnSeconds: 60, unknown: true }), { turnSeconds: 60, revealSeconds: 6, autoNextRound: false });
  for (const bad of [null, [], 'x', { turnSeconds: 31 }, { revealSeconds: -1 }, { revealSeconds: '6' }, { autoNextRound: 1 }])
    assert.throws(() => checkedPompenSettings(bad));
});

test('a match needs 3 to 6 players and the seventh cannot join', () => {
  rejects(() => send(lobby(2), 'p0', 'start'), 400);
  for (const n of [3, 4, 5, 6]) assert.equal(started(n).phase, 'PLAY');
  const full = lobby(6);
  rejects(() => addPlayer(full, person(6), T0), 409);
  rejects(() => addPlayer(lobby(3), { ...person(9), nickname: 'player 1' }, T0), 409);
});

test('dealing gives unique cards, printed lifebuoys and a complete water deck', () => {
  for (const n of [3, 4, 5, 6]) {
    const s = started(n), { handSize, maxWater } = tableShape(n);
    const all = s.order.flatMap(id => s.hands[id]);
    assert.equal(all.length, n * handSize);
    assert.equal(new Set(all).size, all.length);
    assert.ok(all.every(c => c >= 1 && c <= 60));
    for (const id of s.order) {
      assert.equal(s.buoys[id], handBuoys(s.hands[id]));
      assert.equal(s.startBuoys[id], s.buoys[id]);
      assert.deepEqual(s.water[id], []);
    }
    const water = [...s.tideDeck, ...s.tides!].sort((a, b) => a - b);
    assert.deepEqual(water, Array.from({ length: maxWater * 2 }, (_, i) => Math.floor(i / 2) + 1));
    assert.ok(s.tides![0] <= s.tides![1]);
  }
});

test('highest card takes the lower water, second highest the higher, and the highest level pays', () => {
  const s = started(4);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3], [30, 4]], tides: [3, 9] });
  play(s, { p0: 60, p1: 50, p2: 40 });
  assert.equal(s.phase, 'PLAY', 'waits for everyone');
  play(s, { p3: 30 });
  assert.equal(s.phase, 'REVEAL');
  assert.deepEqual(s.water, { p0: [3], p1: [9], p2: [], p3: [] });
  assert.deepEqual(s.buoys, { p0: 3, p1: 2, p2: 3, p3: 3 });
  assert.deepEqual(s.lastTurn!.plays.map(p => p.playerId), ['p0', 'p1', 'p2', 'p3']);
  assert.deepEqual(s.lastTurn!.takes, [{ playerId: 'p0', water: 3 }, { playerId: 'p1', water: 9 }]);
  assert.deepEqual(s.lastTurn!.lost, ['p1']);
  assert.deepEqual(s.hands.p0, [1], 'the played card leaves the hand');
});

test('water stacks: only the newest card counts, and a tie at the top costs both', () => {
  const s = started(3);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3]], water: [[11], [], [8]], tides: [2, 8] });
  play(s, { p0: 60, p1: 50, p2: 40 });
  assert.equal(waterLevel(s, 'p0'), 2, 'the 2 now covers the 11');
  assert.deepEqual(s.lastTurn!.lost.sort(), ['p1', 'p2']);
  assert.deepEqual(s.buoys, { p0: 3, p1: 2, p2: 2 });
});

test('having no lifebuoys left is safe until the next one is due', () => {
  const s = started(4);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3], [30, 4]], water: [[], [], [12], []], buoys: [0, 0, 1, 0], tides: [1, 2] });
  play(s, { p0: 60, p1: 50, p2: 40, p3: 30 });
  assert.deepEqual(s.lastTurn!.drowned, []);
  assert.equal(activeSeats(s).length, 4);
});

test('drowning removes the player and passes the penalty to the next level', () => {
  const s = started(4);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3], [30, 4]], water: [[], [], [10], [7]], buoys: [3, 3, 0, 2], tides: [1, 2] });
  play(s, { p0: 60, p1: 50, p2: 40, p3: 30 });
  assert.deepEqual(s.lastTurn!.drowned, ['p2']);
  assert.deepEqual(s.lastTurn!.lost, ['p3'], 'the next highest still pays');
  assert.equal(s.buoys.p3, 1);
  assert.deepEqual(s.water.p2, [], 'water cards are turned face down');
  assert.deepEqual(s.hands.p2, [], 'remaining weather cards are discarded');
  assert.equal(s.lastTurn!.levels.p2, 10, 'the reveal still shows what drowned them');
  send(s, 'p0', 'continue');
  assert.equal(s.phase, 'PLAY');
  rejects(() => send(s, 'p2', 'choose', { card: 3 }), 409);
  play(s, { p0: 1, p1: 2, p3: 4 });
  assert.equal(s.phase, 'REVEAL', 'the turn no longer waits for the drowned player');
});

test('a tie where one can pay drowns the other without charging a lower level', () => {
  const s = started(4);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3], [30, 4]], water: [[], [], [10], [10]], buoys: [3, 3, 0, 2], tides: [1, 2] });
  play(s, { p0: 60, p1: 50, p2: 40, p3: 30 });
  assert.deepEqual(s.lastTurn!.drowned, ['p2']);
  assert.deepEqual(s.lastTurn!.lost, ['p3']);
  assert.deepEqual([s.buoys.p0, s.buoys.p1], [3, 3]);
});

test('the round ends as soon as two players remain, and drowned players score -1 with no water bonus', () => {
  const s = started(3);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3]], water: [[], [], [12]], buoys: [2, 4, 0], tides: [3, 5] });
  play(s, { p0: 60, p1: 50, p2: 40 });
  assert.deepEqual(s.lastTurn!.drowned, ['p2']);
  assert.deepEqual(s.lastTurn!.lost, ['p1']);
  send(s, 'p0', 'continue');
  assert.equal(s.phase, 'ROUND_END');
  assert.deepEqual(s.results[0].rows.map(r => [r.playerId, r.score, r.lowestWater, r.drowned]), [
    ['p0', 3, true, false], ['p1', 3, false, false], ['p2', -1, false, true],
  ]);
  assert.deepEqual(s.totals, { p0: 3, p1: 3, p2: -1 });
});

test('a dry player counts as lowest and tied lowest players each get the bonus', () => {
  const s = started(4);
  rig(s, { hands: [[60], [50], [40], [30]], buoys: [1, 1, 1, 1], tides: [3, 5] });
  s.turn = 12;
  play(s, { p0: 60, p1: 50, p2: 40, p3: 30 });
  send(s, 'p0', 'continue');
  assert.deepEqual(s.results[0].rows.map(r => r.lowestWater), [false, false, true, true]);
  assert.deepEqual(s.results[0].rows.map(r => r.score), [1, 0, 2, 2]);
});

test('everyone can go under together without breaking the round', () => {
  const s = started(3);
  rig(s, { hands: [[60], [50], [40]], water: [[], [], [4]], buoys: [0, 0, 0], tides: [4, 4] });
  play(s, { p0: 60, p1: 50, p2: 40 });
  assert.deepEqual(s.lastTurn!.drowned.sort(), ['p0', 'p1', 'p2']);
  send(s, 'p0', 'continue');
  assert.equal(s.phase, 'ROUND_END');
  assert.deepEqual(s.results[0].rows.map(r => r.score), [-1, -1, -1]);
});

test('lifebuoys travel with the hands as they pass left, once around the table', () => {
  for (const n of [3, 4, 5, 6]) {
    const s = started(n), held: string[][] = s.order.map(() => []);
    const snapshot = () => s.order.forEach((id, seat) => held[seat].push(s.hands[id].join()));
    for (let round = 1; round <= n; round++) {
      assert.equal(s.round, round);
      snapshot();
      for (const id of s.order) assert.equal(s.buoys[id], handBuoys(s.hands[id]));
      // Whatever a seat held last round is now with the player to its left (the next seat).
      if (round > 1) s.order.forEach((_, seat) => assert.equal(held[(seat + 1) % n][round - 1], held[seat][round - 2], `${n}p round ${round}`));
      while (s.phase === 'PLAY' || s.phase === 'REVEAL') {
        if (s.phase === 'REVEAL') send(s, 'p0', 'continue');
        else play(s, Object.fromEntries(activeSeats(s).map(id => [id, s.hands[id][0]])));
      }
      if (round < n) send(s, 'p0', 'next-round');
    }
    assert.equal(s.phase, 'COMPLETED');
    for (const hands of held) assert.equal(new Set(hands).size, n, 'every seat plays every hand exactly once');
    const best = Math.max(...Object.values(s.totals));
    assert.deepEqual(s.winners, s.order.filter(id => s.totals[id] === best));
  }
});

test('choosing: own cards only, changeable until the flip, hidden until then', () => {
  const s = started(3);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3]], tides: [3, 9] });
  rejects(() => send(s, 'p0', 'choose', { card: 50 }), 400);
  rejects(() => send(s, 'p0', 'choose', { card: '60' }), 400);
  rejects(() => send(s, 'p0', 'choose', {}), 400);
  play(s, { p0: 60 });
  play(s, { p0: 1 });
  assert.equal(serializeForPlayer(s, 'p0').yourChoice, 1);
  const other = serializeForPlayer(s, 'p1');
  assert.equal(other.players[0].chosen, true);
  assert.equal(other.yourChoice, null);
  play(s, { p1: 50, p2: 40 });
  assert.equal(s.lastTurn!.plays.find(p => p.playerId === 'p0')!.card, 1);
  rejects(() => send(s, 'p0', 'choose', { card: 60 }), 409);
});

test('retries apply once and stale commands are refused', () => {
  const s = started(3);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3]], tides: [3, 9] });
  const action: PompenAction = { id: 'same', type: 'choose', payload: { card: 60 }, generation: s.generation, round: s.round, turn: s.turn };
  assert.equal(applyAction(s, 'p0', action, T0), true);
  const version = s.version;
  assert.equal(applyAction(s, 'p0', action, T0), false);
  assert.equal(s.version, version);
  play(s, { p1: 50, p2: 40 });
  send(s, 'p0', 'continue');
  assert.equal(applyAction(s, 'p0', action, T0), false, 'a late retry of an applied card does nothing');
  rejects(() => send(s, 'p1', 'choose', { card: 2 }, T0, { turn: s.turn - 1 }), 409);
  rejects(() => send(s, 'p1', 'choose', { card: 2 }, T0, { round: s.round + 1 }), 409);
  rejects(() => send(s, 'p1', 'choose', { card: 2 }, T0, { generation: s.generation - 1 }), 409);
  rejects(() => send(s, 'p9', 'choose', { card: 2 }), 401);
  rejects(() => applyAction(s, 'p0', { id: '', type: 'end', generation: s.generation, round: 1, turn: 1 }), 400);
  rejects(() => send(s, 'p0', 'dance'), 400);
});

test('host powers are refused to others, who may only keep the table moving while the host is away', () => {
  const s = started(3);
  for (const type of ['start', 'settings', 'reorder', 'remove', 'pause', 'resume', 'restart', 'lobby', 'end', 'continue', 'next-round', 'autoplay'])
    rejects(() => send(s, 'p1', type), 403);
  rig(s, { hands: [[60, 1], [50, 2], [40, 3]], tides: [3, 9] });
  play(s, { p0: 60, p1: 50, p2: 40 });
  setPresence(s, 'p0', false, T0);
  rejects(() => send(s, 'p1', 'end'), 403);
  send(s, 'p1', 'continue');
  assert.equal(s.phase, 'PLAY');
  play(s, { p1: 2, p2: 3 });
  send(s, 'p2', 'autoplay', { playerId: 'p0' });
  assert.equal(s.phase, 'REVEAL');
  assert.equal(s.lastTurn!.plays.find(p => p.playerId === 'p0')!.auto, true);
});

test('autopilot covers an absent player until they return', () => {
  const s = started(3);
  rejects(() => send(s, 'p0', 'autoplay', { playerId: 'p1' }), 409);
  rejects(() => send(s, 'p0', 'autoplay', { playerId: 'nobody' }), 409);
  setPresence(s, 'p1', false, T0);
  send(s, 'p0', 'autoplay', { playerId: 'p1' });
  play(s, { p0: s.hands.p0[0], p2: s.hands.p2[0] });
  assert.equal(s.phase, 'REVEAL');
  send(s, 'p0', 'continue');
  assert.equal(s.auto.p1, true, 'still away, still covered');
  play(s, { p0: s.hands.p0[0], p2: s.hands.p2[0] });
  assert.equal(s.phase, 'REVEAL', 'no second click needed');
  send(s, 'p0', 'continue');
  setPresence(s, 'p1', true, T0);
  play(s, { p0: s.hands.p0[0], p2: s.hands.p2[0] });
  assert.equal(s.phase, 'PLAY', 'their own decision is waited for again');
});

test('a connected but stalled player can be covered for one turn after a grace period', () => {
  const s = started(3);
  play(s, { p0: s.hands.p0[0], p2: s.hands.p2[0] });
  rejects(() => send(s, 'p0', 'autoplay', { playerId: 'p1' }, T0 + STALLED_TURN_MS - 1), 409);
  send(s, 'p0', 'autoplay', { playerId: 'p1' }, T0 + STALLED_TURN_MS);
  assert.equal(s.phase, 'REVEAL');
  assert.equal(s.auto.p1, undefined);
});

test('a table of only absent players still moves, one paced turn at a time', () => {
  const s = started(3);
  for (const id of s.order) setPresence(s, id, false, T0);
  setPresence(s, 'p0', true, T0);
  send(s, 'p0', 'autoplay', { playerId: 'p1' }, T0 + STALLED_TURN_MS);
  send(s, 'p0', 'autoplay', { playerId: 'p2' }, T0);
  setPresence(s, 'p0', false, T0);
  send(s, 'p0', 'autoplay', { playerId: 'p0' }, T0);
  assert.equal(s.turn, 1);
  assert.equal(s.phase, 'PLAY', 'no instant cascade through the whole game');
  assert.equal(nextDeadline(s), T0 + PACE_MS);
  assert.equal(expireState(s, T0 + PACE_MS - 1), false);
  assert.equal(expireState(s, T0 + PACE_MS), true);
  assert.equal(s.phase, 'REVEAL');
});

test('a drowned player returning does not stall a table that is on autopilot', () => {
  const s = started(4);
  setPresence(s, 'p3', false, T0);
  send(s, 'p0', 'autoplay', { playerId: 'p3' });
  s.drownedAt.p3 = 1;
  for (const id of ['p0', 'p1', 'p2']) setPresence(s, id, false, T0);
  setPresence(s, 'p0', true, T0);
  send(s, 'p0', 'autoplay', { playerId: 'p1' });
  send(s, 'p0', 'autoplay', { playerId: 'p2' });
  setPresence(s, 'p0', false, T0);
  send(s, 'p0', 'autoplay', { playerId: 'p0' });
  assert.equal(s.paceAt, T0 + PACE_MS);
  setPresence(s, 'p3', true, T0 + 100);
  assert.equal(s.auto.p3, undefined);
  assert.equal(s.paceAt, T0 + 100 + PACE_MS, 'the table keeps moving');
});

test('an optional turn timer plays for the slow, and pause freezes every clock', () => {
  const s = started(3, { turnSeconds: 30, revealSeconds: 10 });
  assert.equal(s.deadline, T0 + 30_000);
  play(s, { p0: s.hands.p0[0] });
  send(s, 'p0', 'pause', {}, T0 + 10_000);
  assert.equal(nextDeadline(s), s.expiresAt);
  assert.equal(expireState(s, T0 + 500_000), false);
  rejects(() => send(s, 'p1', 'choose', { card: s.hands.p1[0] }, T0 + 20_000), 409);
  assert.equal(serializeForPlayer(s, 'p0', T0 + 900_000).serverNow, T0 + 10_000);
  send(s, 'p0', 'resume', {}, T0 + 100_000);
  assert.equal(s.deadline, T0 + 120_000);
  assert.equal(expireState(s, T0 + 119_999), false);
  assert.equal(expireState(s, T0 + 120_000), true);
  assert.equal(s.phase, 'REVEAL');
  assert.deepEqual(s.lastTurn!.plays.filter(p => p.auto).map(p => p.playerId).sort(), ['p1', 'p2']);
  assert.equal(s.advanceAt, T0 + 130_000);
  assert.equal(expireState(s, T0 + 130_000), true);
  assert.equal(s.phase, 'PLAY');
  assert.equal(s.turn, 2);
});

test('manual reveals wait for the host; automatic rounds deal themselves', () => {
  const s = started(3, { revealSeconds: 0 });
  play(s, Object.fromEntries(s.order.map(id => [id, s.hands[id][0]])));
  assert.equal(s.advanceAt, null);
  assert.equal(expireState(s, T0 + 3_600_000), false);
  s.turn = 12; send(s, 'p0', 'settings', { settings: { revealSeconds: 0, autoNextRound: true } });
  send(s, 'p0', 'continue');
  assert.equal(s.phase, 'ROUND_END');
  assert.equal(s.advanceAt, T0 + AUTO_ROUND_MS);
  assert.equal(expireState(s, T0 + AUTO_ROUND_MS), true);
  assert.equal(s.round, 2);
  assert.equal(s.lastTurn, null);
});

test('latecomers watch without cards and are dealt into the next game', () => {
  const s = started(3);
  addPlayer(s, person(3), T0);
  assert.equal(s.players.p3.waiting, true);
  assert.deepEqual(s.order, ['p0', 'p1', 'p2']);
  const view = serializeForPlayer(s, 'p3');
  assert.deepEqual(view.yourHand, []);
  assert.equal(view.players[3].waiting, true);
  assert.equal(view.totalRounds, 3);
  rejects(() => send(s, 'p3', 'choose', { card: 1 }), 403);
  setPresence(s, 'p0', false, T0);
  rejects(() => send(s, 'p3', 'continue'), 403);
  setPresence(s, 'p0', true, T0);
  send(s, 'p0', 'restart');
  assert.deepEqual(s.order, ['p0', 'p1', 'p2', 'p3']);
  assert.equal(s.players.p3.waiting, false);
  assert.equal(s.hands.p3.length, 12);
  send(s, 'p0', 'lobby');
  assert.equal(s.phase, 'LOBBY');
  send(s, 'p0', 'remove', { playerId: 'p3' });
  assert.equal(s.players.p3, undefined);
});

test('seats can be arranged and players removed only between games', () => {
  const s = lobby(3);
  send(s, 'p0', 'reorder', { order: ['p2', 'p0', 'p1'] });
  assert.deepEqual(s.order, ['p2', 'p0', 'p1']);
  rejects(() => send(s, 'p0', 'reorder', { order: ['p0', 'p0', 'p1'] }), 400);
  rejects(() => send(s, 'p0', 'remove', { playerId: 'p0' }), 400);
  send(s, 'p0', 'start');
  rejects(() => send(s, 'p0', 'reorder', { order: ['p0', 'p1', 'p2'] }), 409);
  rejects(() => send(s, 'p0', 'remove', { playerId: 'p1' }), 409);
});

test('ending, rematching and expiring leave a clean table', () => {
  const s = started(3);
  send(s, 'p0', 'end');
  assert.equal(s.phase, 'COMPLETED');
  assert.deepEqual(s.winners, []);
  rejects(() => addPlayer(s, person(5), T0), 409);
  rejects(() => send(s, 'p0', 'end'), 409);
  const generation = s.generation;
  send(s, 'p0', 'restart');
  assert.equal(s.generation, generation + 1);
  assert.equal(s.endedReason, null);
  assert.deepEqual(Object.values(s.totals), [0, 0, 0]);

  const idle = lobby(3);
  assert.equal(expireState(idle, T0 + LOBBY_LIFETIME_MS), true);
  assert.equal(idle.phase, 'COMPLETED');
  const abandoned = started(3);
  assert.equal(expireState(abandoned, T0 + GAME_LIFETIME_MS - 1), false);
  assert.equal(expireState(abandoned, T0 + GAME_LIFETIME_MS), true);
  assert.equal(expireState(abandoned, T0 + GAME_LIFETIME_MS * 2), false);
});

const SEAT_KEYS = ['auto', 'buoys', 'chosen', 'connected', 'drowned', 'level', 'nickname', 'playerId', 'role', 'startBuoys', 'total', 'waiting', 'waterCards'];
function assertPrivate(s: PompenState, id: string, view: PompenView) {
  const json = JSON.stringify(view);
  for (const secret of ['secret-token-', '"dealt"', '"tideDeck"', '"rng"', '"processed"', '"choices"', '"hands"', '"token"']) assert.ok(!json.includes(secret), `${id} sees ${secret}`);
  if (view.yourRole !== 'HOST') assert.ok(!json.includes('secret-display-token'));
  for (const seat of view.players) assert.deepEqual(Object.keys(seat).sort(), SEAT_KEYS);
  assert.deepEqual(view.yourHand, s.players[id] && !s.players[id].waiting ? s.hands[id] ?? [] : []);
  assert.equal(view.yourChoice, s.choices[id] ?? null);
}

test('each viewer gets only public information and their own cards', () => {
  const s = started(4);
  play(s, { p0: s.hands.p0[0], p1: s.hands.p1[0] });
  for (const id of [...s.order, '$display']) assertPrivate(s, id, serializeForPlayer(s, id, T0));
  assert.equal(serializeForPlayer(s, '$display').yourRole, 'DISPLAY');
  assert.equal(serializeForPlayer(s, '$display').yourPlayerId, null);
  assert.ok(serializeForPlayer(s, 'p0').displayUrl);
  assert.equal(serializeForPlayer(s, 'p1').displayUrl, undefined);
  const stolen = serializeForPlayer(s, 'p1');
  stolen.settings.turnSeconds = 90; stolen.tides![0] = 99;
  assert.equal(s.settings.turnSeconds, 0);
  assert.notEqual(s.tides![0], 99, 'views are copies');
});

test('hundreds of complete random matches keep every invariant', () => {
  let drownings = 0, ties = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const n = 3 + seed % 4, s = started(n, {}, seed), { handSize } = tableShape(n);
    let pick = seed, steps = 0;
    const random = (bound: number) => { pick = (Math.imul(pick, 1664525) + 1013904223) >>> 0; return (pick >>> 8) % bound; };
    while (s.phase !== 'COMPLETED') {
      assert.ok(++steps < 500, 'the match terminates');
      if (s.phase === 'PLAY') {
        assert.ok(activeSeats(s).length >= 3);
        for (const id of activeSeats(s)) assert.equal(s.hands[id].length, handSize - s.turn + 1);
        play(s, Object.fromEntries(activeSeats(s).map(id => [id, s.hands[id][random(s.hands[id].length)]])));
        drownings += s.lastTurn!.drowned.length;
        if (s.lastTurn!.lost.length > 1) ties++;
        assert.ok(Object.values(s.buoys).every(b => b >= 0));
      } else if (s.phase === 'REVEAL') send(s, 'p0', 'continue');
      else send(s, 'p0', 'next-round');
      assert.ok(s.turn <= handSize);
      const viewer = s.order[random(n)];
      assertPrivate(s, viewer, serializeForPlayer(s, viewer, T0));
    }
    assert.equal(s.results.length, n);
    for (const id of s.order) assert.equal(s.totals[id], s.results.reduce((sum, r) => sum + r.rows.find(row => row.playerId === id)!.score, 0));
    assert.ok(s.winners.length >= 1);
  }
  assert.ok(drownings > 100 && ties > 20, `the sample reaches the hard cases (${drownings} drownings, ${ties} ties)`);
});
