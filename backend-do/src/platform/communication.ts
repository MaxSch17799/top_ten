import { LOGISTICS, REACTIONS, type CommunicationCommand, type CommunicationPermissions, type CommunicationReceipt, type CommunicationSnapshot, type ConversationMessage, type ReactionEvent } from '../../../shared/communication.js';
import type { CommunicationAccess, CommunicationMember } from './communicationAccess.js';
import { roomJson } from './transport.js';

export const COMMUNICATION_KEY = 'platform:communication:v1';
const WINDOW = 120_000, DAY = 24 * 60 * 60_000;
interface Bucket { tokens: number; at: number }
interface Receipt { actor: string; id: string; digest: string; expires: number; receipt: CommunicationReceipt; host: boolean }
interface Conversation {
  identity: string; epoch: string; revision: number;
  settings: { text: boolean; reactions: boolean; revision: number };
  messages: ConversationMessage[]; receipts: Receipt[]; limits: Record<string, Bucket>;
  completedAt: number | null; completedMatch: string | null; explicitlyClosed: boolean;
}
class CommunicationError extends Error { constructor(message: string, public status = 400, public code = 'COMMUNICATION_REJECTED', public retryAfter = 0) { super(message); } }
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
function need(value: unknown, message: string, status = 400, code?: string): asserts value { if (!value) throw new CommunicationError(message, status, code); }
function admit(limits: Record<string, Bucket>, key: string, rate: number, burst: number, now: number) {
  const old = Object.hasOwn(limits, key) ? limits[key] : { tokens: burst, at: now };
  const tokens = Math.min(burst, old.tokens + Math.max(0, now - old.at) * rate / 1000);
  if (tokens < 1) throw new CommunicationError('Please wait before sending again', 429, 'COMMUNICATION_RATE_LIMIT', Math.ceil((1 - tokens) / rate));
  limits[key] = { tokens: tokens - 1, at: now };
}
const digest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), v => v.toString(16).padStart(2, '0')).join('');

