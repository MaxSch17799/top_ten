/** Public base-game catalog. Only the shuffled order and card ownership are secret. */
export const SEA_COLOURS = {
  darkBlue: {
    en: 'Dark blue',
    de: 'Dunkelblau',
    hex: '#244e79',
    code: 'DB',
    count: 9,
  },
  lightBlue: {
    en: 'Light blue',
    de: 'Hellblau',
    hex: '#75cdd6',
    code: 'LB',
    count: 9,
  },
  black: { en: 'Black', de: 'Schwarz', hex: '#343f49', code: 'BK', count: 8 },
  yellow: { en: 'Yellow', de: 'Gelb', hex: '#edce70', code: 'YL', count: 8 },
  green: { en: 'Green', de: 'Grün', hex: '#a4cbb0', code: 'GN', count: 6 },
  white: { en: 'White', de: 'Weiß', hex: '#f6f1e4', code: 'WH', count: 4 },
  purple: { en: 'Purple', de: 'Lila', hex: '#b9a9d7', code: 'PU', count: 4 },
  grey: { en: 'Grey', de: 'Grau', hex: '#abb9bd', code: 'GY', count: 4 },
  lightOrange: {
    en: 'Light orange',
    de: 'Hellorange',
    hex: '#f2c6a1',
    code: 'LO',
    count: 3,
  },
  pink: { en: 'Pink', de: 'Rosa', hex: '#e6b1cb', code: 'PK', count: 2 },
  orange: { en: 'Orange', de: 'Orange', hex: '#e99254', code: 'OR', count: 1 },
} as const;
export type SeaColour = keyof typeof SEA_COLOURS;
export type SeaEffect = 'crab' | 'boat' | 'fish' | 'steal';
export const SEA_TYPES = {
  crab: {
    en: 'Crab',
    de: 'Krabbe',
    category: 'duo',
    count: 9,
    effect: 'crab',
    score: 'pair',
    hint: '2 → 1',
    colours: [
      'darkBlue',
      'darkBlue',
      'lightBlue',
      'lightBlue',
      'green',
      'green',
      'grey',
      'yellow',
      'orange',
    ],
  },
  boat: {
    en: 'Boat',
    de: 'Boot',
    category: 'duo',
    count: 8,
    effect: 'boat',
    score: 'pair',
    hint: '2 → 1',
    colours: [
      'darkBlue',
      'darkBlue',
      'lightBlue',
      'lightBlue',
      'black',
      'yellow',
      'yellow',
      'green',
    ],
  },
  fish: {
    en: 'Fish',
    de: 'Fisch',
    category: 'duo',
    count: 7,
    effect: 'fish',
    score: 'pair',
    hint: '2 → 1',
    colours: [
      'darkBlue',
      'darkBlue',
      'lightBlue',
      'lightBlue',
      'black',
      'yellow',
      'green',
    ],
  },
  shark: {
    en: 'Shark',
    de: 'Hai',
    category: 'duo',
    count: 5,
    effect: 'steal',
    score: 'mixed-pair',
    hint: '+ ♙ → 1',
    colours: ['black', 'black', 'grey', 'darkBlue', 'purple'],
  },
  swimmer: {
    en: 'Swimmer',
    de: 'Schwimmer',
    category: 'duo',
    count: 5,
    effect: 'steal',
    score: 'mixed-pair',
    hint: '+ ◁ → 1',
    colours: ['black', 'lightBlue', 'yellow', 'lightOrange', 'lightOrange'],
  },
  shell: {
    en: 'Shell',
    de: 'Muschel',
    category: 'collector',
    count: 6,
    effect: null,
    score: 'shell',
    hint: '0·2·4·6·8·10',
    colours: [
      'yellow',
      'yellow',
      'lightBlue',
      'purple',
      'lightOrange',
      'green',
    ],
  },
  octopus: {
    en: 'Octopus',
    de: 'Oktopus',
    category: 'collector',
    count: 5,
    effect: null,
    score: 'octopus',
    hint: '0·3·6·9·12',
    colours: ['darkBlue', 'black', 'purple', 'grey', 'green'],
  },
  penguin: {
    en: 'Penguin',
    de: 'Pinguin',
    category: 'collector',
    count: 3,
    effect: null,
    score: 'penguin',
    hint: '1·3·5',
    colours: ['black', 'grey', 'purple'],
  },
  sailor: {
    en: 'Sailor',
    de: 'Matrose',
    category: 'collector',
    count: 2,
    effect: null,
    score: 'sailor',
    hint: '0·5',
    colours: ['pink', 'pink'],
  },
  lighthouse: {
    en: 'Lighthouse',
    de: 'Leuchtturm',
    category: 'multiplier',
    count: 1,
    effect: null,
    score: 'lighthouse',
    hint: '+1 / boat',
    colours: ['darkBlue'],
  },
  shoal: {
    en: 'Shoal of fish',
    de: 'Fischschwarm',
    category: 'multiplier',
    count: 1,
    effect: null,
    score: 'shoal',
    hint: '+1 / fish',
    colours: ['lightBlue'],
  },
  colony: {
    en: 'Penguin colony',
    de: 'Pinguinkolonie',
    category: 'multiplier',
    count: 1,
    effect: null,
    score: 'colony',
    hint: '+2 / penguin',
    colours: ['yellow'],
  },
  captain: {
    en: 'Captain',
    de: 'Kapitän',
    category: 'multiplier',
    count: 1,
    effect: null,
    score: 'captain',
    hint: '+3 / sailor',
    colours: ['black'],
  },
  mermaid: {
    en: 'Mermaid',
    de: 'Meerjungfrau',
    category: 'special',
    count: 4,
    effect: null,
    score: 'mermaid',
    hint: '1 / colour',
    colours: ['white', 'white', 'white', 'white'],
  },
} as const;
export type SeaType = keyof typeof SEA_TYPES;
export interface SeaCard {
  id: string;
  type: SeaType;
  colour: SeaColour;
  illustration: SeaType;
  expansion: 'base';
}
/** Totals verified against Bombyx game aids. Per-type colours are explicitly provisional. */
export const SEA_DECK_MAPPING = 'provisional-fixed-v1';
export const SEA_DECK: readonly SeaCard[] = (
  Object.keys(SEA_TYPES) as SeaType[]
).flatMap((type) =>
  SEA_TYPES[type].colours.map((colour, i) => ({
    id: `sea-${type}-${i + 1}`,
    type,
    colour,
    illustration: type,
    expansion: 'base',
  })),
);
export function validateSeaDeck(cards: readonly SeaCard[] = SEA_DECK): void {
  if (cards.length !== 58 || new Set(cards.map((c) => c.id)).size !== 58)
    throw new Error('Base deck must contain 58 unique cards');
  for (const [type, d] of Object.entries(SEA_TYPES)) {
    if (
      cards.filter((c) => c.type === type).length !== d.count ||
      !d.score ||
      (d.category === 'duo' &&
        !['crab', 'boat', 'fish', 'steal'].includes(d.effect!))
    )
      throw new Error(`Invalid definition: ${type}`);
  }
  for (const [colour, d] of Object.entries(SEA_COLOURS))
    if (cards.filter((c) => c.colour === colour).length !== d.count)
      throw new Error(`Invalid colour total: ${colour}`);
  for (const c of cards)
    if (
      !SEA_TYPES[c.type] ||
      !SEA_COLOURS[c.colour] ||
      c.illustration !== c.type ||
      c.expansion !== 'base' ||
      (c.type === 'mermaid' && c.colour !== 'white')
    )
      throw new Error('Invalid base card');
}
validateSeaDeck();
export interface SeaScore {
  total: number;
  duos: number;
  collectors: number;
  multipliers: number;
  mermaids: number;
  colourBonus: number;
  types: Record<SeaType, number>;
  colours: Partial<Record<SeaColour, number>>;
  items: { type: SeaType; points: number }[];
}
/** Pure and deterministic. The caller supplies only cards belonging to this player. */
export function scoreSeaCards(cards: readonly SeaCard[]): SeaScore {
  if (new Set(cards.map((c) => c.id)).size !== cards.length)
    throw new Error('A card was counted twice');
  const types = Object.fromEntries(
    Object.keys(SEA_TYPES).map((t) => [t, 0]),
  ) as Record<SeaType, number>;
  const colours: SeaScore['colours'] = {};
  for (const c of cards) {
    types[c.type]++;
    colours[c.colour] = (colours[c.colour] ?? 0) + 1;
  }
  const groups = Object.values(colours).sort((a, b) => b - a);
  const values: Partial<Record<SeaType, number>> = {
    crab: Math.floor(types.crab / 2),
    boat: Math.floor(types.boat / 2),
    fish: Math.floor(types.fish / 2),
    shark: Math.min(types.shark, types.swimmer),
    shell: Math.max(0, types.shell - 1) * 2,
    octopus: Math.max(0, types.octopus - 1) * 3,
    penguin: Math.max(0, types.penguin * 2 - 1),
    sailor: types.sailor >= 2 ? 5 : 0,
    lighthouse: types.lighthouse * types.boat,
    shoal: types.shoal * types.fish,
    colony: types.colony * types.penguin * 2,
    captain: types.captain * types.sailor * 3,
    mermaid: groups.slice(0, types.mermaid).reduce((a, b) => a + b, 0),
  };
  const duos = values.crab! + values.boat! + values.fish! + values.shark!;
  const collectors =
    values.shell! + values.octopus! + values.penguin! + values.sailor!;
  const multipliers =
    values.lighthouse! + values.shoal! + values.colony! + values.captain!;
  return {
    total: duos + collectors + multipliers + values.mermaid!,
    duos,
    collectors,
    multipliers,
    mermaids: values.mermaid!,
    colourBonus: groups[0] ?? 0,
    types,
    colours,
    items: Object.entries(values)
      .filter(([, p]) => p > 0)
      .map(([type, points]) => ({ type: type as SeaType, points })),
  };
}
export function seaPair(a: SeaCard, b: SeaCard): SeaEffect | null {
  if (a.id === b.id) return null;
  if (a.type === b.type && ['crab', 'boat', 'fish'].includes(a.type))
    return a.type as SeaEffect;
  return [a.type, b.type].sort().join(',') === 'shark,swimmer' ? 'steal' : null;
}
/** Enumerates exact instances; never chooses which colour to protect for the player. */
export function seaPairs(cards: readonly SeaCard[]): [SeaCard, SeaCard][] {
  return cards.flatMap((a, i) =>
    cards
      .slice(i + 1)
      .filter((b) => seaPair(a, b))
      .map((b) => [a, b] as [SeaCard, SeaCard]),
  );
}
export interface SeaSettings {
  target: number;
  fixedRounds: number;
  turnSeconds: number;
  autoNext: boolean;
  startingPlayer: string | null;
}
export const DEFAULT_SEA_SETTINGS: SeaSettings = {
  target: 0,
  fixedRounds: 0,
  turnSeconds: 0,
  autoNext: false,
  startingPlayer: null,
};
export function checkedSeaSettings(raw: unknown = {}): SeaSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('Invalid settings');
  const r = { ...DEFAULT_SEA_SETTINGS, ...raw };
  for (const [k, max] of [
    ['target', 1000],
    ['fixedRounds', 100],
    ['turnSeconds', 600],
  ] as const)
    if (!Number.isInteger(r[k]) || r[k] < 0 || r[k] > max)
      throw new Error(`Invalid ${k}`);
  if (
    typeof r.autoNext !== 'boolean' ||
    (r.startingPlayer !== null &&
      (typeof r.startingPlayer !== 'string' || r.startingPlayer.length > 80))
  )
    throw new Error('Invalid settings');
  return {
    target: r.target,
    fixedRounds: r.fixedRounds,
    turnSeconds: r.turnSeconds,
    autoNext: r.autoNext,
    startingPlayer: r.startingPlayer,
  };
}
export type SeaPhase = 'LOBBY' | 'PLAY' | 'RESULTS' | 'COMPLETED';
export type SeaStep =
  | 'acquire'
  | 'draw-choice'
  | 'discard'
  | 'duos'
  | 'crab-pile'
  | 'crab-card'
  | 'steal';
