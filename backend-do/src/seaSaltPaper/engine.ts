import {
  SEA_DECK,
  checkedSeaSettings,
  scoreSeaCards,
  seaPair,
  type SeaAction,
  type SeaCard,
  type SeaEvent,
  type SeaPhase,
  type SeaResult,
  type SeaSettings,
  type SeaStep,
  type SeaView,
} from '../../../shared/seaSaltPaper.js';

export class GameError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
function need(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw new GameError(message, status);
}
export interface StoredPlayer {
  playerId: string;
  nickname: string;
  token: string;
  role: 'HOST' | 'PLAYER';
  connected: boolean;
  disconnectedAt: number | null;
}
export interface SeaState {
  gameId: string;
  version: number;
  revision: number;
  generation: number;
  phase: SeaPhase;
  step: SeaStep;
  players: Record<string, StoredPlayer>;
  order: string[];
  displayToken: string;
  settings: SeaSettings;
  deck: SeaCard[];
  discards: [SeaCard[], SeaCard[]];
  hands: Record<string, SeaCard[]>;
  played: Record<string, SeaCard[]>;
  pendingDraw: SeaCard[];
  crabPile: number | null;
  protected: string[];
  totals: Record<string, number>;
  round: number;
  target: number;
  turn: string | null;
  starter: string | null;
  previousEnder: string | null;
  lastChance: { caller: string; score: number; remaining: string[] } | null;
  pausedAt: number | null;
  deadline: number | null;
  timerRemaining: number | null;
  nextRoundAt: number | null;
  result: SeaResult | null;
  history: SeaResult[];
  winners: string[];
  victory: 'score' | 'mermaids' | null;
  endedReason: string | null;
  events: SeaEvent[];
  eventSequence: number;
  expiresAt: number;
  processed: { id: string; actor: string; fingerprint: string }[];
  privateNotices: Record<
    string,
    { event: number; kind: 'received' | 'lost'; card: SeaCard }
  >;
}
/** Unbiased secret randomness. No seed is persisted or exposed to any viewer. */
export function randomIndex(size: number): number {
  need(Number.isInteger(size) && size > 0, 'Invalid random range');
  const limit = Math.floor(4294967296 / size) * size;
  let value: number;
  do {
    value = crypto.getRandomValues(new Uint32Array(1))[0];
  } while (value >= limit);
  return value % size;
}
type Random = (size: number) => number;
function shuffle<T>(values: T[], random: Random) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
}
function event(
  s: SeaState,
  type: string,
  actor: string | null,
  target?: string,
) {
  s.events.push({
    id: ++s.eventSequence,
    type,
    actor,
    ...(target ? { target } : {}),
  });
  s.events = s.events.slice(-48);
}
export function createState(
  gameId: string,
  host: StoredPlayer,
  displayToken: string,
  raw: unknown = {},
  now = Date.now(),
): SeaState {
  return {
    gameId,
    players: { [host.playerId]: host },
    order: [host.playerId],
    displayToken,
    settings: checkedSeaSettings(raw),
    version: 1,
    revision: 0,
    generation: 1,
    phase: 'LOBBY',
    step: 'acquire',
    deck: structuredClone([...SEA_DECK]),
    discards: [[], []],
    hands: {},
    played: {},
    pendingDraw: [],
    crabPile: null,
    protected: [],
    totals: {},
    round: 0,
    target: 0,
    turn: null,
    starter: null,
    previousEnder: null,
    lastChance: null,
    pausedAt: null,
    deadline: null,
    timerRemaining: null,
    nextRoundAt: null,
    result: null,
    history: [],
    winners: [],
    victory: null,
    endedReason: null,
    events: [],
    eventSequence: 0,
    expiresAt: now + 30 * 60_000,
    processed: [],
    privateNotices: {},
  };
}
export function assertConservation(s: SeaState): void {
  const cards = [
    ...s.deck,
    ...s.discards.flat(),
    ...Object.values(s.hands).flat(),
    ...Object.values(s.played).flat(),
    ...s.pendingDraw,
  ];
  need(
    cards.length === 58 && new Set(cards.map((c) => c.id)).size === 58,
    'Card conservation failed',
    500,
  );
  const catalog = new Map(SEA_DECK.map((c) => [c.id, c]));
  for (const c of cards) {
    const d = catalog.get(c.id);
    need(
      d &&
        d.type === c.type &&
        d.colour === c.colour &&
        d.illustration === c.illustration &&
        c.expansion === 'base',
      'Invalid card instance',
      500,
    );
  }
}
function nextPlayer(s: SeaState, id: string) {
  return s.order[(s.order.indexOf(id) + 1) % s.order.length];
}
const score = (s: SeaState, id: string) =>
  scoreSeaCards([...(s.hands[id] ?? []), ...(s.played[id] ?? [])]);
