import type { SeaView } from '../../../../shared/seaSaltPaper';

export type Act = (
  type: string,
  payload?: Record<string, unknown>,
) => Promise<boolean>;
export const name = (s: SeaView, id?: string | null) =>
  s.players.find((p) => p.playerId === id)?.nickname ?? '';
