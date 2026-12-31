import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEA_DECK,
  SEA_TYPES,
  SEA_COLOURS,
  checkedSeaSettings,
  validateSeaDeck,
  scoreSeaCards,
  seaPair,
  seaPairs,
  type SeaAction,
  type SeaCard,
  type SeaType,
  type SeaView,
} from '../shared/seaSaltPaper.js';
import {
  createState,
  applyAction,
  serializeForPlayer,
  assertConservation,
  expireState,
  setPresence,
  nextDeadline,
  type SeaState,
  type StoredPlayer,
} from '../backend-do/src/seaSaltPaper/engine.js';
import { GameDurableObject } from '../backend-do/src/game.js';
import {
  DurableHarness,
  createRequest,
  roomRequest,
} from './support/durable-harness.js';

const NOW = 2_000_000_000_000;
function player(id: string, host = false): StoredPlayer {
  return {
    playerId: id,
    nickname: id,
    token: `token-${id}`,
    role: host ? 'HOST' : 'PLAYER',
    connected: true,
    disconnectedAt: null,
  };
}
let sequence = 0;
function action(
  s: SeaState,
  type: string,
  payload: Record<string, unknown> = {},
): SeaAction {
  return {
    id: `test-${++sequence}`,
    type,
    payload,
    generation: s.generation,
    revision: s.revision,
    round: s.round,
  };
}
function act(
  s: SeaState,
  type: string,
  payload: Record<string, unknown> = {},
  id = s.turn ?? 'A',
  random = (n: number) => n - 1,
) {
  const a = action(s, type, payload);
  applyAction(s, id, a, NOW, random);
  assertConservation(s);
  return a;
}
function game(n = 2, settings: Record<string, unknown> = {}): SeaState {
  const s = createState(
    '1234',
    player('A', true),
    'display',
    { startingPlayer: 'A', ...settings },
    NOW,
  );
  for (const id of ['B', 'C', 'D'].slice(0, n - 1)) {
    s.players[id] = player(id);
    s.order.push(id);
  }
  act(s, 'start', {}, 'A');
  return s;
}
/** Build valid, conserved scenarios from the real catalog; rest always has an explicit location. */
function layout(
  s: SeaState,
  hands: Record<string, string[]>,
  options: {
    played?: Record<string, string[]>;
    discards?: [string[], string[]];
    deck?: string[];
  } = {},
) {
  const pool = structuredClone([...SEA_DECK]);
  const take = (names: string[]) =>
    names.map((type) => {
      const index = pool.findIndex((c) => c.id === type || c.type === type);
      assert.ok(index >= 0, `Missing ${type}`);
      return pool.splice(index, 1)[0];
    });
  s.hands = Object.fromEntries(
    s.order.map((id) => [id, take(hands[id] ?? [])]),
  );
  s.played = Object.fromEntries(
    s.order.map((id) => [id, take(options.played?.[id] ?? [])]),
  );
  s.discards = [
    take(options.discards?.[0] ?? []),
    take(options.discards?.[1] ?? []),
  ];
  s.pendingDraw = [];
  s.crabPile = null;
  s.step = 'duos';
  s.turn = 'A';
  s.pausedAt = null;
  s.lastChance = null;
  s.protected = [];
  if (options.deck) {
    s.deck = take(options.deck);
    s.discards[0].unshift(...pool);
  } else s.deck = pool;
  assertConservation(s);
}
const cards = (type: SeaType, n: number) =>
  SEA_DECK.filter((c) => c.type === type).slice(0, n);
const seven = ['sailor', 'sailor', 'shell', 'shell'];

test('58 fixed unique base cards have verified type and colour totals, definitions and illustrations', () => {
  validateSeaDeck();
  assert.equal(SEA_DECK.length, 58);
  for (const [type, d] of Object.entries(SEA_TYPES))
    assert.equal(SEA_DECK.filter((c) => c.type === type).length, d.count);
  for (const [colour, d] of Object.entries(SEA_COLOURS))
    assert.equal(SEA_DECK.filter((c) => c.colour === colour).length, d.count);
  assert.deepEqual(
    cards('mermaid', 4).map((c) => c.colour),
    ['white', 'white', 'white', 'white'],
  );
  assert.throws(() => validateSeaDeck([...SEA_DECK.slice(1), SEA_DECK[1]]));
});
for (const [type, values] of Object.entries({
  shell: [0, 0, 2, 4, 6, 8, 10],
  octopus: [0, 0, 3, 6, 9, 12],
  penguin: [0, 1, 3, 5],
  sailor: [0, 0, 5],
}))
  test(`${type}: every collector set quantity scores once`, () =>
    values.forEach((value, n) =>
      assert.equal(scoreSeaCards(cards(type as SeaType, n)).total, value),
    ));