/** One service per existing DO; caller serializes it with games and socket callbacks. */
export class RoomCommunication {
  private state: Conversation | null | undefined;
  private stream = crypto.randomUUID();
  private view = 0;
  private broadcastStamp = '';
  private reactions = new Map<string, number>();
  private reactionRoom: Bucket = { at: 0, tokens: 3 };
  constructor(private storage: DurableObjectStorage) {}
  private async load(access: CommunicationAccess, create = false) {
    if (this.state === undefined) this.state = await this.storage.get<Conversation>(COMMUNICATION_KEY) ?? null;
    const identity = await digest(access.identity);
    if (this.state && this.state.identity !== identity) this.state = null;
    if (!this.state && create) {
      this.state = { identity, epoch: crypto.randomUUID(), revision: 0, settings: { text: true, reactions: true, revision: 0 },
        messages: [], receipts: [], limits: {}, completedAt: null, completedMatch: null, explicitlyClosed: false };
      if (access.lifecycle === 'completed') { this.state.completedAt = 0; this.state.completedMatch = access.match; }
      await this.save(this.state);
    }
    return this.state;
  }
  private async save(next: Conversation) {
    need(bytes(next) <= 288 * 1024, 'Conversation storage is busy. Try again shortly.', 429);
    try {
      await this.storage.transaction(async tx => { await tx.put(COMMUNICATION_KEY, structuredClone(next)); });
      this.state = next;
    } catch {
      this.state = undefined;
      throw new CommunicationError('Could not confirm delivery. Retry the same message.', 503, 'COMMUNICATION_UNCERTAIN');
    }
  }
  private prune(next: Conversation, now: number) {
    next.messages = next.messages.filter(m => m.at > now - DAY);
    while (next.messages.length > 80 || bytes(next.messages) > 64 * 1024) next.messages.shift();
    next.receipts = next.receipts.filter(r => r.expires > now);
    next.limits = Object.fromEntries(Object.entries(next.limits).filter(([, b]) => b.at > now - WINDOW));
  }
  private permissions(access: CommunicationAccess, member: CommunicationMember, now: number): CommunicationPermissions {
    const permissions = access.permissions(member), s = this.state!;
    const closed = access.lifecycle === 'closed' || s.explicitlyClosed ||
      (access.lifecycle === 'active' && now >= access.expiresAt) ||
      (access.lifecycle === 'completed' && (s.completedAt === null || now >= s.completedAt + 30 * 60_000));
    const reason = closed ? 'Room conversation has ended' : !s.settings.text ? 'Text chat is off by host' : permissions.reason;
    return { ...permissions, text: permissions.text && s.settings.text && !closed,
      logistics: permissions.logistics && s.settings.text && !closed,
      reactions: permissions.reactions && s.settings.reactions && !closed, reason };
  }
  private snapshot(access: CommunicationAccess, member: CommunicationMember, now: number): CommunicationSnapshot {
    const s = this.state!;
    return { roomId: access.roomId, epoch: s.epoch, stream: this.stream, view: ++this.view, revision: s.revision, gameVersion: access.gameVersion,
      serverNow: now, requestDeadline: now + WINDOW, phase: access.phase, deadline: access.deadline, paused: access.paused,
      attention: access.attention(member), viewer: { id: member.id, nickname: member.nickname }, permissions: this.permissions(access, member, now),
      settings: { ...s.settings }, messages: s.messages.filter(m => m.at > now - DAY).map(m => ({ ...m })) };
  }
  async observe(access: CommunicationAccess, previous?: CommunicationAccess | null, explicitEnd = false) {
    const stored = await this.load(access);
    if (!stored) return;
    const next = structuredClone(stored);
    if (access.lifecycle === 'active') { next.completedAt = null; next.completedMatch = null; next.explicitlyClosed = false; }
    else if (access.lifecycle === 'completed' && next.completedMatch !== access.match) {
      next.completedMatch = access.match;
      next.completedAt = previous?.lifecycle === 'active' ? Date.now() : 0;
    }
    if (explicitEnd || access.lifecycle === 'closed') next.explicitlyClosed = true;
    if (JSON.stringify(next) !== JSON.stringify(stored)) { next.revision++; await this.save(next); }
    this.broadcast(access);
  }
  private send(socket: WebSocket, value: unknown) { try { socket.send(JSON.stringify(value)); } catch { /* persisted state remains committed */ } }
  private broadcast(access: CommunicationAccess) {
    if (!this.state) return;
    const stamp = `${this.state.epoch}:${this.state.revision}:${access.gameVersion}`;
    if (stamp === this.broadcastStamp) return;
    this.broadcastStamp = stamp;
    for (const member of access.members) {
      const sockets = access.clients.get(member.id);
      if (!sockets?.size) continue;
      const payload = this.snapshot(access, member, Date.now());
      for (const socket of sockets) this.send(socket, { type: 'COMMUNICATION_SYNC', payload });
    }
  }
  private async command(access: CommunicationAccess, member: CommunicationMember, raw: unknown, now: number) {
    need(raw && typeof raw === 'object' && !Array.isArray(raw), 'Invalid communication command');
    const a = raw as CommunicationCommand;
    need(typeof a.id === 'string' && /^c1\.\d{13}\.[a-f0-9-]{36}$/.test(a.id), 'Invalid message request ID');
    const expires = Number(a.id.split('.')[1]);
    need(expires > now && expires <= now + WINDOW, 'Message retry window expired. Delivery can no longer be reconfirmed.', 409, 'COMMUNICATION_EXPIRED');
    need(a.epoch === this.state!.epoch, 'The room conversation changed. Refresh before sending.', 409);
    const hash = await digest(JSON.stringify(a));
    const duplicate = this.state!.receipts.find(r => r.actor === member.id && r.id === a.id);
    if (duplicate) {
      need(duplicate.digest === hash, 'Request ID already used for a different command', 409);
      return { receipt: duplicate.receipt, snapshot: this.snapshot(access, member, now) };
    }
    const p = this.permissions(access, member, now), next = structuredClone(this.state!);
    this.prune(next, now);
    const hostCommand = a.type === 'settings' || a.type === 'clear';
    need(next.receipts.filter(r => r.host === hostCommand).length < (hostCommand ? 128 : 256), 'Message receipts are busy. Try again shortly.', 429);
    const receipt: CommunicationReceipt = { id: a.id };
    if (hostCommand) {
      need(p.host, 'Only the current host can change communication settings', 403);
      admit(next.limits, '$host', 1, 2, now);
      if (a.type === 'settings') {
        need(a.expectedRevision === next.settings.revision, 'Communication settings changed. Try again.', 409);
        need(typeof a.text === 'boolean' && typeof a.reactions === 'boolean', 'Invalid communication settings');
        next.settings = { text: a.text, reactions: a.reactions, revision: next.settings.revision + 1 };
      } else next.messages = [];
    } else {
      need(a.type === 'text' || a.type === 'logistics', 'Unknown communication command');
      need(a.type === 'text' ? p.text : p.logistics, p.reason || 'Sending is unavailable', 403);
      if (a.type === 'text') need(typeof a.text === 'string' && a.text.trim().length > 0 && Array.from(a.text).length <= 300, 'Message must contain 1–300 characters');
      else need(LOGISTICS.includes(a.logistics), 'Unknown logistical message');
      admit(next.limits, member.id, .5, 2, now); admit(next.limits, '$room', 2, 4, now);
      receipt.messageId = crypto.randomUUID();
      next.messages.push({ id: receipt.messageId, requestId: a.id, playerId: member.id, nickname: member.nickname, at: now,
        ...(a.type === 'text' ? { text: a.text.trim() } : { logistics: a.logistics }) });
    }
    next.revision++;
    const entry: Receipt = { actor: member.id, id: a.id, digest: hash, expires, receipt, host: hostCommand };
    need(bytes(entry) <= 512, 'Invalid request metadata');
    next.receipts.push(entry); this.prune(next, now);
    need(bytes(next.receipts) <= 192 * 1024, 'Message receipts are busy. Try again shortly.', 429);
    await this.save(next);
    this.broadcast(access);
    return { receipt, snapshot: this.snapshot(access, member, now) };
  }
  private react(access: CommunicationAccess, member: CommunicationMember, raw: Record<string, unknown>, now: number) {
    for (const [id, at] of this.reactions) if (now - at >= 3000) this.reactions.delete(id);
    need(this.permissions(access, member, now).reactions, 'Reactions are unavailable', 403);
    need(REACTIONS.includes(raw.reaction as never), 'Unknown reaction');
    need(now - (this.reactions.get(member.id) ?? 0) >= 3000, 'Please wait before reacting again', 429);
    const limits = { room: { ...this.reactionRoom } }; admit(limits, 'room', 2, 3, now); this.reactionRoom = limits.room;
    this.reactions.set(member.id, now);
    const event: ReactionEvent = { roomId: access.roomId, id: crypto.randomUUID(), playerId: member.id, nickname: member.nickname,
      reaction: raw.reaction as ReactionEvent['reaction'], at: now, expiresAt: now + 3000 };
    for (const recipient of access.members) for (const socket of access.clients.get(recipient.id) ?? []) this.send(socket, { type: 'REACTION', payload: event });
    return { ok: true };
  }
  async fetch(request: Request, access: CommunicationAccess): Promise<Response> {
    try {
      const url = new URL(request.url);
      const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? request.headers.get('X-Player-Token') ?? url.searchParams.get('token');
      const member = access.members.find(m => m.token === token);
      need(member, 'Your saved session is missing or expired', 401);
      need(access.permissions(member).read, 'Conversation is unavailable', 403);
      await this.load(access, true);
      const now = Date.now();
      if (request.method === 'GET') return roomJson(request, this.snapshot(access, member, now));
      need(request.method === 'POST', 'Unsupported communication method', 405);
      const body = await this.readBody(request);
      let raw: unknown; try { raw = JSON.parse(body); } catch { throw new CommunicationError('Invalid JSON'); }
      if ((raw as { type?: unknown })?.type === 'reaction') return roomJson(request, this.react(access, member, raw as Record<string, unknown>, now));
      return roomJson(request, await this.command(access, member, raw, now));
    } catch (error) {
      const e = error instanceof CommunicationError ? error : new CommunicationError('Communication is temporarily unavailable', 503, 'COMMUNICATION_UNCERTAIN');
      const response = roomJson(request, { error: e.code, message: e.message, retryable: e.status >= 500, retryAfter: e.retryAfter }, e.status);
      if (e.status === 429) response.headers.set('Retry-After', String(e.retryAfter || 2));
      return response;
    }
  }

  private async readBody(request: Request) {
    need(Number(request.headers.get('Content-Length') ?? 0) <= 4096, 'Message request is too large', 413);
    const reader = request.body?.getReader();
    if (!reader) return '';
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4096) { void reader.cancel(); throw new CommunicationError('Message request is too large', 413); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const buffer = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder().decode(buffer);
  }
}
