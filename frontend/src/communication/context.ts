import { createContext } from 'react';
import type { RoomConversation } from './channel';
export const RoomConversationContext = createContext<RoomConversation | null>(null);