test('duos score odd/even unplayed cards, mixed shark/swimmer and played cards together', () => {
  for (const type of ['crab', 'boat', 'fish'] as const)
    for (let n = 0; n <= SEA_TYPES[type].count; n++)
      assert.equal(scoreSeaCards(cards(type, n)).total, Math.floor(n / 2));
  assert.equal(
    scoreSeaCards([...cards('shark', 5), ...cards('swimmer', 3)]).total,
    3,
  );
  assert.equal(seaPair(...(cards('shark', 2) as [SeaCard, SeaCard])), null);
  assert.equal(seaPair(...(cards('swimmer', 2) as [SeaCard, SeaCard])), null);
  const s = game();
  layout(s, { A: ['boat', 'boat'] }, { played: { A: ['boat', 'boat'] } });
  assert.equal(serializeForPlayer(s, 'A', NOW).players[0].score!.total, 2);
  assert.throws(() => scoreSeaCards([SEA_DECK[0], SEA_DECK[0]]), /twice/);
});
for (const [multiplier, type, quantity, expected] of [
  ['lighthouse', 'boat', 4, 6],
  ['shoal', 'fish', 3, 4],
  ['colony', 'penguin', 3, 11],
  ['captain', 'sailor', 2, 11],
] as const)
  test(`${multiplier}: matching cards in hand and public area contribute`, () => {
    assert.equal(
      scoreSeaCards([...cards(multiplier, 1), ...cards(type, quantity)]).total,
      expected,
    );
    assert.equal(scoreSeaCards(cards(multiplier, 1)).total, 0);
  });
