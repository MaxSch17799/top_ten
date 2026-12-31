/** Initial schema fixture, not a claim of compatibility with pre-game revisions. */
import { writeFileSync } from 'node:fs';
import { addPlayer, applyAction, createState, serializeForPlayer, type StoredPlayer } from '../backend-do/src/pompenOfVerzuipen/engine.js';

const now = Date.UTC(2026, 11, 31, 10);
const player = (playerId: string, nickname: string, role: 'HOST' | 'PLAYER'): StoredPlayer => ({
  playerId, nickname, role, token: `fixture-pompen-${nickname.toLowerCase()}`, connected: false, disconnectedAt: now, waiting: false,
});
const host = player('A', 'Anna', 'HOST');
const state = createState('1234', host, 'fixture-pompen-display', {}, now, 7);
addPlayer(state, player('B', 'Ben', 'PLAYER'), now);
addPlayer(state, player('C', 'Cleo', 'PLAYER'), now);
const command = (type: string, id: string) => ({ id, type, generation: state.generation, round: state.round, turn: state.turn });
const act = (actor: string, type: string, payload: Record<string, unknown> = {}) =>
  applyAction(state, actor, { ...command(type, `fixture-pompen-${actor}-${type}-${state.round}-${state.turn}`), payload }, now);

// One whole flip, then a single private pick in the next turn, saved while paused.
act('A', 'start');
for (const id of ['A', 'B', 'C']) act(id, 'choose', { card: state.hands[id][0] });
act('A', 'continue');
act('B', 'choose', { card: state.hands.B[0] });
act('A', 'pause');

writeFileSync(
  'tests/fixtures/rooms/pompen-of-verzuipen.json',
  JSON.stringify(
    {
      source: { synthetic: true, description: 'Initial Pompen of verzuipen schema; one flip played and a private pick pending. Predates no pinned rollback baseline.' },
      now,
      key: 'pompen-of-verzuipen',
      gameType: 'pompen-of-verzuipen',
      state,
      actor: 'A',
      token: host.token,
      command: { route: 'action', body: command('resume', 'fixture-pompen-resume') },
      views: Object.fromEntries(['A', 'B', 'C', '$display'].map(id => [id, serializeForPlayer(state, id, now)])),
    },
    null,
    2,
  ) + '\n',
);
