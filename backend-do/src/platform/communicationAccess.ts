import type { CommunicationPermissions } from '../../../shared/communication.js';
import type { RoomClients } from './transport.js';

export interface CommunicationMember { id: string; nickname: string; token: string; host: boolean; participating: boolean }
export function communicationMembers(players: Record<string, { playerId: string; nickname: string; token: string; role: string; participating?: boolean; pending?: boolean }>): CommunicationMember[] {
  return Object.values(players).map(p => ({ id: p.playerId, nickname: p.nickname, token: p.token, host: p.role === 'HOST', participating: p.participating !== false && p.pending !== true }));
}
export interface CommunicationAccess {
  // Read-only projection. Calling this must not tick rules, extend expiry or write a game value.
  roomId: string; identity: string; gameVersion: number; match: string; phase: string;
  lifecycle: 'active' | 'completed' | 'closed'; expiresAt: number; deadline: number | null; paused: boolean;
  members: CommunicationMember[]; clients: RoomClients;
  permissions(member: CommunicationMember): CommunicationPermissions;
  attention(member: CommunicationMember): boolean;
}
export function roomCommunicationAccess(input: Omit<CommunicationAccess, 'permissions' | 'attention'> & {
  freeText?: boolean; decisionMaker?: string | null; needsAttention?: (member: CommunicationMember) => boolean;
}): CommunicationAccess {
  return { ...input,
    permissions: member => ({ read: true, host: member.host, text: member.participating && input.freeText !== false,
      logistics: member.participating, reactions: member.participating && input.freeText !== false,
      reason: !member.participating ? 'Read-only participant' : input.freeText === false ? 'Only logistical messages during this phase' : '' }),
    attention: member => !input.paused && input.lifecycle === 'active' && member.participating && (input.needsAttention?.(member) ?? input.decisionMaker === member.id),
  };
}
