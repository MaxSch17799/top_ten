import { acceptsCommunication, type CommunicationAction, type CommunicationCommand, type CommunicationResult, type CommunicationSnapshot, type Reaction, type ReactionEvent } from '../../../shared/communication';
import { ApiError, isUncertainFailure } from '../lib/http';

type Transport = <T>(path: string, init?: RequestInit) => Promise<T>;
export interface ConversationView {
  snapshot: CommunicationSnapshot | null; receivedAt: number; open: boolean; quiet: boolean; unread: number;
  live: boolean; error: string; sessionExpired: boolean; pending: { command: CommunicationCommand; uncertain: boolean; expired?: boolean } | null;
  reactions: ReactionEvent[];
}
export class RoomConversation {
  private listeners = new Set<() => void>();
  private token: string | undefined;
  private generation = 0;
  private confirmed = new Set<string>();
  private fetching: Promise<void> | null = null;
  private seen = new Set<string>();
  private unreadIds = new Set<string>();
  private liveAfter = Infinity;
  private liveFloor = 0;
  private value: ConversationView;
  readonly roomId: string;
  private transport: Transport;
  constructor(roomId: string, transport: Transport, quiet = false) {
    this.roomId = roomId; this.transport = transport;
    this.value = { snapshot: null, receivedAt: 0, open: false, quiet, unread: 0, live: false, error: '', sessionExpired: false, pending: null, reactions: [] };
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.value;
  private update(patch: Partial<ConversationView>) { this.value = { ...this.value, ...patch }; for (const listener of this.listeners) listener(); }
  bind(token: string) {
    const generation = ++this.generation; this.token = token; this.fetching = null; this.seen.clear(); this.unreadIds.clear(); this.confirmed.clear();
    this.update({ snapshot: null, pending: null, unread: 0, error: '', sessionExpired: false, reactions: [], live: false });
    return () => { if (this.generation === generation) { this.generation++; this.token = undefined; this.update({ snapshot: null, pending: null, live: false, reactions: [] }); } };
  }
  private headers() { return { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` }; }
  setOpen(open: boolean) { if (open) this.unreadIds.clear(); this.update({ open, ...(open ? { unread: 0 } : {}) }); }
  setQuiet(quiet: boolean) { this.unreadIds.clear(); this.update({ quiet, unread: 0, reactions: [] }); }
  setLive(live: boolean) { this.liveAfter = Infinity; this.liveFloor = this.value.snapshot ? this.serverTime() : 0; this.update({ live, reactions: [] }); }
  visibility(visible: boolean) { this.liveAfter = Infinity; this.liveFloor = this.value.snapshot ? this.serverTime() : 0; this.update({ reactions: [] }); if (visible) void this.refresh(); }
  expireEffects(now: number) { const reactions = this.value.reactions.filter(r => r.expiresAt > this.serverTime(now)); if (reactions.length !== this.value.reactions.length) this.update({ reactions }); }
  serverTime(now = Date.now()) { return this.value.snapshot ? this.value.snapshot.serverNow + now - this.value.receivedAt : now; }
  private accept(next: CommunicationSnapshot) {
    if (next.roomId !== this.roomId || !acceptsCommunication(this.value.snapshot, next)) return;
    const first = !this.value.snapshot, newRoom = this.value.snapshot?.epoch !== next.epoch;
    if (newRoom) this.seen.clear();
    if (first || newRoom || this.value.quiet || this.value.open) this.unreadIds.clear();
    const retained = new Set(next.messages.map(m => m.id));
    for (const id of this.unreadIds) if (!retained.has(id)) this.unreadIds.delete(id);
    for (const message of next.messages) {
      if (!this.seen.has(message.id) && !first && !newRoom && !this.value.quiet && !this.value.open && message.playerId !== next.viewer.id) this.unreadIds.add(message.id);
      this.seen.add(message.id);
      if (message.playerId === next.viewer.id) this.confirmed.add(message.requestId);
    }
    if (this.seen.size > 300) this.seen = new Set(next.messages.map(m => m.id));
    if (this.confirmed.size > 300) this.confirmed = new Set(next.messages.filter(m => m.playerId === next.viewer.id).map(m => m.requestId));
    const pending = this.value.pending && !this.confirmed.has(this.value.pending.command.id) ? this.value.pending : null;
    this.update({ snapshot: next, receivedAt: Date.now(), unread: this.unreadIds.size, pending, error: '', sessionExpired: false });
    if (this.value.live && this.liveAfter === Infinity) this.liveAfter = Math.max(next.serverNow, this.liveFloor);
  }
  event(data: { type?: string; payload?: unknown }) {
    if (!this.token) return;
    if (data.type === 'COMMUNICATION_SYNC') this.accept(data.payload as CommunicationSnapshot);
    if (data.type === 'REACTION') {
      const event = data.payload as ReactionEvent;
      if (!this.value.live || this.value.quiet || typeof document !== 'undefined' && document.hidden || event.roomId !== this.roomId || event.at < this.liveAfter || event.expiresAt <= this.serverTime()) return;
      if (this.value.reactions.some(r => r.id === event.id)) return;
      this.update({ reactions: [...this.value.reactions.filter(r => r.expiresAt > this.serverTime()), event].slice(-3) });
    }
  }
  refresh(): Promise<void> {
    if (!this.token) return Promise.resolve();
    if (this.fetching) return this.fetching;
    const generation = this.generation;
    const operation = this.transport<CommunicationSnapshot>(`/api/game/${this.roomId}/communication`, { headers: this.headers(), signal: AbortSignal.timeout(12_000) })
      .then(snapshot => { if (generation === this.generation) this.accept(snapshot); })
      .catch(error => { if (generation === this.generation) this.update({ error: error instanceof Error ? error.message : 'Connection unavailable', sessionExpired: error instanceof ApiError && error.status === 401 }); })
      .finally(() => { if (generation === this.generation) this.fetching = null; });
    this.fetching = operation; return operation;
  }
  async send(action: CommunicationAction): Promise<boolean> {
    if (!this.token || this.value.pending) return false;
    const generation = this.generation;
    if (!this.value.snapshot || this.value.snapshot.requestDeadline <= this.serverTime() + 5000) await this.refresh();
    if (generation !== this.generation || this.value.pending) return false;
    const s = this.value.snapshot;
    if (!s) return false;
    return this.submit({ ...action, id: `c1.${s.requestDeadline}.${crypto.randomUUID()}`, epoch: s.epoch });
  }
  retry() {
    const pending = this.value.pending;
    if (!pending?.uncertain) return Promise.resolve(false);
    if (Number(pending.command.id.split('.')[1]) <= this.serverTime()) {
      this.update({ pending: { ...pending, uncertain: false, expired: true } });
      return Promise.resolve(false);
    }
    return this.submit(pending.command);
  }
  dismissExpired() {
    const pending = this.value.pending;
    if (!pending?.expired) return '';
    this.update({ pending: null, error: '' });
    return pending.command.type === 'text' ? pending.command.text : '';
  }
  private async submit(command: CommunicationCommand): Promise<boolean> {
    const generation = this.generation;
    this.update({ pending: { command, uncertain: false }, error: '' });
    try {
      const result = await this.transport<CommunicationResult>(`/api/game/${this.roomId}/communication`, {
        method: 'POST', headers: this.headers(), body: JSON.stringify(command), signal: AbortSignal.timeout(12_000),
      });
      if (generation !== this.generation) return false;
      this.confirmed.add(result.receipt.id); this.accept(result.snapshot);
      if (this.value.pending?.command.id === command.id) this.update({ pending: null, error: '' });
      return true;
    } catch (error) {
      if (generation !== this.generation) return false;
      if (this.confirmed.has(command.id)) return true;
      const expired = error instanceof ApiError && error.code === 'COMMUNICATION_EXPIRED';
      if (this.value.pending?.command.id === command.id) this.update({
        pending: expired ? { command, uncertain: false, expired: true } : isUncertainFailure(error) ? { command, uncertain: true } : null });
      await this.refresh();
      if (generation !== this.generation) return false;
      if (!this.confirmed.has(command.id)) this.update({ error: error instanceof Error ? error.message : 'Connection unavailable' });
      return this.confirmed.has(command.id);
    }
  }
  async react(reaction: Reaction) {
    if (!this.value.live || !this.value.snapshot?.permissions.reactions || !this.token) return;
    const generation = this.generation;
    try { await this.transport(`/api/game/${this.roomId}/communication`, { method: 'POST', headers: this.headers(), body: JSON.stringify({ type: 'reaction', reaction }), signal: AbortSignal.timeout(5000) }); }
    catch (error) { if (generation === this.generation) this.update({ error: error instanceof Error ? error.message : 'Reaction unavailable' }); }
  }
}