test('mermaids score distinct largest colours, include white, and colour bonus is independent', () => {
  const yellow = SEA_DECK.filter((c) => c.colour === 'yellow').slice(0, 4),
    blue = SEA_DECK.filter((c) => c.colour === 'darkBlue').slice(0, 3);
  for (let n = 1; n <= 3; n++) {
    const score = scoreSeaCards([...yellow, ...blue, ...cards('mermaid', n)]);
    assert.equal(score.mermaids, [4, 7, 10][n - 1]);
    assert.equal(score.colourBonus, 4);
  }
  assert.equal(scoreSeaCards(cards('mermaid', 3)).mermaids, 3);
  assert.equal(scoreSeaCards([...yellow, ...blue]).colourBonus, 4);
  const tied = scoreSeaCards([
    ...yellow.slice(0, 2),
    ...blue.slice(0, 2),
    ...cards('mermaid', 2),
  ]);
  assert.equal(tied.mermaids, 4);
});
test('setup shuffles a conserved 58-card deck without dealing hands and uses official thresholds', () => {
  for (const [n, target] of [
    [2, 40],
    [3, 35],
    [4, 30],
  ]) {
    const s = game(n);
    assert.equal(s.deck.length, 56);
    assert.deepEqual(
      s.discards.map((p) => p.length),
      [1, 1],
    );
    assert.ok(Object.values(s.hands).every((h) => h.length === 0));
    assert.equal(s.target, target);
  }
  const one = game(),
    two = createState(
      '1234',
      player('A', true),
      'display',
      { startingPlayer: 'A' },
      NOW,
    );
  two.players.B = player('B');
  two.order.push('B');
  act(two, 'start', {}, 'A', () => 0);
  assert.notDeepEqual(one.deck, two.deck);
  assert.equal(checkedSeaSettings({}).turnSeconds, 0);
  assert.throws(() => checkedSeaSettings({ target: -1 }));
  assert.throws(() => checkedSeaSettings({ autoNext: 'true' }));
});
test('draw-two stays private, exact keep is resolved before mandatory empty-pile discard', () => {
  const s = game();
  layout(s, {}, { discards: [[], ['crab']] });
  s.step = 'acquire';
  act(s, 'draw');
  assert.equal(s.step, 'draw-choice');
  assert.equal(s.pendingDraw.length, 2);
  const keep = s.pendingDraw[0];
  const discard = s.pendingDraw[1];
  const spectator = serializeForPlayer(s, '$display', NOW),
    opponent = serializeForPlayer(s, 'B', NOW);
  assert.equal(spectator.drawn, null);
  assert.equal(opponent.drawn, null);
  assert.equal(opponent.players[0].score, null);
  act(s, 'keep', { cardId: keep.id });
  assert.equal(s.step, 'discard');
  assert.equal(s.hands.A[0].id, keep.id);
  assert.throws(() => act(s, 'discard', { pile: 1 }), /empty/);
  act(s, 'discard', { pile: 0 });
  assert.equal(s.discards[0].at(-1)!.id, discard.id);
  assert.equal(s.step, 'duos');
});
test('discard acquisitions never refill piles and draw sources cannot be changed after seeing cards', () => {
  const s = game();
  s.turn = 'A';
  act(s, 'take', { pile: 0 });
  assert.equal(s.discards[0].length, 0);
  assert.equal(s.deck.length, 56);
  assert.throws(() => act(s, 'take', { pile: 1 }), /Already/);
  act(s, 'end-turn');
  act(s, 'draw');
  assert.throws(() => act(s, 'take', { pile: 1 }), /Already/);
  assert.throws(() => act(s, 'end-turn'), /Complete/);
});
test('crab selects one pile privately, cannot switch, and preserves buried-card order', () => {
  const s = game(3);
  layout(
    s,
    { A: ['crab', 'crab'] },
    {
      discards: [
        ['shell', 'fish', 'boat'],
        ['penguin', 'octopus'],
      ],
    },
  );
  act(s, 'duo', { cardIds: s.hands.A.map((c) => c.id) });
  assert.equal(s.step, 'crab-pile');
  assert.equal(serializeForPlayer(s, 'A', NOW).crabCards, null);
  act(s, 'crab-pile', { pile: 0 });
  const before = [...s.discards[0]],
    target = before[1];
  assert.deepEqual(serializeForPlayer(s, 'A', NOW).crabCards, before);
  assert.equal(serializeForPlayer(s, 'B', NOW).crabCards, null);
  assert.equal(serializeForPlayer(s, '$display', NOW).crabCards, null);
  assert.throws(() => act(s, 'crab-pile', { pile: 1 }), /No crab/);
  act(s, 'crab-card', { cardId: target.id });
  assert.deepEqual(
    s.discards[0],
    before.filter((c) => c.id !== target.id),
  );
  assert.equal(s.hands.A[0].id, target.id);
  assert.ok(!JSON.stringify(s.events).includes(target.id));
});
test('fish draws one privately and new cards can immediately form another duo', () => {
  const s = game();
  layout(s, { A: ['fish', 'fish', 'crab'] }, { deck: ['crab', 'shell'] }); // top is shell; explicitly put crab on top
  s.deck.reverse();
  const crab = s.deck.at(-1)!;
  act(s, 'duo', {
    cardIds: s.hands.A.filter((c) => c.type === 'fish').map((c) => c.id),
  });
  assert.equal(s.hands.A.at(-1)!.id, crab.id);
  assert.equal(s.deck.length, 1);
  assert.equal(s.step, 'duos');
  assert.equal(serializeForPlayer(s, 'B', NOW).players[0].hand, null);
  act(s, 'duo', { cardIds: s.hands.A.map((c) => c.id) });
  assert.equal(s.step, 'crab-pile');
});
test('boats immediately start complete same-player turns, and chain without queued phantom turns', () => {
  const s = game();
  layout(
    s,
    { A: ['boat', 'boat', 'boat', 'boat'] },
    { discards: [['crab'], ['fish']] },
  );
  for (let n = 0; n < 2; n++) {
    act(s, 'duo', {
      cardIds: s.hands.A.filter((c) => c.type === 'boat')
        .slice(0, 2)
        .map((c) => c.id),
    });
    assert.equal(s.turn, 'A');
    assert.equal(s.step, 'acquire');
    assert.throws(() => act(s, 'stop'), /Cannot/);
    act(s, 'take', { pile: n === 0 ? 0 : 1 });
  }
});
test('boats during LAST CHANCE extend that player’s final turn before protection', () => {
  const s = game(3);
  layout(
    s,
    { A: seven, B: ['boat', 'boat'] },
    {
      discards: [
        ['crab', 'fish'],
        ['shell', 'penguin'],
      ],
    },
  );
  act(s, 'last-chance');
  act(s, 'take', { pile: 0 });
  act(s, 'duo', {
    cardIds: s.hands.B.filter((c) => c.type === 'boat').map((c) => c.id),
  });
  assert.equal(s.turn, 'B');
  assert.deepEqual(s.lastChance!.remaining, ['B', 'C']);
  assert.deepEqual(s.protected, ['A']);
  act(s, 'take', { pile: 1 });
  act(s, 'end-turn');
  assert.equal(s.turn, 'C');
  assert.deepEqual(s.protected, ['A', 'B']);
});
test('stealing uses server random choice, forbids protected/empty hands, and protects played cards', () => {
  const s = game(4);
  layout(
    s,
    { A: ['shark', 'swimmer'], B: ['shell', 'fish'], C: ['penguin'] },
    { played: { B: ['crab', 'crab'] } },
  );
  s.protected = ['C'];
  act(s, 'duo', { cardIds: s.hands.A.map((c) => c.id) });
  assert.equal(s.step, 'steal');
  assert.throws(() => act(s, 'steal', { playerId: 'C' }), /protected/);
  assert.throws(() => act(s, 'steal', { playerId: 'D' }), /empty/);
  const stolen = s.hands.B[1];
  act(s, 'steal', { playerId: 'B' }, 'A', (n) => n - 1);
  assert.equal(s.hands.A[0].id, stolen.id);
  assert.equal(s.played.B.length, 2);
  assert.ok(!JSON.stringify(s.events).includes(stolen.id));
  assert.equal(
    serializeForPlayer(s, 'A', NOW).privateNotice!.card.id,
    stolen.id,
  );
  assert.equal(serializeForPlayer(s, 'B', NOW).privateNotice!.kind, 'lost');
  assert.equal(serializeForPlayer(s, 'D', NOW).privateNotice, null);
  assert.equal(serializeForPlayer(s, '$display', NOW).privateNotice, null);
  assert.equal(serializeForPlayer(s, 'D', NOW).players[0].hand, null);
});
test('effects without eligible targets finish without deadlocks; fish can be played after exhaustion', () => {
  for (const type of ['crab', 'fish', 'shark'] as const) {
    const s = game();
    layout(s, { A: type === 'shark' ? ['shark', 'swimmer'] : [type, type] });
    if (type === 'fish') {
      s.discards[0].push(...s.deck);
      s.deck = [];
    }
    act(s, 'duo', { cardIds: s.hands.A.map((c) => c.id) });
    assert.equal(s.step, 'duos');
  }
});
test('7-point threshold excludes colour bonus; continuing at seven and STOP remain optional', () => {
  const s = game();
  layout(s, { A: ['sailor', 'sailor', 'shell'] });
  assert.throws(() => act(s, 'stop'), /7 card/);
  assert.throws(() => act(s, 'last-chance'), /7 card/);
  layout(s, { A: seven });
  assert.equal(scoreSeaCards(s.hands.A).total, 7);
  act(s, 'end-turn');
  assert.equal(s.turn, 'B');
  assert.equal(s.phase, 'PLAY');
  s.turn = 'A';
  s.step = 'duos';
  act(s, 'stop');
  assert.equal(s.result!.earned.A, 7);
  assert.equal(s.result!.reason, 'stop');
  assert.equal(s.totals.A, 7);
  assert.equal(s.result!.betWon, null);
});
for (const n of [2, 3, 4])
  test(`${n} players: LAST CHANCE sequences final turns, protects hands, favours caller ties and starts next round after caller`, () => {
    const s = game(n);
    layout(
      s,
      { A: seven, B: ['octopus', 'octopus', 'octopus'] },
      {
        discards: [
          ['crab', 'boat', 'fish'],
          ['penguin', 'shell'],
        ],
      },
    );
    act(s, 'last-chance');
    assert.equal(s.lastChance!.score, 7);
    assert.equal(serializeForPlayer(s, 'B', NOW).players[0].score!.total, 7);
    for (const id of s.order.slice(1)) {
      assert.equal(s.turn, id);
      act(s, 'take', { pile: s.discards[1].length ? 1 : 0 });
      assert.throws(() => act(s, 'stop'), /Cannot/);
      act(s, 'end-turn');
      assert.ok(s.protected.includes(id));
    }
    assert.equal(s.phase, 'RESULTS');
    assert.equal(s.result!.reason, 'last-chance');
    const r = s.result!;
    if (r.betWon) {
      assert.equal(r.earned.A, r.scores.A.total + r.scores.A.colourBonus);
      for (const id of s.order.slice(1))
        assert.equal(r.earned[id], r.scores[id].colourBonus);
    }
    act(s, 'next-round', {}, 'A');
    assert.equal(s.turn, 'B');
    assert.equal(s.deck.length, 56);
    assert.deepEqual(s.protected, []);
  });
