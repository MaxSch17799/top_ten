/** Public room conversation contract. No game state or server credentials. */
export const REACTIONS = ['happy', 'laugh', 'sad', 'frustrated', 'celebrate', 'applause'] as const;
export type Reaction = typeof REACTIONS[number];
export const LOGISTICS = ['brb', 'connection', 'ready', 'rules'] as const;
export type Logistics = typeof LOGISTICS[number];
export const REACTION_SYMBOLS: Record<Reaction, string> = { happy: '😊', laugh: '😂', sad: '😢', frustrated: '😤', celebrate: '🎉', applause: '👏' };
export const LOGISTICS_TEXT: Record<Logistics, string> = { brb: 'Be right back', connection: 'Connection trouble', ready: 'Ready', rules: 'Please explain the rules' };
export interface ConversationMessage {
  id: string; requestId: string; playerId: string; nickname: string; at: number;
  text?: string; logistics?: Logistics;
}
export interface CommunicationPermissions {
  read: boolean; text: boolean; logistics: boolean; reactions: boolean; host: boolean; reason: string;
}
export interface CommunicationSnapshot {
  roomId: string; epoch: string; stream: string; view: number; revision: number; gameVersion: number;
  serverNow: number; requestDeadline: number; phase: string; deadline: number | null; paused: boolean; attention: boolean;
  viewer: { id: string; nickname: string }; permissions: CommunicationPermissions;
  settings: { text: boolean; reactions: boolean; revision: number };
  messages: ConversationMessage[];
}
export interface ReactionEvent {
  roomId: string; id: string; playerId: string; nickname: string; reaction: Reaction; at: number; expiresAt: number;
}
export type CommunicationAction =
  | { type: 'text'; text: string }
  | { type: 'logistics'; logistics: Logistics }
  | { type: 'settings'; expectedRevision: number; text: boolean; reactions: boolean }
  | { type: 'clear' };
export type CommunicationCommand = CommunicationAction & { id: string; epoch: string };
export interface CommunicationReceipt { id: string; messageId?: string }
export interface CommunicationResult { receipt: CommunicationReceipt; snapshot: CommunicationSnapshot }

/** Both channels are monotonic; older HTTP responses must not restore cleared history/permissions. */
export function acceptsCommunication(current: CommunicationSnapshot | null, next: CommunicationSnapshot): boolean {
  if (!current) return true;
  if (current.roomId !== next.roomId) return false;
  if (current.stream === next.stream) return next.view >= current.view;
  return next.revision >= current.revision && next.gameVersion >= current.gameVersion && next.serverNow >= current.serverNow;
}
