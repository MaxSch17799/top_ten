import { buoyHalves, type PompenTurn, type PompenView } from '../../../../shared/pompenOfVerzuipen';

export const nameOf = (s: PompenView, id: string) => s.players.find(p => p.playerId === id)?.nickname ?? 'Player';
/** Scores can be negative; use a real minus sign. */
export const signed = (value: number) => value < 0 ? `−${-value}` : String(value);
/** Everyone in the current game; latecomers wait outside it. */
export const seated = (s: PompenView) => s.players.filter(p => !p.waiting);

export const weatherLabel = (card: number) => {
  const halves = buoyHalves(card);
  return `Weather card ${card}${halves === 2 ? ', one lifebuoy' : halves === 1 ? ', half a lifebuoy' : ''}`;
};

/** What the flip cost, in words a first-time player can follow. */
export const verdicts = (s: PompenView, t: PompenTurn) => [
  ...t.drowned.map(id => `${nameOf(s, id)} has no lifebuoy left and drowns at water ${t.levels[id]}!`),
  ...t.lost.map(id => `${nameOf(s, id)} is at water ${t.levels[id]} and loses a lifebuoy.`),
];