test('failed LAST CHANCE awards card points to every opponent, even one below caller', () => {
  const s = game(3);
  layout(
    s,
    {
      A: seven,
      B: ['octopus', 'octopus', 'octopus', 'octopus'],
      C: ['penguin'],
    },
    { discards: [['crab', 'fish'], []] },
  );
  act(s, 'last-chance');
  for (const id of ['B', 'C']) {
    act(s, 'take', { pile: 0 }, id);
    act(s, 'end-turn', {}, id);
  }
  const r = s.result!;
  assert.equal(r.betWon, false);
  assert.equal(r.earned.A, r.scores.A.colourBonus);
  assert.equal(r.earned.B, r.scores.B.total);
  assert.equal(r.earned.C, r.scores.C.total);
});
test('equal ordinary scores win the LAST CHANCE bet regardless of opponents’ colour bonus', () => {
  const s = game();
  layout(
    s,
    { A: seven, B: ['octopus', 'octopus', 'octopus', 'penguin'] },
    { discards: [['shark'], []] },
  );
  act(s, 'last-chance');
  act(s, 'take', { pile: 0 });
  act(s, 'end-turn');
  assert.equal(s.result!.scores.B.total, 7);
  assert.equal(s.result!.betWon, true);
});
for (const via of ['draw', 'fish', 'boat', 'final-turn', 'last-chance'])
  test(`exhaustion: ${via} does not score, reshuffle, or advance prematurely`, () => {
    const s = game();
    layout(
      s,
      { A: [...seven, 'fish', 'fish', 'boat', 'boat'] },
      { deck: ['crab', 'shell'] },
    );
    if (via === 'draw') {
      s.step = 'acquire';
      act(s, 'draw');
      assert.equal(s.phase, 'PLAY');
      act(s, 'keep', { cardId: s.pendingDraw[0].id });
      act(s, 'discard', { pile: 1 });
      assert.equal(s.phase, 'PLAY');
      act(s, 'end-turn');
    }
    if (via === 'fish') {
      s.discards[0].push(s.deck.shift()!);
      act(s, 'duo', {
        cardIds: s.hands.A.filter((c) => c.type === 'fish').map((c) => c.id),
      });
      assert.equal(s.phase, 'PLAY');
      act(s, 'end-turn');
    }
    if (via === 'boat') {
      s.discards[0].push(...s.deck);
      s.deck = [];
      act(s, 'duo', {
        cardIds: s.hands.A.filter((c) => c.type === 'boat').map((c) => c.id),
      });
    }
    if (via === 'last-chance') {
      s.discards[0].push(...s.deck);
      s.deck = [];
      act(s, 'last-chance');
    }
    if (via === 'final-turn') {
      act(s, 'last-chance');
      act(s, 'draw');
      act(s, 'keep', { cardId: s.pendingDraw[0].id });
      act(s, 'discard', { pile: 1 });
      act(s, 'end-turn');
    }
    assert.equal(s.result!.reason, 'exhausted');
    assert.ok(Object.values(s.result!.earned).every((v) => v === 0));
    assert.ok(Object.values(s.totals).every((v) => v === 0));
  });
