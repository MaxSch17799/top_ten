/** Initial schema fixture, not a claim of compatibility with pre-game revisions. */
import { writeFileSync } from 'node:fs';
import {
  createState,
  applyAction,
  serializeForPlayer,
} from '../backend-do/src/seaSaltPaper/engine.js';
const now = Date.UTC(2026, 10, 17, 10),
  host = {
    playerId: 'A',
    nickname: 'Anna',
    role: 'HOST' as const,
    token: 'fixture-sea-host',
    connected: false,
    disconnectedAt: now,
  };
const state = createState(
  '1234',
  host,
  'fixture-sea-display',
  { startingPlayer: 'A' },
  now,
);
state.players.B = {
  ...host,
  playerId: 'B',
  nickname: 'Ben',
  role: 'PLAYER',
  token: 'fixture-sea-guest',
};
state.order.push('B');
const command = (type: string, id: string) => ({
  id,
  type,
  generation: state.generation,
  revision: state.revision,
  round: state.round,
});
applyAction(state, 'A', command('start', 'fixture-sea-start'), now, () => 0);
applyAction(state, 'A', command('draw', 'fixture-sea-draw'), now, () => 0);
state.pausedAt = now;
writeFileSync(
  'tests/fixtures/rooms/sea-salt-paper.json',
  JSON.stringify(
    {
      source: {
        synthetic: true,
        description:
          'Initial Sea Salt & Paper schema v1; private pending draw. Predates no pinned rollback baseline.',
      },
      now,
      key: 'sea-salt-paper',
      gameType: 'sea-salt-paper',
      state,
      actor: 'A',
      token: host.token,
      command: {
        route: 'action',
        body: command('resume', 'fixture-sea-resume'),
      },
      views: Object.fromEntries(
        ['A', 'B', '$display'].map((id) => [
          id,
          serializeForPlayer(state, id, now),
        ]),
      ),
    },
    null,
    2,
  ) + '\n',
);
