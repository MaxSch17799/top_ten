import { roomJson, broadcastViews, removeSocket, runSocketMutation, addSocket } from '../platform/transport.js';
import { commitRoom, RoomCommitError, reconnectClients } from '../platform/persistence.js';
import { roomCommunicationAccess, communicationMembers } from '../platform/communicationAccess.js';
import type { PompenAction } from '../../../shared/pompenOfVerzuipen.js';
import type { Env } from '../env.js';
import { generateShortId, generateToken, normalizeNickname } from '../utils.js';
import { trackUsageEvent } from '../usageMonitor.js';
import {
  addPlayer, applyAction, createState, expireState, GameError, nextDeadline, serializeForPlayer, setPresence,
  type PompenState, type StoredPlayer,
} from './engine.js';

const KEY = 'pompen-of-verzuipen';

/** Transport adapter only. Hands and the water deck stay in this server-side room value. */
export class PompenRoom {
  private state: PompenState | null = null;
  private loaded = false;
  private clients = new Map<string, Set<WebSocket>>();
  constructor(private ctx: DurableObjectState, private env: Env) {}

  async communication() {
    if (!(await this.exists())) return null;
    const s = this.state!;
    return roomCommunicationAccess({
      roomId: s.gameId, identity: s.displayToken, gameVersion: s.version, match: String(s.generation), phase: s.phase,
      lifecycle: s.phase === 'COMPLETED' ? (s.endedReason ? 'closed' : 'completed') : Date.now() >= s.expiresAt ? 'closed' : 'active',
      expiresAt: s.expiresAt, deadline: s.deadline, paused: s.pausedAt !== null,
      members: communicationMembers(Object.fromEntries(Object.entries(s.players).map(([id, p]) => [id, { ...p, pending: p.waiting }]))),
      clients: this.clients,
      needsAttention: member => s.phase === 'PLAY' && !s.drownedAt[member.id] && s.choices[member.id] === undefined && s.order.includes(member.id),
      freeText: true,
    });
  }

  async exists(): Promise<boolean> {
    if (!this.loaded) {
      this.state = (await this.ctx.storage.get<PompenState>(KEY)) ?? null;
      if (this.state) for (const p of Object.values(this.state.players)) setPresence(this.state, p.playerId, false);
      this.loaded = true;
    }
    return this.state !== null;
  }
  private invalidate() {
    this.state = null;
    this.loaded = false;
    reconnectClients(this.clients);
  }
  private json = roomJson;

  private async save(s: PompenState = this.state!): Promise<void> {
    const closed = s.phase === 'COMPLETED';
    await commitRoom(this.ctx.storage, KEY, s, closed ? null : Math.max(Date.now() + 1, nextDeadline(s)));
  }
  private track(type: 'GAME_CREATED' | 'GAME_STATE_CHANGED' | 'GAME_ENDED') {
    const s = this.state!;
    this.ctx.waitUntil(trackUsageEvent(this.env, {
      type, gameId: s.gameId,
      phase: s.phase === 'LOBBY' ? 'LOBBY' : s.phase === 'COMPLETED' ? 'ENDED' : 'ACTIVE',
      connectedPlayers: Object.values(s.players).filter(p => p.connected).length,
    }).catch(() => undefined));
  }
  private trackTransition(before: PompenState['phase'], after: PompenState['phase']) {
    const stage = (phase: PompenState['phase']) => phase === 'LOBBY' || phase === 'COMPLETED' ? phase : 'ACTIVE';
    if (stage(before) !== stage(after)) this.track(after === 'COMPLETED' ? 'GAME_ENDED' : 'GAME_STATE_CHANGED');
  }
  private broadcast() {
    broadcastViews(this.clients, id => serializeForPlayer(this.state!, id), id => id === '$display' || !!this.state!.players[id]);
  }