test('one-card draw keeps the last card with no invented discard; STOP may score before end-of-turn exhaustion', () => {
  const s = game();
  layout(s, { A: seven }, { deck: ['penguin'] });
  s.step = 'acquire';
  act(s, 'draw');
  assert.equal(s.pendingDraw.length, 0);
  assert.equal(s.step, 'duos');
  assert.equal(s.phase, 'PLAY');
  act(s, 'stop');
  assert.equal(s.result!.reason, 'stop');
  assert.equal(s.totals.A, 8);
});
for (const via of ['draw', 'fish', 'crab', 'steal', 'take'])
  test(`four-mermaid victory from ${via} overrides score, exhaustion and LAST CHANCE`, () => {
    const s = game(3);
    layout(
      s,
      {
        A: [
          'mermaid',
          'mermaid',
          'mermaid',
          ...(via === 'fish'
            ? ['fish', 'fish']
            : via === 'crab'
              ? ['crab', 'crab']
              : via === 'steal'
                ? ['shark', 'swimmer']
                : []),
        ],
        B: via === 'steal' ? ['mermaid'] : [],
      },
      {
        discards:
          via === 'crab' || via === 'take' ? [['mermaid'], []] : [[], []],
        deck:
          via === 'fish' || via === 'draw'
            ? ['mermaid', ...(via === 'draw' ? ['shell'] : [])]
            : undefined,
      },
    );
    s.lastChance = { caller: 'C', score: 7, remaining: ['A', 'B'] };
    s.protected = ['C'];
    if (via === 'draw') {
      s.step = 'acquire';
      act(s, 'draw');
      act(s, 'keep', {
        cardId: s.pendingDraw.find((c) => c.type === 'mermaid')!.id,
      });
      assert.equal(s.phase, 'PLAY');
      act(s, 'discard', { pile: 1 });
    }
    if (via === 'fish') {
      act(s, 'duo', {
        cardIds: s.hands.A.filter((c) => c.type === 'fish').map((c) => c.id),
      });
    }
    if (via === 'crab') {
      act(s, 'duo', {
        cardIds: s.hands.A.filter((c) => c.type === 'crab').map((c) => c.id),
      });
      act(s, 'crab-pile', { pile: 0 });
      act(s, 'crab-card', { cardId: s.discards[0][0].id });
    }
    if (via === 'steal') {
      act(s, 'duo', {
        cardIds: s.hands.A.filter((c) => c.type !== 'mermaid').map((c) => c.id),
      });
      act(s, 'steal', { playerId: 'B' });
    }
    if (via === 'take') {
      s.step = 'acquire';
      act(s, 'take', { pile: 0 });
    }
    assert.equal(s.phase, 'COMPLETED');
    assert.equal(s.victory, 'mermaids');
    assert.deepEqual(s.winners, ['A']);
    assert.equal(s.played.A.filter((c) => c.type === 'mermaid').length, 4);
  });
