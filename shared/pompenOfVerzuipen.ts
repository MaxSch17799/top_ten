/**
 * Public contract for Pompen of verzuipen (Stefan Dorra's "Land Unter").
 * Browser-imported: no dealing, shuffling or secret state belongs here.
 */
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const WEATHER_CARDS = 60;

/** Lifebuoy value printed on a weather card, counted in halves to stay in integers. */
export function buoyHalves(card: number): 0 | 1 | 2 {
  if (card >= 25 && card <= 36) return 2;
  if ((card >= 13 && card <= 24) || (card >= 37 && card <= 48)) return 1;
  return 0;
}

/** A hand's lifebuoys: the printed total, with a leftover half dropped. */
export function handBuoys(cards: readonly number[]): number {
  return Math.floor(cards.reduce((sum, card) => sum + buoyHalves(card), 0) / 2);
}

/**
 * Three to five players use the box rules (12 cards, water 1-12). Six players is
 * Board Game Arena's variant (10 cards, water 1-10), which fits the 60-card deck.
 */
export function tableShape(players: number): { handSize: number; maxWater: number } {
  return players >= 6 ? { handSize: 10, maxWater: 10 } : { handSize: 12, maxWater: 12 };
}

export interface PompenSettings {
  /** Seconds to choose a card before one is played at random. 0 disables the timer. */
  turnSeconds: number;
  /** Seconds the flipped cards stay up before the next turn. 0 waits for the host. */
  revealSeconds: number;
  /** Deal the next round automatically instead of waiting on the results screen. */
  autoNextRound: boolean;
}

export const TURN_TIMER_CHOICES = [0, 30, 60, 90] as const;
export const REVEAL_CHOICES = [4, 6, 10, 0] as const;
export const DEFAULT_POMPEN_SETTINGS: PompenSettings = { turnSeconds: 0, revealSeconds: 6, autoNextRound: false };

export function checkedPompenSettings(raw: unknown): PompenSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid settings');
  const value = { ...DEFAULT_POMPEN_SETTINGS, ...(raw as Partial<PompenSettings>) };
  if (!(TURN_TIMER_CHOICES as readonly number[]).includes(value.turnSeconds)) throw new Error('Invalid turn timer');
  if (!(REVEAL_CHOICES as readonly number[]).includes(value.revealSeconds)) throw new Error('Invalid reveal time');
  if (typeof value.autoNextRound !== 'boolean') throw new Error('Invalid automatic rounds setting');
  return { turnSeconds: value.turnSeconds, revealSeconds: value.revealSeconds, autoNextRound: value.autoNextRound };
}

export type PompenPhase = 'LOBBY' | 'PLAY' | 'REVEAL' | 'ROUND_END' | 'COMPLETED';

/** How long a turn may hang before the host may play for a player who still looks connected. */
export const STALLED_TURN_MS = 60_000;

export interface PompenPlay { playerId: string; card: number; auto: boolean }

/** Everything that happened in one resolved turn. Public once the cards are flipped. */
export interface PompenTurn {
  round: number;
  turn: number;
  tides: [number, number];
  plays: PompenPlay[];
  takes: { playerId: string; water: number }[];
  lost: string[];
  drowned: string[];
  levels: Record<string, number>;
  buoys: Record<string, number>;
}

export interface PompenRoundRow {
  playerId: string;
  buoys: number;
  lowestWater: boolean;
  drowned: boolean;
  level: number;
  score: number;
  total: number;
}

export interface PompenRound { round: number; rows: PompenRoundRow[] }

export interface PompenSeat {
  playerId: string;
  nickname: string;
  role: 'HOST' | 'PLAYER';
  connected: boolean;
  /** Joined while a match was running; seated at the next one. */
  waiting: boolean;
  /** Current water level: the top water card, or 0 when still dry. */
  level: number;
  waterCards: number;
  buoys: number;
  startBuoys: number;
  drowned: boolean;
  /** Whether a card is committed this turn. The card itself stays private. */
  chosen: boolean;
  /** The host switched this absent player to random cards until they return. */
  auto: boolean;
  total: number;
}

export interface PompenAction {
  id: string;
  type: string;
  generation: number;
  round: number;
  turn: number;
  payload?: Record<string, unknown>;
}

export interface PompenView {
  gameType: 'pompen-of-verzuipen';
  gameId: string;
  version: number;
  generation: number;
  phase: PompenPhase;
  paused: boolean;
  settings: PompenSettings;
  round: number;
  totalRounds: number;
  turn: number;
  turnsInRound: number;
  maxWater: number;
  tides: [number, number] | null;
  players: PompenSeat[];
  yourHand: number[];
  yourChoice: number | null;
  lastTurn: PompenTurn | null;
  results: PompenRound[];
  winners: string[];
  endedReason: string | null;
  deadline: number | null;
  advanceAt: number | null;
  turnStartedAt: number;
  serverNow: number;
  yourPlayerId: string | null;
  yourRole: 'HOST' | 'PLAYER' | 'DISPLAY';
  displayUrl?: string;
}
