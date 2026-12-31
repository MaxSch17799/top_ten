import {
  MAX_PLAYERS, MIN_PLAYERS, STALLED_TURN_MS, WEATHER_CARDS, checkedPompenSettings, handBuoys, tableShape,
  type PompenAction, type PompenPhase, type PompenRound, type PompenRoundRow, type PompenSettings,
  type PompenTurn, type PompenView,
} from '../../../shared/pompenOfVerzuipen.js';

export class GameError extends Error { constructor(message: string, public status = 400) { super(message); } }
function need(ok: unknown, message: string, status = 400): asserts ok { if (!ok) throw new GameError(message, status); }

export interface StoredPlayer {
  playerId: string; nickname: string; role: 'HOST' | 'PLAYER'; token: string;
  connected: boolean; disconnectedAt: number | null; waiting: boolean;
}

export interface PompenState {
  gameId: string; version: number; generation: number; phase: PompenPhase; settings: PompenSettings;
  players: Record<string, StoredPlayer>; order: string[]; displayToken: string;
  /** One weather hand per seat, dealt once per match and passed left every round. Never sent out. */
  dealt: number[][];
  hands: Record<string, number[]>; water: Record<string, number[]>;
  buoys: Record<string, number>; startBuoys: Record<string, number>;
  /** Turn on which a player went under this round. */
  drownedAt: Record<string, number>;
  choices: Record<string, number>; auto: Record<string, boolean>;
  tideDeck: number[]; tides: [number, number] | null; round: number; turn: number;
  lastTurn: PompenTurn | null; results: PompenRound[]; totals: Record<string, number>;
  winners: string[]; endedReason: string | null;
  deadline: number | null; advanceAt: number | null; paceAt: number | null;
  turnStartedAt: number; pausedAt: number | null; expiresAt: number;
  processed: { id: string; actor: string }[]; rng: number | null;
}

export const LOBBY_LIFETIME_MS = 30 * 60_000;
export const GAME_LIFETIME_MS = 24 * 60 * 60_000;
/** Breathing space between turns when nobody at the table has a decision left. */
export const PACE_MS = 2_500;
export const AUTO_ROUND_MS = 20_000;

/** Production uses Web Crypto; supplying a seed makes test deals reproducible. */
export function createState(gameId: string, host: StoredPlayer, displayToken: string, raw: unknown = {}, now = Date.now(), seed?: number): PompenState {
  return {
    gameId, version: 1, generation: 1, phase: 'LOBBY', settings: checkedPompenSettings(raw),
    players: { [host.playerId]: host }, order: [host.playerId], displayToken,
    dealt: [], hands: {}, water: {}, buoys: {}, startBuoys: {}, drownedAt: {}, choices: {}, auto: {},
    tideDeck: [], tides: null, round: 0, turn: 0, lastTurn: null, results: [], totals: {}, winners: [], endedReason: null,
    deadline: null, advanceAt: null, paceAt: null, turnStartedAt: now, pausedAt: null,
    expiresAt: now + LOBBY_LIFETIME_MS, processed: [], rng: seed ?? null,
  };
}