test('score victory uses highest cumulative total, then final earned points, then shared victory', () => {
  const s = game();
  layout(s, { A: seven, B: ['octopus', 'octopus', 'octopus'] });
  s.totals = { A: 33, B: 36 };
  act(s, 'stop');
  assert.equal(s.totals.A, 40);
  assert.equal(s.totals.B, 42);
  assert.deepEqual(s.winners, ['B']);
  const tie = game();
  layout(tie, { A: seven, B: ['octopus', 'octopus', 'octopus'] });
  tie.totals = { A: 33, B: 34 };
  act(tie, 'stop');
  assert.deepEqual(tie.winners, ['A']);
  const shared = game();
  layout(shared, { A: ['penguin'], B: ['penguin'] }, { played: { A: seven } });
  shared.totals = { A: 32, B: 39 };
  act(shared, 'stop');
  assert.deepEqual(shared.winners, ['A']); // same total, A earns more
  const equal = game(2, { fixedRounds: 1 });
  layout(equal, { A: seven, B: ['octopus', 'octopus', 'octopus', 'penguin'] });
  act(equal, 'stop');
  assert.deepEqual(equal.winners, ['A', 'B']);
});
test('duplicates are idempotent, changed-ID contents and stale/foreign actions are rejected', () => {
  const s = game(),
    a = action(s, 'draw');
  applyAction(s, 'A', a, NOW);
  const before = structuredClone(s);
  assert.equal(applyAction(s, 'A', a, NOW), false);
  assert.deepEqual(s, before);
  assert.throws(
    () => applyAction(s, 'A', { ...a, type: 'take' }, NOW),
    /ID already/,
  );
  assert.throws(
    () => applyAction(s, 'B', { ...action(s, 'draw') }, NOW),
    /not your turn/,
  );
  assert.throws(
    () =>
      applyAction(
        s,
        'A',
        { ...action(s, 'keep'), revision: s.revision - 1 },
        NOW,
      ),
    /State changed/,
  );
  assert.throws(
    () => applyAction(s, '$display', action(s, 'end'), NOW),
    /Unknown player/,
  );
  assert.throws(() => applyAction(s, 'B', action(s, 'end'), NOW), /Host only/);
});
test('pause, disconnect, timers, added time and restart preserve private pending actions and previous totals', () => {
  const s = game(2, { turnSeconds: 10 });
  act(s, 'draw');
  const pending = structuredClone(s.pendingDraw);
  setPresence(s, 'A', false, NOW + 500);
  assert.notEqual(s.pausedAt, null);
  assert.deepEqual(s.pendingDraw, pending);
  act(s, 'add-time', {}, 'A');
  act(s, 'resume', {}, 'A');
  assert.ok(s.deadline! > NOW);
  assert.deepEqual(s.pendingDraw, pending);
  assert.equal(expireState(s, s.deadline!), true);
  assert.notEqual(s.pausedAt, null);
  assert.deepEqual(s.pendingDraw, pending);
  assert.equal(s.step, 'draw-choice');
  s.totals.A = 9;
  act(s, 'restart-round', {}, 'A');
  assert.equal(s.totals.A, 9);
  assert.equal(s.round, 1);
  assert.equal(s.deck.length, 56);
  assert.equal(s.pendingDraw.length, 0);
  assert.equal(nextDeadline(s), s.deadline);
  assert.throws(() => act(s, 'remove', { playerId: 'B' }, 'A'), /locked/);
});
test('host and display projections omit hidden hands, buried discards, deck order, randomness and private scores', () => {
  const s = game(3);
  layout(
    s,
    { A: ['crab', 'crab'], B: ['mermaid', 'sailor'], C: ['shark', 'fish'] },
    { discards: [['octopus', 'shell'], ['penguin']] },
  );
  for (const id of ['A', 'B', 'C', '$display']) {
    const v = serializeForPlayer(s, id, NOW);
    const text = JSON.stringify(v);
    for (const other of s.order.filter((p) => p !== id))
      for (const card of s.hands[other]) assert.ok(!text.includes(card.id));
    assert.ok(!text.includes(s.deck[0].id));
    assert.ok(!text.includes(s.discards[0][0].id));
    assert.ok(!('deck' in v));
    assert.ok(!('rng' in v));
    assert.equal(
      v.players.find((p) => p.playerId === 'B')!.score,
      id === 'B' ? v.players[1].score : null,
    );
  }
});
test('randomized complete 2–4-player games conserve every card after every action', () => {
  const effects = new Set<string>();
  let transitions = 0;
  for (let seed = 1; seed <= 60; seed++) {
    let rng = seed;
    const random = (n: number) => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return rng % n;
    };
    const s = game(2 + (seed % 3), { fixedRounds: 3 });
    for (let moves = 0; s.phase !== 'COMPLETED' && moves < 3000; moves++) {
      const id = s.turn ?? 'A',
        own = s.hands[id] ?? [];
      if (s.phase === 'RESULTS') act(s, 'next-round', {}, 'A', random);
      else if (s.step === 'acquire') {
        const available = s.discards
          .map((p, i) => (p.length ? i : -1))
          .filter((i) => i >= 0);
        if (available.length && random(4) === 0)
          act(
            s,
            'take',
            { pile: available[random(available.length)] },
            id,
            random,
          );
        else act(s, 'draw', {}, id, random);
      } else if (s.step === 'draw-choice')
        act(s, 'keep', { cardId: s.pendingDraw[random(2)].id }, id, random);
      else if (s.step === 'discard') {
        const empty = s.discards
          .map((p, i) => (p.length ? -1 : i))
          .filter((i) => i >= 0);
        act(
          s,
          'discard',
          { pile: empty.length ? empty[random(empty.length)] : random(2) },
          id,
          random,
        );
      } else if (s.step === 'crab-pile') {
        const eligible = s.discards
          .map((p, i) => (p.length ? i : -1))
          .filter((i) => i >= 0);
        act(
          s,
          'crab-pile',
          { pile: eligible[random(eligible.length)] },
          id,
          random,
        );
      } else if (s.step === 'crab-card')
        act(
          s,
          'crab-card',
          {
            cardId:
              s.discards[s.crabPile!][random(s.discards[s.crabPile!].length)]
                .id,
          },
          id,
          random,
        );
      else if (s.step === 'steal') {
        const eligible = s.order.filter(
          (p) => p !== id && !s.protected.includes(p) && s.hands[p].length,
        );
        act(
          s,
          'steal',
          { playerId: eligible[random(eligible.length)] },
          id,
          random,
        );
      } else {
        const pairs = seaPairs(own);
        if (pairs.length && random(3) !== 0) {
          const pair = pairs[random(pairs.length)];
          effects.add(seaPair(...pair)!);
          act(s, 'duo', { cardIds: pair.map((c) => c.id) }, id, random);
        } else if (
          scoreSeaCards([...own, ...s.played[id]]).total >= 7 &&
          !s.lastChance &&
          random(3) !== 0
        )
          act(s, random(2) ? 'stop' : 'last-chance', {}, id, random);
        else act(s, 'end-turn', {}, id, random);
      }
      transitions++;
      const publicView = serializeForPlayer(s, '$display', NOW);
      if (s.phase === 'PLAY')
        for (const p of publicView.players)
          if (!p.protected) {
            assert.equal(p.hand, null);
            assert.equal(p.score, null);
          }
    }
    assert.equal(s.phase, 'COMPLETED', `seed ${seed} must finish`);
    assert.ok(s.winners.length);
  }
  assert.ok(transitions > 10000);
  assert.deepEqual([...effects].sort(), ['boat', 'crab', 'fish', 'steal']);
});