function setTimer(s: SeaState, now: number) {
  s.deadline = s.settings.turnSeconds
    ? now + s.settings.turnSeconds * 1000
    : null;
  s.timerRemaining = null;
}
function newRound(s: SeaState, now: number, random: Random, restart = false) {
  if (!restart) s.round++;
  s.deck = structuredClone([...SEA_DECK]);
  shuffle(s.deck, random);
  s.discards = [[s.deck.pop()!], [s.deck.pop()!]];
  s.hands = Object.fromEntries(s.order.map((id) => [id, []]));
  s.played = Object.fromEntries(s.order.map((id) => [id, []]));
  const first = restart
    ? s.starter
    : s.previousEnder
      ? nextPlayer(s, s.previousEnder)
      : (s.settings.startingPlayer ?? s.order[random(s.order.length)]);
  need(first && s.players[first], 'Choose an active starting player');
  s.starter = first;
  s.turn = first;
  s.phase = 'PLAY';
  s.step = 'acquire';
  s.pendingDraw = [];
  s.crabPile = null;
  s.protected = [];
  s.lastChance = null;
  s.pausedAt = null;
  s.nextRoundAt = null;
  s.result = null;
  s.winners = [];
  s.victory = null;
  s.privateNotices = {};
  setTimer(s, now);
  event(s, restart ? 'restart-round' : 'round', first);
}
function resolve(
  s: SeaState,
  reason: SeaResult['reason'],
  caller: string,
  now: number,
) {
  need(s.phase === 'PLAY', 'Round already resolved', 409);
  const scores = Object.fromEntries(s.order.map((id) => [id, score(s, id)]));
  const betWon =
    reason === 'last-chance'
      ? s.order.every((id) => scores[caller].total >= scores[id].total)
      : null;
  const earned = Object.fromEntries(
    s.order.map((id) => [
      id,
      reason === 'exhausted' || reason === 'mermaids'
        ? 0
        : reason === 'stop'
          ? scores[id].total
          : id === caller
            ? betWon
              ? scores[id].total + scores[id].colourBonus
              : scores[id].colourBonus
            : betWon
              ? scores[id].colourBonus
              : scores[id].total,
    ]),
  );
  for (const id of s.order) s.totals[id] = (s.totals[id] ?? 0) + earned[id];
  s.result = {
    round: s.round,
    reason,
    caller,
    betWon,
    scores,
    earned,
    totals: { ...s.totals },
  };
  s.history.push(s.result);
  s.history = s.history.slice(-200);
  s.previousEnder = caller;
  s.protected = [...s.order];
  s.phase = 'RESULTS';
  s.turn = null;
  s.deadline = null;
  s.timerRemaining = null;
  s.pausedAt = null;
  s.nextRoundAt = s.settings.autoNext ? now + 15_000 : null;
  if (reason === 'mermaids') {
    s.winners = [caller];
    s.victory = 'mermaids';
  } else if (
    s.order.some((id) => s.totals[id] >= s.target) ||
    (s.settings.fixedRounds > 0 && s.round >= s.settings.fixedRounds)
  ) {
    const best = Math.max(...s.order.map((id) => s.totals[id]));
    const tied = s.order.filter((id) => s.totals[id] === best);
    const lastBest = Math.max(...tied.map((id) => earned[id]));
    s.winners = tied.filter((id) => earned[id] === lastBest);
    s.victory = 'score';
  }
  if (s.winners.length) {
    s.phase = 'COMPLETED';
    s.nextRoundAt = null;
  }
  event(
    s,
    reason === 'last-chance' ? (betWon ? 'bet-won' : 'bet-lost') : reason,
    caller,
  );
}
/** Automatic reveal is performed only after a complete acquisition/effect, never halfway through a draw. */
function mermaidWin(s: SeaState, id: string, now: number) {
  if (s.hands[id].filter((c) => c.type === 'mermaid').length !== 4)
    return false;
  s.played[id].push(...s.hands[id].filter((c) => c.type === 'mermaid'));
  s.hands[id] = s.hands[id].filter((c) => c.type !== 'mermaid');
  resolve(s, 'mermaids', id, now);
  return true;
}
function endTurn(s: SeaState, id: string, now: number, boat = false) {
  // STOP can have resolved earlier in stage three. Otherwise exhaustion precedes extra/final turns.
  if (!s.deck.length) {
    resolve(s, 'exhausted', id, now);
    return;
  }
  if (boat) {
    s.step = 'acquire';
    setTimer(s, now);
    event(s, 'boat', id);
    return;
  }
  if (s.lastChance) {
    s.protected.push(id);
    s.lastChance.remaining = s.lastChance.remaining.filter((p) => p !== id);
    event(s, 'reveal', id);
    if (!s.lastChance.remaining.length) {
      resolve(s, 'last-chance', s.lastChance.caller, now);
      return;
    }
    s.turn = s.lastChance.remaining[0];
  } else s.turn = nextPlayer(s, id);
  s.step = 'acquire';
  setTimer(s, now);
}
function pause(s: SeaState, now: number) {
  if (s.pausedAt !== null) return;
  s.timerRemaining = s.deadline === null ? null : Math.max(0, s.deadline - now);
  s.deadline = null;
  s.pausedAt = now;
}
/** Losing the active connection never makes a strategic choice. Reconnection preserves pending work. */
export function setPresence(
  s: SeaState,
  id: string,
  connected: boolean,
  now = Date.now(),
) {
  const p = s.players[id];
  if (!p) return;
  p.connected = connected;
  p.disconnectedAt = connected ? null : now;
  if (!connected && s.phase === 'PLAY' && s.turn === id) pause(s, now);
  s.version++;
}
export function applyAction(
  s: SeaState,
  actor: string,
  action: SeaAction,
  now = Date.now(),
  random: Random = randomIndex,
): boolean {
  need(s.players[actor], 'Unknown player', 401);
  need(
    action &&
      typeof action === 'object' &&
      typeof action.id === 'string' &&
      action.id.length > 0 &&
      action.id.length <= 100 &&
      typeof action.type === 'string',
    'Invalid action',
  );
  const fingerprint = JSON.stringify(action),
    previous = s.processed.find((a) => a.id === action.id && a.actor === actor);
  if (previous) {
    need(previous.fingerprint === fingerprint, 'Action ID already used', 409);
    return false;
  }
  need(
    action.generation === s.generation &&
      action.revision === s.revision &&
      action.round === s.round,
    'State changed. Please try again.',
    409,
  );
  const p = action.payload ?? {};
  need(p && typeof p === 'object' && !Array.isArray(p), 'Invalid payload');
  const host = () => need(s.players[actor].role === 'HOST', 'Host only', 403);
  const lobby = () =>
    need(
      s.phase === 'LOBBY',
      'Player count and rules are locked during play',
      409,
    );
  switch (action.type) {
    case 'settings':
      host();
      lobby();
      s.settings = checkedSeaSettings(p.settings);
      break;
    case 'reorder': {
      host();
      lobby();
      need(
        Array.isArray(p.order) &&
          p.order.length === s.order.length &&
          new Set(p.order).size === s.order.length &&
          p.order.every((id) => typeof id === 'string' && s.order.includes(id)),
        'Invalid seat order',
      );
      s.order = [...p.order] as string[];
      break;
    }
    case 'randomize':
      host();
      lobby();
      shuffle(s.order, random);
      break;
    case 'remove': {
      host();
      lobby();
      const id = String(p.playerId);
      need(s.players[id] && s.players[id].role !== 'HOST', 'Invalid player');
      delete s.players[id];
      s.order = s.order.filter((v) => v !== id);
      if (s.settings.startingPlayer === id) s.settings.startingPlayer = null;
      break;
    }
    case 'start': {
      host();
      lobby();
      need(
        s.order.length >= 2 && s.order.length <= 4,
        'Two to four players are required',
      );
      s.totals = Object.fromEntries(s.order.map((id) => [id, 0]));
      s.target = s.settings.target || { 2: 40, 3: 35, 4: 30 }[s.order.length]!;
      s.history = [];
      s.previousEnder = null;
      s.round = 0;
      s.endedReason = null;
      newRound(s, now, random);
      break;
    }
    case 'next-round':
      host();
      need(s.phase === 'RESULTS', 'Wait for the round result');
      need(s.pausedAt === null, 'Game paused');
      newRound(s, now, random);
      break;
    case 'restart-round':
      host();
      need(s.phase === 'PLAY', 'No active round');
      newRound(s, now, random, true);
      break;
    case 'lobby': {
      host();
      need(s.phase !== 'LOBBY', 'Already in lobby');
      s.generation++;
      s.phase = 'LOBBY';
      s.step = 'acquire';
      s.deck = structuredClone([...SEA_DECK]);
      s.discards = [[], []];
      s.hands = {};
      s.played = {};
      s.pendingDraw = [];
      s.crabPile = null;
      s.protected = [];
      s.lastChance = null;
      s.turn = null;
      s.round = 0;
      s.totals = {};
      s.result = null;
      s.history = [];
      s.winners = [];
      s.victory = null;
      s.deadline = null;
      s.pausedAt = null;
      s.nextRoundAt = null;
      s.endedReason = null;
      s.privateNotices = {};
      event(s, 'lobby', actor);
      break;
    }
    case 'end':
      host();
      s.phase = 'COMPLETED';
      s.turn = null;
      s.deadline = null;
      s.nextRoundAt = null;
      s.endedReason = 'host';
      event(s, 'end', actor);
      break;
    case 'pause':
      host();
      need(s.phase === 'PLAY', 'No active turn');
      pause(s, now);
      break;
    case 'resume': {
      need(
        s.players[actor].role === 'HOST' || actor === s.turn,
        'Only host or active player can resume',
        403,
      );
      need(s.phase === 'PLAY' && s.pausedAt !== null, 'Game is not paused');
      s.pausedAt = null;
      s.deadline =
        s.timerRemaining === null
          ? null
          : now + Math.max(1000, s.timerRemaining);
      s.timerRemaining = null;
      break;
    }
    case 'add-time':
      host();
      need(s.phase === 'PLAY' && s.settings.turnSeconds > 0, 'No active timer');
      if (s.pausedAt !== null)
        s.timerRemaining = (s.timerRemaining ?? 0) + 30_000;
      else s.deadline = (s.deadline ?? now) + 30_000;
      break;
    default: {
      need(s.phase === 'PLAY' && s.turn === actor, 'It is not your turn', 409);
      need(s.pausedAt === null, 'Game paused');
      switch (action.type) {
        case 'draw': {
          need(s.step === 'acquire' && s.deck.length, 'Cannot draw now');
          s.pendingDraw = s.deck.splice(Math.max(0, s.deck.length - 2));
          if (s.pendingDraw.length === 1) {
            s.hands[actor].push(s.pendingDraw.pop()!);
            s.step = 'duos';
            mermaidWin(s, actor, now);
          } else s.step = 'draw-choice';
          event(s, 'draw', actor);
          break;
        }
        case 'keep': {
          need(s.step === 'draw-choice', 'No draw choice');
          const i = s.pendingDraw.findIndex((c) => c.id === p.cardId);
          need(i >= 0, 'Choose a drawn card');
          s.hands[actor].push(...s.pendingDraw.splice(i, 1));
          s.step = 'discard';
          break;
        }
        case 'discard': {
          need(s.step === 'discard', 'No card to discard');
          const i = p.pile;
          need(i === 0 || i === 1, 'Choose a discard pile');
          need(
            !s.discards.some((pile) => !pile.length) || !s.discards[i].length,
            'Use the empty discard pile',
          );
          s.discards[i].push(s.pendingDraw.pop()!);
          s.step = 'duos';
          event(s, 'discard', actor);
          mermaidWin(s, actor, now);
          break;
        }
        case 'take': {
          need(s.step === 'acquire', 'Already acquired a card');
          const i = p.pile;
          need(i === 0 || i === 1, 'Choose a discard pile');
          need(s.discards[i].length, 'Discard pile empty');
          s.hands[actor].push(s.discards[i].pop()!);
          s.step = 'duos';
          event(s, 'take', actor);
          mermaidWin(s, actor, now);
          break;
        }
        case 'duo': {
          need(s.step === 'duos', 'Resolve your current action first');
          need(
            Array.isArray(p.cardIds) && p.cardIds.length === 2,
            'Choose two cards',
          );
          const cards = p.cardIds.map((id) =>
            s.hands[actor].find((c) => c.id === id),
          );
          need(cards[0] && cards[1], 'Cards must be in your hand');
          const effect = seaPair(cards[0], cards[1]);
          need(effect, 'Not a legal duo');
          const ids = p.cardIds;
          s.hands[actor] = s.hands[actor].filter((c) => !ids.includes(c.id));
          s.played[actor].push(cards[0], cards[1]);
          event(s, `duo-${effect}`, actor);
          if (effect === 'boat') endTurn(s, actor, now, true);
          else if (effect === 'fish') {
            if (s.deck.length) s.hands[actor].push(s.deck.pop()!);
            mermaidWin(s, actor, now);
          } else if (effect === 'crab') {
            if (s.discards.some((pile) => pile.length)) s.step = 'crab-pile';
            else event(s, 'no-target', actor);
          } else if (
            s.order.some(
              (id) =>
                id !== actor && !s.protected.includes(id) && s.hands[id].length,
            )
          )
            s.step = 'steal';
          else event(s, 'no-target', actor);
          break;
        }
        case 'crab-pile': {
          need(s.step === 'crab-pile', 'No crab effect');
          const i = p.pile;
          need(
            (i === 0 || i === 1) && s.discards[i].length,
            'Choose a nonempty pile',
          );
          s.crabPile = i;
          s.step = 'crab-card';
          break;
        }
        case 'crab-card': {
          need(
            s.step === 'crab-card' && s.crabPile !== null,
            'No crab inspection',
          );
          const pile = s.discards[s.crabPile];
          const i = pile.findIndex((c) => c.id === p.cardId);
          need(i >= 0, 'Choose a card from the selected pile');
          s.hands[actor].push(...pile.splice(i, 1));
          s.crabPile = null;
          s.step = 'duos';
          event(s, 'retrieve', actor);
          mermaidWin(s, actor, now);
          break;
        }
        case 'steal': {
          need(s.step === 'steal', 'No attack pending');
          const target = String(p.playerId);
          need(
            s.order.includes(target) &&
              target !== actor &&
              !s.protected.includes(target) &&
              s.hands[target].length,
            'That hand is empty or protected',
          );
          const stolen = s.hands[target].splice(
            random(s.hands[target].length),
            1,
          )[0];
          s.hands[actor].push(stolen);
          s.step = 'duos';
          event(s, 'steal', actor, target);
          s.privateNotices[actor] = {
            event: s.eventSequence,
            kind: 'received',
            card: stolen,
          };
          s.privateNotices[target] = {
            event: s.eventSequence,
            kind: 'lost',
            card: stolen,
          };
          mermaidWin(s, actor, now);
          break;
        }
        case 'end-turn':
          need(
            s.step === 'duos',
            'Complete card acquisition and effects first',
          );
          endTurn(s, actor, now);
          break;
        case 'stop':
        case 'last-chance': {
          need(s.step === 'duos' && !s.lastChance, 'Cannot declare now');
          need(score(s, actor).total >= 7, 'You need at least 7 card points');
          if (action.type === 'stop') resolve(s, 'stop', actor, now);
          else if (!s.deck.length) resolve(s, 'exhausted', actor, now);
          else {
            const index = s.order.indexOf(actor),
              remaining = [
                ...s.order.slice(index + 1),
                ...s.order.slice(0, index),
              ];
            s.lastChance = {
              caller: actor,
              score: score(s, actor).total,
              remaining,
            };
            s.protected = [actor];
            s.turn = remaining[0];
            s.step = 'acquire';
            setTimer(s, now);
            event(s, 'last-chance', actor);
          }
          break;
        }
        default:
          throw new GameError('Unknown action');
      }
    }
  }
  assertConservation(s);
  s.revision++;
  s.version++;
  s.expiresAt = now + 6 * 60 * 60_000;
  s.processed.push({ id: action.id, actor, fingerprint });
  s.processed = s.processed.slice(-512);
  return true;
}
export function nextDeadline(s: SeaState): number {
  return Math.min(
    s.expiresAt,
    s.deadline ?? Infinity,
    s.pausedAt === null ? (s.nextRoundAt ?? Infinity) : Infinity,
  );
}
export function expireState(
  s: SeaState,
  now = Date.now(),
  random: Random = randomIndex,
): boolean {
  if (s.phase === 'COMPLETED') return false;
  if (now >= s.expiresAt) {
    s.phase = 'COMPLETED';
    s.turn = null;
    s.deadline = null;
    s.nextRoundAt = null;
    s.endedReason = 'expired';
  } else if (s.deadline !== null && now >= s.deadline) {
    pause(s, now);
    event(s, 'timer', s.turn);
  } else if (
    s.phase === 'RESULTS' &&
    s.pausedAt === null &&
    s.nextRoundAt !== null &&
    now >= s.nextRoundAt
  )
    newRound(s, now, random);
  else return false;
  assertConservation(s);
  s.version++;
  s.revision++;
  return true;
}
/** Explicit allowlist; administrative host and display never inherit private information. */
export function serializeForPlayer(
  s: SeaState,
  id: string,
  now = Date.now(),
): SeaView {
  need(id === '$display' || s.players[id], 'Unknown player', 401);
  const own = s.players[id],
    active = s.turn === id;
  return {
    gameType: 'sea-salt-paper',
    gameId: s.gameId,
    version: s.version,
    revision: s.revision,
    generation: s.generation,
    phase: s.phase,
    step: s.step,
    settings: { ...s.settings },
    round: s.round,
    target: s.target,
    turn: s.turn,
    players: s.order.map((playerId) => {
      const p = s.players[playerId],
        visible = playerId === id || s.protected.includes(playerId);
      return {
        playerId,
        nickname: p.nickname,
        role: p.role,
        connected: p.connected,
        hand: visible ? structuredClone(s.hands[playerId] ?? []) : null,
        handCount: s.hands[playerId]?.length ?? 0,
        played: structuredClone(s.played[playerId] ?? []),
        protected: s.protected.includes(playerId),
        total: s.totals[playerId] ?? 0,
        score: visible ? score(s, playerId) : null,
      };
    }),
    deckCount: s.deck.length,
    discards: s.discards.map((pile) => ({
      count: pile.length,
      top: structuredClone(pile.at(-1) ?? null),
    })),
    drawn:
      active && s.step === 'draw-choice'
        ? structuredClone(s.pendingDraw)
        : null,
    discardCard:
      active && s.step === 'discard' ? structuredClone(s.pendingDraw[0]) : null,
    crabCards:
      active && s.step === 'crab-card' && s.crabPile !== null
        ? structuredClone(s.discards[s.crabPile])
        : null,
    privateNotice: structuredClone(s.privateNotices[id] ?? null),
    lastChance: structuredClone(s.lastChance),
    deadline: s.deadline,
    paused: s.pausedAt !== null,
    nextRoundAt: s.nextRoundAt,
    serverNow: now,
    events: structuredClone(s.events),
    result: structuredClone(s.result),
    history: structuredClone(s.history),
    winners: [...s.winners],
    victory: s.victory,
    yourPlayerId: own?.playerId ?? null,
    yourRole: own?.role ?? 'DISPLAY',
    endedReason: s.endedReason,
    ...(own?.role === 'HOST'
      ? { displayUrl: `/g/${s.gameId}/display#token=${s.displayToken}` }
      : {}),
  };
}
