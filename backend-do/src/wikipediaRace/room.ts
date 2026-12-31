import type { WikiAction } from '../../../shared/wikipediaRace.js';
import type { Env } from '../env.js';
import { generateShortId, generateToken, normalizeNickname } from '../utils.js';
import { trackUsageEvent } from '../usageMonitor.js';
import { addSocket, broadcastViews, removeSocket, roomJson, runSocketMutation } from '../platform/transport.js';
import { commitRoom, reconnectClients, RoomCommitError } from '../platform/persistence.js';
import { roomCommunicationAccess, communicationMembers } from '../platform/communicationAccess.js';
import { applyAction, createState, expireState, nextDeadline, serializeForPlayer, type StoredPlayer, type WikiState } from './engine.js';
import { getArticle, WikiError } from './articles.js';

/** GameDurableObject's shared executor serializes HTTP, alarms, and socket mutations. */
export class WikipediaRaceRoom {
  private state: WikiState | null = null;
  private loaded = false;
  private clients = new Map<string, Set<WebSocket>>();
  constructor(private ctx: DurableObjectState, private env: Env) {}
  async exists() {
    if (!this.loaded) {
      const stored = await this.ctx.storage.get<WikiState | { format: 'wiki-chunks-v1'; count: number }>('wikipedia-race');
      if (stored && 'format' in stored) {
        let json = ''; for (let i = 0; i < stored.count; i++) { const part = await this.ctx.storage.get<string>(`wiki-part-${i}`); if (typeof part !== 'string') throw new Error('Incomplete saved Wikipedia race'); json += part; }
        this.state = JSON.parse(json) as WikiState;
      } else this.state = stored ?? null;
      if (this.state) for (const p of Object.values(this.state.players)) p.connected = false;
      this.loaded = true;
    }
    return this.state !== null;
  }
  async communication() {
    if (!await this.exists()) return null;
    const s = this.state!;
    return roomCommunicationAccess({ roomId: s.gameId, identity: `wiki-${s.gameId}-${s.generation}`, gameVersion: s.version,
      match: String(s.generation), phase: s.phase, lifecycle: s.phase === 'COMPLETED' ? 'completed' : 'active', expiresAt: s.expiresAt,
      deadline: s.deadline, paused: s.pausedAt !== null, members: communicationMembers(s.players), clients: this.clients,
      needsAttention: () => s.phase === 'READY', freeText: !['COUNTDOWN', 'RACING'].includes(s.phase) });
  }
  private invalidate() { this.state = null; this.loaded = false; reconnectClients(this.clients); }
  private async save(s = this.state!) {
    const json = JSON.stringify(s);
    if (new TextEncoder().encode(json).length < 96_000) { await commitRoom(this.ctx.storage, 'wikipedia-race', s, nextDeadline(s)); return; }
    // A long multiplayer tournament can exceed the DO per-value limit. Keep the
    // manifest, bounded string parts, and alarm in the same durable transaction.
    const parts: Record<string, string> = {}; let count = 0;
    for (let offset = 0; offset < json.length; offset += 16000) parts[`wiki-part-${count++}`] = json.slice(offset, offset + 16000);
    await commitRoom(this.ctx.storage, 'wikipedia-race', { format: 'wiki-chunks-v1', count }, nextDeadline(s), parts);
  }
  private broadcast() { broadcastViews(this.clients, id => serializeForPlayer(this.state!, id), id => !!this.state!.players[id]); }
  private track(type: 'GAME_CREATED' | 'GAME_STATE_CHANGED' | 'GAME_ENDED') {
    const s = this.state!;
    this.ctx.waitUntil(trackUsageEvent(this.env, { type, gameId: s.gameId, phase: s.phase === 'LOBBY' || s.phase === 'READY' ? 'LOBBY' : s.phase === 'COMPLETED' ? 'ENDED' : 'ACTIVE', connectedPlayers: Object.values(s.players).filter(p => p.connected).length }).catch(() => undefined));
  }
  private async expire() {
    if (!this.state) return;
    const next = structuredClone(this.state);
    if (expireState(next)) { await this.save(next); this.state = next; this.broadcast(); this.track(next.phase === 'COMPLETED' ? 'GAME_ENDED' : 'GAME_STATE_CHANGED'); }
  }
  async alarm() {
    try { if (await this.exists()) { await this.expire(); await this.save(); } }
    catch (e) { if (e instanceof RoomCommitError) this.invalidate(); throw e; }
  }
  async fetch(request: Request): Promise<Response> {
    try { return await this.handle(request); }
    catch (e) {
      if (e instanceof RoomCommitError) { this.invalidate(); return roomJson(request, { error: 'ROOM_COMMIT_UNCERTAIN', message: e.message, retryable: true }, 503); }
      const response = roomJson(request, { error: 'WIKIPEDIA_RACE_FAILED', message: e instanceof Error ? e.message : 'Invalid request' }, e instanceof WikiError ? e.status : 400);
      if (e instanceof WikiError && e.retryAfter) response.headers.set('Retry-After', String(e.retryAfter));
      return response;
    }
  }
  private async body(request: Request) {
    const text = await request.text(); if (text.length > 8192) throw new WikiError('Request too large', 413);
    const body = JSON.parse(text); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new WikiError('Invalid request');
    return body as Record<string, unknown>;
  }
  private async handle(request: Request): Promise<Response> {
    await this.exists();
    const url = new URL(request.url);
    if (url.pathname === '/api/internal/create' && request.method === 'POST') {
      if (this.state) return roomJson(request, { error: 'CODE_IN_USE' }, 409);
      const body = await this.body(request), nickname = normalizeNickname(String(body.hostNickname ?? ''));
      if (!nickname) throw new WikiError('Enter a nickname');
      const host: StoredPlayer = { playerId: generateShortId(8), nickname, role: 'HOST', token: generateToken(48), connected: false };
      const next = createState(String(body.gameId), host, body.settings ?? {});
      await this.save(next); this.state = next; this.track('GAME_CREATED');
      return roomJson(request, { gameType: 'wikipedia-race', gameId: next.gameId, hostToken: host.token, playerId: host.playerId, playerToken: host.token, role: 'HOST', joinPath: `/g/${next.gameId}` });
    }
    if (!this.state) return roomJson(request, { error: 'NOT_FOUND', message: 'Lobby not found' }, 404);
    await this.expire();
    const s = this.state!, match = url.pathname.match(/^\/api\/game\/([^/]+)\/([^/]+)$/);
    if (!match || match[1] !== s.gameId) return roomJson(request, { error: 'NOT_FOUND' }, 404);
    const route = match[2];
    if (route === 'info' && request.method === 'GET') return roomJson(request, { gameType: 'wikipedia-race', phase: s.phase });
    if (route === 'join' && request.method === 'POST') {
      if (!['LOBBY', 'READY'].includes(s.phase)) throw new WikiError('This race has started. Reconnect with your original browser or wait for the next lobby.', 409);
      if (s.order.length >= 12) throw new WikiError('The lobby is full (12 players)', 409);
      const body = await this.body(request), nickname = normalizeNickname(String(body.nickname ?? ''));
      if (!nickname) throw new WikiError('Enter a nickname');
      if (Object.values(s.players).some(p => p.nickname.toLocaleLowerCase() === nickname.toLocaleLowerCase())) throw new WikiError('That nickname is already in use');
      const p: StoredPlayer = { playerId: generateShortId(8), nickname, role: 'PLAYER', token: generateToken(48), connected: false };
      const next = structuredClone(s); next.players[p.playerId] = p; next.order.push(p.playerId); next.version++; next.revision++;
      await this.save(next); this.state = next; this.broadcast();
      return roomJson(request, { gameType: 'wikipedia-race', playerId: p.playerId, playerToken: p.token, role: 'PLAYER', status: 'ACTIVE' });
    }
    const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? url.searchParams.get('token');
    const player = Object.values(s.players).find(p => p.token === token);
    if (!player) throw new WikiError('Your session is missing or expired', 401);
    const id = player.playerId;
    if (route === 'state' && request.method === 'GET') return Number(url.searchParams.get('sinceVersion')) >= s.version ? roomJson(request, null, 204) : roomJson(request, serializeForPlayer(s, id));
    if (route === 'article' && request.method === 'GET') {
      // The client cannot request arbitrary titles or revisions through this endpoint.
      const page = s.runs[id]?.route.at(-1) ?? (s.phase === 'COUNTDOWN' ? s.start : null);
      if (!page) throw new WikiError('Your article is not available yet', 409);
      return roomJson(request, await getArticle(s.settings.language, page.title, page.revision));
    }
    if (route === 'action' && request.method === 'POST') {
      const action = await this.body(request) as unknown as WikiAction, next = structuredClone(s);
      const changed = await applyAction(next, id, action);
      if (changed) { await this.save(next); this.state = next; this.broadcast(); if (next.phase !== s.phase) this.track(next.phase === 'COMPLETED' ? 'GAME_ENDED' : 'GAME_STATE_CHANGED'); }
      return roomJson(request, { success: true, version: this.state!.version });
    }
    if (route === 'ws' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const [client, server] = Object.values(new WebSocketPair()); server.accept();
      const sockets = addSocket(this.clients, id, server); player.connected = true; s.version++;
      let closed = false;
      const close = () => {
        if (closed) return; closed = true;
        runSocketMutation(this.ctx, async () => {
          if (!removeSocket(this.clients, id, sockets, server)) return;
          const live = this.state?.players[id]; if (!live || live.connected === (sockets.size > 0)) return;
          live.connected = sockets.size > 0; this.state!.version++; await this.save(); this.broadcast();
        }, () => this.invalidate());
      };
      server.addEventListener('close', close); server.addEventListener('error', close);
      server.addEventListener('message', event => { if (event.data === '{"type":"PING"}') { try { server.send('{"type":"PONG"}'); } catch { close(); } } });
      await this.save(); this.broadcast(); return new Response(null, { status: 101, webSocket: client });
    }
    return roomJson(request, { error: 'NOT_FOUND' }, 404);
  }
}