async function read(room: GameDurableObject, token: string): Promise<SeaView> {
  const r = await room.fetch(roomRequest('1234', 'state', token));
  assert.equal(r.status, 200);
  return r.json();
}
test('real dispatcher: secure admission, private restoration, read-only display, concurrent duplicate draws and atomic write recovery', async () => {
  const h = new DurableHarness(),
    room = new GameDurableObject(h.ctx, h.env);
  const response = await room.fetch(
    createRequest('sea-salt-paper', { startingPlayer: null }),
  );
  assert.equal(response.status, 200);
  const host = (await response.json()) as {
    playerId: string;
    playerToken: string;
  };
  const join = await room.fetch(
    roomRequest('1234', 'join', undefined, { nickname: 'Friend' }),
  );
  assert.equal(join.status, 200);
  const guest = (await join.json()) as typeof host;
  assert.equal(
    (
      await room.fetch(
        roomRequest('1234', 'join', undefined, { nickname: 'Friend' }),
      )
    ).status,
    400,
  );
  let v = await read(room, host.playerToken);
  const send = (
    view: SeaView,
    type: string,
    payload: Record<string, unknown> = {},
    token = host.playerToken,
    id = crypto.randomUUID(),
  ) =>
    room.fetch(
      roomRequest('1234', 'action', token, {
        id,
        type,
        payload,
        generation: view.generation,
        revision: view.revision,
        round: view.round,
      }),
    );
  assert.equal(
    (await send(v, 'settings', { settings: { startingPlayer: host.playerId } }))
      .status,
    200,
  );
  v = await read(room, host.playerToken);
  assert.equal((await send(v, 'start')).status, 200);
  v = await read(room, host.playerToken);
  const id = crypto.randomUUID();
  const results = await Promise.all([
    send(v, 'draw', {}, host.playerToken, id),
    send(v, 'draw', {}, host.playerToken, id),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 200],
  );
  v = await read(room, host.playerToken);
  assert.equal(v.drawn!.length, 2);
  assert.equal(v.deckCount, 54);
  assert.equal((await read(room, guest.playerToken)).drawn, null);
  assert.equal(
    (await room.fetch(roomRequest('1234', 'state', 'forged'))).status,
    401,
  );
  const stored = h.snapshot()['sea-salt-paper'] as SeaState;
  assert.equal((await send(v, 'end', {}, stored.displayToken)).status, 403);
  assert.equal((await read(room, stored.displayToken)).drawn, null);
  const restored = new GameDurableObject(h.ctx, h.env),
    rv = await read(restored, host.playerToken);
  assert.deepEqual(rv.drawn, v.drawn);
  assert.equal(rv.paused, true);
  const resume = {
    id: crypto.randomUUID(),
    type: 'resume',
    generation: rv.generation,
    revision: rv.revision,
    round: rv.round,
  };
  assert.equal(
    (
      await restored.fetch(
        roomRequest('1234', 'action', host.playerToken, resume),
      )
    ).status,
    200,
  );
  const live = await read(restored, host.playerToken),
    keep = {
      id: crypto.randomUUID(),
      type: 'keep',
      payload: { cardId: live.drawn![0].id },
      generation: live.generation,
      revision: live.revision,
      round: live.round,
    };
  const before = h.snapshot();
  h.failNext = 'put';
  assert.equal(
    (
      await restored.fetch(
        roomRequest('1234', 'action', host.playerToken, keep),
      )
    ).status,
    503,
  );
  assert.deepEqual(h.snapshot(), before);
  const again = await read(restored, host.playerToken);
  assert.deepEqual(again.drawn, live.drawn);
  assert.equal(again.paused, true);
  assert.equal(
    (
      await restored.fetch(
        roomRequest('1234', 'action', host.playerToken, {
          ...resume,
          id: crypto.randomUUID(),
          revision: again.revision,
        }),
      )
    ).status,
    200,
  );
  const latest = await read(restored, host.playerToken);
  assert.equal(
    (
      await restored.fetch(
        roomRequest('1234', 'action', host.playerToken, {
          ...keep,
          revision: latest.revision,
        }),
      )
    ).status,
    200,
  );
  assert.equal((await read(restored, host.playerToken)).step, 'discard');
  assertConservation(h.snapshot()['sea-salt-paper'] as SeaState);
});