/** Uniform integer in [0, bound). Rejection sampling avoids modulo bias. */
function randomBelow(s: PompenState, bound: number): number {
  if (s.rng === null) {
    const limit = Math.floor(4294967296 / bound) * bound;
    let value: number;
    do { value = crypto.getRandomValues(new Uint32Array(1))[0]; } while (value >= limit);
    return value % bound;
  }
  s.rng = (s.rng + 0x6D2B79F5) >>> 0;
  let t = s.rng; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * bound);
}
function shuffle<T>(s: PompenState, cards: T[]): T[] {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomBelow(s, i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

const seats = (s: PompenState) => s.order.length;
export const activeSeats = (s: PompenState) => s.order.filter(id => !s.drownedAt[id]);
export const waterLevel = (s: PompenState, id: string) => s.water[id]?.at(-1) ?? 0;

function clearTimers(s: PompenState) { s.deadline = null; s.advanceAt = null; s.paceAt = null; s.pausedAt = null; }

function startTurn(s: PompenState, now: number) {
  need(s.tideDeck.length >= 2, 'The water deck is empty', 500);
  s.turn++; s.phase = 'PLAY'; s.choices = {}; s.advanceAt = null; s.paceAt = null;
  const first = s.tideDeck.pop()!, second = s.tideDeck.pop()!;
  s.tides = first <= second ? [first, second] : [second, first];
  s.turnStartedAt = now;
  s.deadline = s.settings.turnSeconds ? now + s.settings.turnSeconds * 1000 : null;
  resolveIfReady(s, now);
}

/** Lifebuoys travel with the hand: round r gives seat i the hand dealt to seat i - (r - 1). */
function beginRound(s: PompenState, now: number) {
  const { maxWater } = tableShape(seats(s)), n = seats(s);
  s.round++; s.turn = 0; s.lastTurn = null; s.drownedAt = {};
  s.order.forEach((id, seat) => {
    const hand = s.dealt[((seat - (s.round - 1)) % n + n) % n];
    s.hands[id] = [...hand]; s.water[id] = [];
    s.buoys[id] = s.startBuoys[id] = handBuoys(hand);
  });
  s.tideDeck = shuffle(s, Array.from({ length: maxWater * 2 }, (_, i) => Math.floor(i / 2) + 1));
  startTurn(s, now);
}

function startMatch(s: PompenState, now: number) {
  need(seats(s) >= MIN_PLAYERS && seats(s) <= MAX_PLAYERS, `Pompen of verzuipen needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  const { handSize } = tableShape(seats(s));
  const deck = shuffle(s, Array.from({ length: WEATHER_CARDS }, (_, i) => i + 1));
  s.dealt = s.order.map((_, i) => deck.slice(i * handSize, (i + 1) * handSize).sort((a, b) => a - b));
  s.hands = {}; s.water = {}; s.buoys = {}; s.startBuoys = {}; s.auto = {}; s.results = []; s.winners = [];
  s.totals = Object.fromEntries(s.order.map(id => [id, 0]));
  s.round = 0; s.endedReason = null; clearTimers(s);
  beginRound(s, now);
}

/** Cards flip once every player who still has a say has committed one. */
function resolveIfReady(s: PompenState, now: number) {
  if (s.phase !== 'PLAY' || s.pausedAt !== null) return;
  const deciding = activeSeats(s).filter(id => !s.auto[id]);
  if (!deciding.length) { s.paceAt ??= now + PACE_MS; return; }
  s.paceAt = null;
  if (deciding.every(id => s.choices[id] !== undefined)) resolve(s, now);
}

function resolve(s: PompenState, now: number) {
  need(s.tides, 'No water cards are showing', 500);
  const tides = s.tides, active = activeSeats(s);
  const plays = active.map(playerId => {
    const chosen = s.choices[playerId], hand = s.hands[playerId];
    return { playerId, card: chosen ?? hand[randomBelow(s, hand.length)], auto: chosen === undefined };
  }).sort((a, b) => b.card - a.card);
  for (const play of plays) {
    s.hands[play.playerId] = s.hands[play.playerId].filter(card => card !== play.card);
    // Autopilot persists only while its player is away. For someone merely slow it covered this turn.
    if (s.players[play.playerId].connected) delete s.auto[play.playerId];
  }

  // Highest weather card takes the lower water card, second highest the other one.
  const takes = [{ playerId: plays[0].playerId, water: tides[0] }, { playerId: plays[1].playerId, water: tides[1] }];
  for (const take of takes) s.water[take.playerId].push(take.water);

  // Highest water loses a lifebuoy. Someone with none goes under; if nobody at that
  // level could pay, the penalty falls to the next highest level still showing water.
  const lost: string[] = [], drowned: string[] = [];
  let candidates = active;
  while (candidates.length) {
    const highest = Math.max(...candidates.map(id => waterLevel(s, id)));
    if (highest === 0) break;
    const tied = candidates.filter(id => waterLevel(s, id) === highest);
    let paid = false;
    for (const id of tied) {
      if (s.buoys[id] > 0) { s.buoys[id]--; lost.push(id); paid = true; }
      else drowned.push(id);
    }
    if (paid) break;
    candidates = candidates.filter(id => !tied.includes(id));
  }
  const levels = Object.fromEntries(s.order.map(id => [id, waterLevel(s, id)]));
  for (const id of drowned) { s.drownedAt[id] = s.turn; s.water[id] = []; s.hands[id] = []; }

  s.lastTurn = { round: s.round, turn: s.turn, tides: [...tides], plays, takes, lost, drowned, levels, buoys: { ...s.buoys } };
  s.choices = {}; s.tides = null; s.deadline = null; s.paceAt = null; s.phase = 'REVEAL';
  s.advanceAt = s.settings.revealSeconds ? now + s.settings.revealSeconds * 1000 : null;
}

export const roundIsOver = (s: PompenState) => s.turn >= tableShape(seats(s)).handSize || activeSeats(s).length <= 2;

function finishRound(s: PompenState, now: number) {
  const active = activeSeats(s), lowest = Math.min(...active.map(id => waterLevel(s, id)));
  const rows: PompenRoundRow[] = s.order.map(playerId => {
    const drowned = !!s.drownedAt[playerId], level = waterLevel(s, playerId);
    const lowestWater = !drowned && level === lowest;
    const score = drowned ? -1 : s.buoys[playerId] + (lowestWater ? 1 : 0);
    s.totals[playerId] += score;
    return { playerId, buoys: drowned ? 0 : s.buoys[playerId], lowestWater, drowned, level, score, total: s.totals[playerId] };
  });
  s.results.push({ round: s.round, rows });
  clearTimers(s); s.choices = {}; s.tides = null;
  if (s.round >= seats(s)) {
    s.phase = 'COMPLETED';
    const best = Math.max(...s.order.map(id => s.totals[id]));
    s.winners = s.order.filter(id => s.totals[id] === best);
  } else {
    s.phase = 'ROUND_END';
    s.advanceAt = s.settings.autoNextRound ? now + AUTO_ROUND_MS : null;
  }
}

function advance(s: PompenState, now: number) {
  if (roundIsOver(s)) finishRound(s, now);
  else startTurn(s, now);
}

/** Latecomers are dealt in as soon as a new match can seat them. */
function seatWaiting(s: PompenState) {
  for (const player of Object.values(s.players)) {
    if (player.waiting && seats(s) < MAX_PLAYERS) { player.waiting = false; s.order.push(player.playerId); }
  }
}

function resetMatch(s: PompenState) {
  s.generation++; s.phase = 'LOBBY'; s.round = 0; s.turn = 0; s.dealt = []; s.hands = {}; s.water = {}; s.buoys = {};
  s.startBuoys = {}; s.drownedAt = {}; s.choices = {}; s.auto = {}; s.tideDeck = []; s.tides = null; s.lastTurn = null;
  s.results = []; s.totals = {}; s.winners = []; s.endedReason = null; clearTimers(s);
  seatWaiting(s);
}

function close(s: PompenState, reason: string) {
  s.phase = 'COMPLETED'; s.endedReason = reason; s.choices = {}; s.tides = null; clearTimers(s);
}

export function addPlayer(s: PompenState, player: StoredPlayer, now = Date.now()) {
  need(!(s.phase === 'COMPLETED' && s.endedReason), 'This game has closed. Start a new one.', 409);
  need(Object.keys(s.players).length < MAX_PLAYERS, `The lobby is full (${MAX_PLAYERS} players)`, 409);
  need(!Object.values(s.players).some(p => p.nickname.toLowerCase() === player.nickname.toLowerCase()), 'That nickname is already in use', 409);
  player.waiting = s.phase !== 'LOBBY';
  s.players[player.playerId] = player;
  if (!player.waiting) s.order.push(player.playerId);
  s.version++;
  s.expiresAt = now + (s.phase === 'LOBBY' ? LOBBY_LIFETIME_MS : GAME_LIFETIME_MS);
}

/** A returning player takes their cards back from the autopilot. */
export function setPresence(s: PompenState, id: string, connected: boolean, now = Date.now()) {
  const player = s.players[id];
  if (!player) return;
  player.connected = connected;
  player.disconnectedAt = connected ? null : now;
  // Re-evaluate rather than just dropping the pacing timer: the returning player may
  // have no decision (drowned), and everyone still in could all be on autopilot.
  if (connected && s.auto[id]) { delete s.auto[id]; s.paceAt = null; resolveIfReady(s, now); }
}

const HOST_ONLY = ['start', 'settings', 'reorder', 'remove', 'pause', 'resume', 'restart', 'lobby', 'end'];
/** The host drives these, and anyone seated may while the host is away. */
const HOST_OR_STAND_IN = ['continue', 'next-round', 'autoplay'];

/** Returns false for an already-applied retry, so nothing is written or broadcast. */
export function applyAction(s: PompenState, actor: string, a: PompenAction, now = Date.now()): boolean {
  const player = s.players[actor];
  need(player, 'Unknown player', 401);
  need(a && typeof a.id === 'string' && a.id.length > 0 && a.id.length <= 100 && typeof a.type === 'string', 'Missing action ID');
  if (s.processed.some(p => p.actor === actor && p.id === a.id)) return false;
  need(a.generation === s.generation, 'A new game has started. Please try again.', 409);
  if (['choose', 'continue', 'next-round', 'autoplay'].includes(a.type))
    need(a.round === s.round && (a.type === 'next-round' || a.turn === s.turn), 'The table has moved on. Please try again.', 409);
  const host = player.role === 'HOST';
  if (HOST_ONLY.includes(a.type)) need(host, 'Only the host can do that', 403);
  if (HOST_OR_STAND_IN.includes(a.type)) {
    const hostAway = !Object.values(s.players).some(p => p.role === 'HOST' && p.connected);
    need(host || (hostAway && !player.waiting), 'Only the host can do that', 403);
  }
  const p = a.payload ?? {};

  if (a.type === 'choose') {
    need(!player.waiting, 'You join at the next game', 403);
    need(s.phase === 'PLAY' && s.pausedAt === null, 'Cards cannot be played right now', 409);
    need(!s.drownedAt[actor], 'You are out until the next round', 409);
    need(Number.isInteger(p.card) && s.hands[actor]?.includes(p.card as number), 'That card is not in your hand');
    s.choices[actor] = p.card as number; delete s.auto[actor];
    resolveIfReady(s, now);
  } else if (a.type === 'start') {
    need(s.phase === 'LOBBY', 'The game has already started', 409);
    startMatch(s, now);
  } else if (a.type === 'settings') {
    const next = checkedPompenSettings(p.settings);
    if (s.phase === 'PLAY' && next.turnSeconds !== s.settings.turnSeconds) {
      const from = s.pausedAt ?? now;
      s.deadline = next.turnSeconds ? from + next.turnSeconds * 1000 : null;
    }
    if (s.phase === 'REVEAL' && next.revealSeconds !== s.settings.revealSeconds)
      s.advanceAt = next.revealSeconds ? (s.pausedAt ?? now) + next.revealSeconds * 1000 : null;
    if (s.phase === 'ROUND_END' && next.autoNextRound !== s.settings.autoNextRound)
      s.advanceAt = next.autoNextRound ? (s.pausedAt ?? now) + AUTO_ROUND_MS : null;
    s.settings = next;
  } else if (a.type === 'reorder') {
    need(s.phase === 'LOBBY', 'Seats are fixed once the game starts', 409);
    const order = p.order;
    need(Array.isArray(order) && order.length === seats(s) && new Set(order).size === seats(s) && order.every(id => typeof id === 'string' && s.order.includes(id)), 'Invalid seat order');
    s.order = order as string[];
  } else if (a.type === 'remove') {
    const target = typeof p.playerId === 'string' ? s.players[p.playerId] : undefined;
    need(target && target.playerId !== actor, 'Choose another player to remove');
    need(target.waiting || s.phase === 'LOBBY', 'Seated players stay until the game is over', 409);
    delete s.players[target.playerId]; s.order = s.order.filter(id => id !== target.playerId);
  } else if (a.type === 'pause') {
    need(['PLAY', 'REVEAL', 'ROUND_END'].includes(s.phase) && s.pausedAt === null, 'Cannot pause right now', 409);
    s.pausedAt = now;
  } else if (a.type === 'resume') {
    need(s.pausedAt !== null, 'The game is not paused', 409);
    const elapsed = now - s.pausedAt;
    if (s.deadline !== null) s.deadline += elapsed;
    if (s.advanceAt !== null) s.advanceAt += elapsed;
    if (s.paceAt !== null) s.paceAt += elapsed;
    s.turnStartedAt += elapsed; s.pausedAt = null;
    resolveIfReady(s, now);
  } else if (a.type === 'continue') {
    need(s.phase === 'REVEAL' && s.pausedAt === null, 'Nothing to continue yet', 409);
    advance(s, now);
  } else if (a.type === 'next-round') {
    need(s.phase === 'ROUND_END' && s.pausedAt === null, 'Wait for the round results', 409);
    beginRound(s, now);
  } else if (a.type === 'autoplay') {
    need(s.phase === 'PLAY' && s.pausedAt === null, 'Nobody is being waited for', 409);
    const id = typeof p.playerId === 'string' ? p.playerId : '';
    need(s.order.includes(id) && !s.drownedAt[id] && s.choices[id] === undefined, 'That player is not holding up the turn', 409);
    need(!s.players[id].connected || now - s.turnStartedAt >= STALLED_TURN_MS, 'Give them a moment, they are still connected', 409);
    s.auto[id] = true;
    resolveIfReady(s, now);
  } else if (a.type === 'restart') {
    need(s.phase !== 'LOBBY', 'Start the game from the lobby', 409);
    resetMatch(s); startMatch(s, now);
  } else if (a.type === 'lobby') {
    need(s.phase !== 'LOBBY', 'Already in the lobby', 409);
    resetMatch(s);
  } else if (a.type === 'end') {
    need(s.phase !== 'COMPLETED', 'The game is already over', 409);
    close(s, 'Ended by the host');
  } else throw new GameError('Unknown action');

  s.version++;
  s.expiresAt = now + (s.phase === 'LOBBY' ? LOBBY_LIFETIME_MS : GAME_LIFETIME_MS);
  s.processed.push({ id: a.id, actor }); s.processed = s.processed.slice(-300);
  return true;
}

/** Runs at most one overdue transition; the alarm reschedules for the next. */
export function expireState(s: PompenState, now = Date.now()): boolean {
  if (s.phase === 'COMPLETED') return false;
  if (now >= s.expiresAt) close(s, 'Closed after a long break');
  else if (s.pausedAt !== null) return false;
  else if (s.phase === 'PLAY' && s.deadline !== null && now >= s.deadline) resolve(s, now);
  else if (s.phase === 'PLAY' && s.paceAt !== null && now >= s.paceAt) {
    s.paceAt = null;
    if (activeSeats(s).every(id => s.auto[id])) resolve(s, now);
  } else if (s.phase === 'REVEAL' && s.advanceAt !== null && now >= s.advanceAt) advance(s, now);
  else if (s.phase === 'ROUND_END' && s.advanceAt !== null && now >= s.advanceAt) beginRound(s, now);
  else return false;
  s.version++;
  return true;
}

export function nextDeadline(s: PompenState): number {
  const timers = s.pausedAt !== null ? [] : [s.deadline, s.advanceAt, s.paceAt].filter((v): v is number => v !== null);
  return Math.min(s.expiresAt, ...timers);
}

/** Explicit allowlist: no dealt hands, water deck, seed, tokens or anyone else's card. */
export function serializeForPlayer(s: PompenState, id: string, now = Date.now()): PompenView {
  const own = s.players[id];
  const waiting = Object.values(s.players).filter(p => p.waiting).map(p => p.playerId);
  const started = s.phase !== 'LOBBY';
  const { handSize, maxWater } = tableShape(seats(s));
  return {
    gameType: 'pompen-of-verzuipen', gameId: s.gameId, version: s.version, generation: s.generation,
    phase: s.phase, paused: s.pausedAt !== null, settings: { ...s.settings },
    round: s.round, totalRounds: seats(s), turn: s.turn, turnsInRound: handSize, maxWater,
    tides: s.tides ? [...s.tides] : null,
    players: [...s.order, ...waiting].map(playerId => {
      const p = s.players[playerId];
      return {
        playerId, nickname: p.nickname, role: p.role, connected: p.connected, waiting: p.waiting,
        level: waterLevel(s, playerId), waterCards: s.water[playerId]?.length ?? 0,
        buoys: s.buoys[playerId] ?? 0, startBuoys: s.startBuoys[playerId] ?? 0,
        drowned: started && !!s.drownedAt[playerId], chosen: s.choices[playerId] !== undefined,
        auto: !!s.auto[playerId], total: s.totals[playerId] ?? 0,
      };
    }),
    yourHand: own && !own.waiting ? [...(s.hands[id] ?? [])] : [],
    yourChoice: own ? s.choices[id] ?? null : null,
    lastTurn: structuredClone(s.lastTurn), results: structuredClone(s.results), winners: [...s.winners],
    endedReason: s.endedReason, deadline: s.deadline, advanceAt: s.advanceAt, turnStartedAt: s.turnStartedAt,
    serverNow: s.pausedAt ?? now,
    yourPlayerId: own?.playerId ?? null, yourRole: own?.role ?? 'DISPLAY',
    ...(own?.role === 'HOST' ? { displayUrl: `/g/${s.gameId}/display#token=${encodeURIComponent(s.displayToken)}` } : {}),
  };
}
