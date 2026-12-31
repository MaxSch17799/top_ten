import { isGameType } from '../../shared/games.js';
import type { Env } from './env.js';
import { createAdapters, ROOM_PRECEDENCE, type RoomAdapter } from './registration.js';
import { SerialExecutor, registerSocketExecutor } from './platform/execution.js';
import { RoomCommunication } from './platform/communication.js';
import type { CommunicationAccess } from './platform/communicationAccess.js';
import { roomJson } from './platform/transport.js';
export type { Env } from './env.js';
export type { Phase, PlayerStatus, PlayerRole, GameEndReason, InactivityKind } from './top10/room.js';

/** Stable Cloudflare class. Ownership is resolved before invoking any creation path. */
export class GameDurableObject {
  private readonly rooms;
  private readonly execution = new SerialExecutor();
  private owner: Promise<RoomAdapter | null> | undefined;
  private readonly conversation: RoomCommunication;
  private access: CommunicationAccess | null = null;
  constructor(ctx: DurableObjectState, env: Env) {
    this.rooms = createAdapters(ctx, env);
    this.conversation = new RoomCommunication(ctx.storage);
    registerSocketExecutor(ctx, operation => this.execution.run(async () => {
      await this.captureCommunication(await this.resolveOwner());
      const result = await operation();
      await this.refreshCommunication(await this.resolveOwner());
      return result;
    }));
  }

  private async captureCommunication(owner: RoomAdapter | null) {
    if (this.access) return;
    try { this.access = await owner?.communication?.() ?? null; }
    catch { this.access = null; }
  }

  private async refreshCommunication(owner: RoomAdapter | null, explicitEnd = false) {
    try {
      const next = await owner?.communication?.() ?? null;
      if (next) await this.conversation.observe(next, this.access, explicitEnd && next.lifecycle !== 'active');
      this.access = next;
      return true;
    } catch { this.access = null; return false; /* Never serve a stale membership after recovery failure. */ }
  }

  private resolveOwner(): Promise<RoomAdapter | null> {
    this.owner ??= (async () => {
      for (const id of ROOM_PRECEDENCE) if (await this.rooms[id].exists()) return this.rooms[id];
      return null;
    })().catch(error => { this.owner = undefined; throw error; });
    return this.owner;
  }

  fetch(request: Request): Promise<Response> {
    return this.execution.run(async () => {
      if (request.method === 'OPTIONS') return this.rooms.top10.fetch(request);
      const owner = await this.resolveOwner();
      const path = new URL(request.url).pathname;
      if (/^\/api\/game\/[^/]+\/communication$/.test(path)) {
        if (!owner?.communication) return roomJson(request, { error: 'NOT_FOUND', message: 'Conversation unavailable' }, 404);
        try {
          if (!await this.refreshCommunication(owner)) return roomJson(request, { error: 'COMMUNICATION_UNCERTAIN', message: 'Conversation unavailable', retryable: true }, 503);
          if (!this.access || path.split('/')[3] !== this.access.roomId) return roomJson(request, { error: 'NOT_FOUND' }, 404);
          return this.conversation.fetch(request, this.access);
        } catch { return roomJson(request, { error: 'COMMUNICATION_UNCERTAIN', message: 'Conversation unavailable', retryable: true }, 503); }
      }
      if (new URL(request.url).pathname === '/api/internal/create') {
        if (owner) return new Response(JSON.stringify({ error: 'CODE_IN_USE' }), {
          status: 409, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': request.headers.get('Origin') ?? '*' },
        });
        const payload = await request.clone().json() as Record<string, unknown>;
        const room = this.rooms[isGameType(payload.gameType) ? payload.gameType : 'top10'];
        const response = await room.fetch(request);
        if (await room.exists()) this.owner = Promise.resolve(room);
        return response;
      }
      let ending = path.endsWith('/end');
      if (path.endsWith('/action') && request.method === 'POST') {
        try { ending = (await request.clone().json() as { type?: string }).type === 'end'; } catch { /* adapter validates malformed commands */ }
      }
      await this.captureCommunication(owner);
      const response = await (owner ?? this.rooms.top10).fetch(request);
      await this.refreshCommunication(owner, ending && (response.ok || response.status === 503));
      if (owner?.communication && path.endsWith('/info') && response.ok) {
        const data = await response.json() as Record<string, unknown>;
        return new Response(JSON.stringify({ ...data, communication: true }), { status: response.status, headers: response.headers });
      }
      return response;
    });
  }

  alarm(): Promise<void> {
    return this.execution.run(async () => {
      const owner = await this.resolveOwner() ?? this.rooms.top10;
      await this.captureCommunication(owner);
      await owner.alarm(); await this.refreshCommunication(owner);
    });
  }
}