test('scoring retries never award a round twice and automatic next rounds retain the proper starting seat', () => {
  const s = game(2, { autoNext: true });
  layout(s, { A: seven });
  const stop = act(s, 'stop');
  const total = s.totals.A;
  assert.equal(applyAction(s, 'A', stop, NOW), false);
  assert.equal(s.totals.A, total);
  assert.equal(s.history.length, 1);
  assert.equal(expireState(s, s.nextRoundAt!), true);
  assert.equal(s.round, 2);
  assert.equal(s.turn, 'B');
  assert.equal(s.totals.A, total);
  assert.equal(s.history.length, 1);
  assertConservation(s);
});

test('long matches atomically chunk histories and receipts below the DO value limit, and recover after failure', async (t) => {
  t.mock.method(Date, 'now', () => NOW);
  const s = game();
  layout(s, { A: seven });
  act(s, 'stop');
  s.players.A.nickname = '海🐚船紙波海🐚船紙波';
  s.history = Array.from({ length: 200 }, (_, i) => ({
    ...structuredClone(s.result!),
    round: i + 1,
  }));
  s.round = 200;
  s.result = s.history.at(-1)!;
  s.expiresAt = NOW + 3600_000;
  const h = new DurableHarness({ 'sea-salt-paper': s }),
    room = new GameDurableObject(h.ctx, h.env),
    before = await read(room, 'token-A');
  const cmd = {
    id: 'long-next-round',
    type: 'next-round',
    generation: before.generation,
    revision: before.revision,
    round: before.round,
  };
  h.failNext = 'setAlarm';
  const snapshot = h.snapshot();
  assert.equal(
    (await room.fetch(roomRequest('1234', 'action', 'token-A', cmd))).status,
    503,
  );
  assert.deepEqual(h.snapshot(), snapshot);
  assert.equal(
    (await room.fetch(roomRequest('1234', 'action', 'token-A', cmd))).status,
    200,
  );
  const saved = h.snapshot();
  assert.equal(
    (saved['sea-salt-paper'] as { format: string }).format,
    'sea-chunks-v1',
  );
  for (const [key, value] of Object.entries(saved))
    assert.ok(
      new TextEncoder().encode(JSON.stringify(value)).length < 128000,
      key,
    );
  const restored = new GameDurableObject(h.ctx, h.env),
    v = await read(restored, 'token-A');
  assert.equal(v.round, 201);
  assert.equal(v.history.length, 200);
  assert.equal(v.players[0].nickname, s.players.A.nickname);
  assert.equal(v.players[0].total, 7);
  assert.equal(
    (await restored.fetch(roomRequest('1234', 'action', 'token-A', cmd)))
      .status,
    200,
  );
  assert.deepEqual(h.snapshot(), saved);
});