export interface SeaAction {
  id: string;
  type: string;
  generation: number;
  revision: number;
  round: number;
  payload?: Record<string, unknown>;
}
export interface SeaResult {
  round: number;
  reason: 'stop' | 'last-chance' | 'exhausted' | 'mermaids';
  caller: string;
  betWon: boolean | null;
  scores: Record<string, SeaScore>;
  earned: Record<string, number>;
  totals: Record<string, number>;
}
export interface SeaEvent {
  id: number;
  type: string;
  actor: string | null;
  target?: string;
}
export interface SeaPlayer {
  playerId: string;
  nickname: string;
  role: 'HOST' | 'PLAYER';
  connected: boolean;
  hand: SeaCard[] | null;
  handCount: number;
  played: SeaCard[];
  protected: boolean;
  total: number;
  score: SeaScore | null;
}
export interface SeaView {
  gameType: 'sea-salt-paper';
  gameId: string;
  version: number;
  revision: number;
  generation: number;
  phase: SeaPhase;
  step: SeaStep;
  settings: SeaSettings;
  round: number;
  target: number;
  turn: string | null;
  players: SeaPlayer[];
  deckCount: number;
  discards: { count: number; top: SeaCard | null }[];
  drawn: SeaCard[] | null;
  discardCard: SeaCard | null;
  crabCards: SeaCard[] | null;
  privateNotice: {
    event: number;
    kind: 'received' | 'lost';
    card: SeaCard;
  } | null;
  lastChance: { caller: string; score: number; remaining: string[] } | null;
  deadline: number | null;
  paused: boolean;
  nextRoundAt: number | null;
  serverNow: number;
  events: SeaEvent[];
  result: SeaResult | null;
  history: SeaResult[];
  winners: string[];
  victory: 'score' | 'mermaids' | null;
  yourPlayerId: string | null;
  yourRole: 'HOST' | 'PLAYER' | 'DISPLAY';
  displayUrl?: string;
  endedReason: string | null;
}
