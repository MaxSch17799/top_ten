import type { GameType } from '../../../shared/games';

interface GameListing {
  id: GameType;
  title: string;
  mark: string;
  description: string;
  players: string;
  kind: string;
  path: `/${string}`;
}

/** Homepage order and presentation; identifiers come from the shared contract. */
export const games = [
  {
    id: 'pompen-of-verzuipen', title: 'Pompen of verzuipen', mark: '⚓\uFE0E',
    description: 'The water is rising. Play your weather cards well and keep your lifebuoys dry.',
    players: '3–6 players · phones or TV', kind: 'Stay afloat', path: '/pompen-of-verzuipen',
  },
  {
    id: 'sea-salt-paper', title: 'Sea Salt & Paper', mark: '≈',
    description: 'A pocket ocean. A clever collection. Know when to stop, or give fate one last chance.',
    players: '2–4 players · phones or TV', kind: 'Collect & take a chance', path: '/sea-salt-paper',
  },
  {
    id: 'wikipedia-race', title: 'Wikipedia Race', mark: 'W↗',
    description: 'One starting point. A world of connections. Follow the links and find your way first.',
    players: '1–12 players · English or German', kind: 'Explore & race', path: '/wikipedia-race',
  },
  {
    id: 'skyjo', title: 'Skyjo', mark: '-2',
    description: 'A little mystery. A lower score. Flip, swap, and clear your way to victory.',
    players: '2–8 players · phones or TV', kind: 'Reveal & outsmart', path: '/skyjo',
  },
  {
    id: 'flip7', title: 'Flip 7', mark: '7',
    description: 'A little luck. A lot of nerve. Bank your points or risk it all for seven.',
    players: '2–12 players · phones or TV', kind: 'Push your luck', path: '/flip7',
  },
  {
    id: 'monopoly-deal', title: 'Monopoly Deal', mark: 'M',
    description: 'Build an empire. Make a little trouble. Three colors and one very good deal.',
    players: '2–5 players · together or online', kind: 'Collect & outsmart', path: '/monopoly-deal',
  },
  {
    id: 'uno', title: 'UNO', mark: '7',
    description: 'One card left. All eyes on you. Classic rules or your favorite chaos.',
    players: '2–10 players · together or online', kind: 'Match & outplay', path: '/uno',
  },
  {
    id: 'wavelength', title: 'Wavelength', mark: '◠',
    description: 'Read the room. Find the frequency.',
    players: '2–24 players · together or online', kind: 'Discuss & connect', path: '/wavelength',
  },
  {
    id: 'top10',
    title: 'Top 10',
    mark: '10',
    description: 'One secret number. A whole spectrum of ridiculous answers.',
    players: '2–10 players',
    kind: 'Rank & laugh',
    path: '/top10',
  },
  {
    id: 'just-one',
    title: 'Just One',
    mark: '1',
    description: 'Think together. Write alone. Make every unique clue count.',
    players: '3–7 · up to 10',
    kind: 'Cooperate & guess',
    path: '/just-one',
  },
  {
    id: 'sounds-fishy', title: 'Sounds Fishy', mark: '><>',
    description: 'One true answer. A sea of convincing lies. How far will you fish?',
    players: '4–10 players', kind: 'Bluff & fish', path: '/sounds-fishy',
  },
] as const satisfies readonly GameListing[];