  private async expire() {
    if (!this.state) return;
    const next = structuredClone(this.state), before = next.phase;
    if (expireState(next)) {
      await this.save(next);
      this.state = next;
      this.broadcast();
      this.trackTransition(before, next.phase);
    }
  }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      try {
        if (await this.exists()) {
          await this.expire();
          await this.save();
        }
      } catch (error) {
        if (error instanceof RoomCommitError) this.invalidate();
        throw error;
      }
    });
  }
  async fetch(request: Request): Promise<Response> {
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        return await this.handle(request);
      } catch (e) {
        if (e instanceof RoomCommitError) {
          this.invalidate();
          return this.json(request, { error: 'ROOM_COMMIT_UNCERTAIN', message: e.message, retryable: true }, 503);
        }
        return this.json(request, { error: 'POMPEN_ACTION_FAILED', message: e instanceof Error ? e.message : 'Invalid request' }, e instanceof GameError ? e.status : 400);
      }
    });
  }

  private async body(request: Request): Promise<Record<string, unknown>> {
    const text = await request.text();
    if (text.length > 8192) throw new GameError('Request too large', 413);
    const body: unknown = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new GameError('Invalid request');
    return body as Record<string, unknown>;
  }

  private async handle(request: Request): Promise<Response> {
    await this.exists();
    const url = new URL(request.url);
    if (url.pathname === '/api/internal/create' && request.method === 'POST') {
      if (this.state) return this.json(request, { error: 'CODE_IN_USE' }, 409);
      const p = await this.body(request), nickname = normalizeNickname(String(p.hostNickname ?? ''));
      if (!nickname) throw new GameError('Enter a nickname');
      const host: StoredPlayer = {
        playerId: generateShortId(8), nickname, role: 'HOST', token: generateToken(48),
        connected: false, disconnectedAt: Date.now(), waiting: false,
      };
      const next = createState(String(p.gameId), host, generateToken(56), p.settings ?? {});
      await this.save(next);
      this.state = next;
      this.track('GAME_CREATED');
      return this.json(request, {
        gameType: KEY, gameId: next.gameId, hostToken: host.token, playerId: host.playerId,
        playerToken: host.token, role: 'HOST', joinPath: `/g/${next.gameId}`,
      });
    }
    if (!this.state) return this.json(request, { error: 'NOT_FOUND', message: 'Lobby not found' }, 404);
    await this.expire();
    const s = this.state!, match = url.pathname.match(/^\/api\/game\/([^/]+)\/([^/]+)$/);
    if (!match || match[1] !== s.gameId) return this.json(request, { error: 'NOT_FOUND' }, 404);
    const route = match[2];
    if (route === 'info' && request.method === 'GET') return this.json(request, { gameType: KEY, phase: s.phase });
    if (route === 'join' && request.method === 'POST') {
      const p = await this.body(request), nickname = normalizeNickname(String(p.nickname ?? ''));
      if (!nickname) throw new GameError('Enter a nickname');
      const next = structuredClone(s), player: StoredPlayer = {
        playerId: generateShortId(8), nickname, role: 'PLAYER', token: generateToken(48),
        connected: false, disconnectedAt: Date.now(), waiting: false,
      };
      addPlayer(next, player);
      await this.save(next);
      this.state = next;
      this.broadcast();
      return this.json(request, {
        gameType: KEY, playerId: player.playerId, playerToken: player.token,
        role: 'PLAYER', status: player.waiting ? 'PENDING' : 'ACTIVE',
      });
    }
    const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? url.searchParams.get('token');
    const player = Object.values(s.players).find(p => p.token === token), display = token === s.displayToken;
    if (!player && !display) throw new GameError('Your session is missing or expired', 401);
    const id = player?.playerId ?? '$display';
    if (route === 'state' && request.method === 'GET')
      return Number(url.searchParams.get('sinceVersion')) >= s.version
        ? this.json(request, null, 204)
        : this.json(request, serializeForPlayer(s, id));
    if (route === 'action' && request.method === 'POST') {
      const action = (await this.body(request)) as unknown as PompenAction;
      if (!player) throw new GameError('The shared display is read-only', 403);
      const next = structuredClone(s);
      if (!applyAction(next, player.playerId, action)) return this.json(request, { success: true, version: s.version });
      await this.save(next);
      this.state = next;
      this.broadcast();
      this.trackTransition(s.phase, next.phase);
      return this.json(request, { success: true, version: next.version });
    }
    if (route === 'ws' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const [client, server] = Object.values(new WebSocketPair());
      server.accept();
      const sockets = addSocket(this.clients, id, server);
      if (player) setPresence(s, player.playerId, true);
      s.version++;
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        runSocketMutation(this.ctx, async () => {
          if (!removeSocket(this.clients, id, sockets, server)) return;
          const live = this.state?.players[id];
          if (!live || live.connected === sockets.size > 0) return;
          setPresence(this.state!, id, sockets.size > 0);
          this.state!.version++;
          await this.save();
          this.broadcast();
        }, () => this.invalidate());
      };
      server.addEventListener('close', close);
      server.addEventListener('error', close);
      server.addEventListener('message', e => {
        if (e.data === '{"type":"PING"}') {
          try { server.send('{"type":"PONG"}'); }
          catch { close(); }
        }
      });
      await this.save();
      this.broadcast();
      return new Response(null, { status: 101, webSocket: client });
    }
    return this.json(request, { error: 'NOT_FOUND' }, 404);
  }
}
