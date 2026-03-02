export interface User {
  id: string;
  name: string;
}

export interface ChatMessage {
  userId: string;
  name: string;
  text: string;
  timestamp: number;
}

export type SignalData = any;

export type ServerMessage =
  | { type: "room-joined"; userId: string; users: User[]; isLocked: boolean }
  | { type: "user-joined"; userId: string; name: string }
  | { type: "user-left"; userId: string }
  | { type: "chat"; userId: string; name: string; text: string; targetId?: string; timestamp: number }
  | { type: "signal"; senderId: string; signal: SignalData }
  | { type: "room-lock-status"; locked: boolean }
  | { type: "error"; message: string };

export type ClientMessage =
  | { type: "join"; roomId: string; name: string }
  | { type: "chat"; roomId: string; text: string; targetId?: string }
  | { type: "signal"; targetId: string; signal: SignalData }
  | { type: "lock-room"; roomId: string; locked: boolean };
