import { useEffect, useRef, useState, useCallback } from 'react';
import { ServerMessage, ClientMessage, User, ChatMessage } from '../types';

export function useSocket(roomId: string, userName: string) {
  const [socket, setSocket] = useState<WebSocket | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [myId, setMyId] = useState<string>('');
  const [isLocked, setIsLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onSignal, setOnSignal] = useState<{ senderId: string; signal: any } | null>(null);

  useEffect(() => {
    if (!roomId) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}`);

    ws.onopen = () => {
      const joinMsg: ClientMessage = { type: 'join', roomId, name: userName };
      ws.send(JSON.stringify(joinMsg));
    };

    ws.onmessage = (event) => {
      const data: ServerMessage = JSON.parse(event.data);

      switch (data.type) {
        case 'room-joined':
          setMyId(data.userId);
          setUsers(data.users);
          setIsLocked(data.isLocked);
          break;
        case 'user-joined':
          setUsers((prev) => [...prev, { id: data.userId, name: data.name }]);
          break;
        case 'user-left':
          setUsers((prev) => prev.filter((u) => u.id !== data.userId));
          break;
        case 'chat':
          setMessages((prev) => [...prev, {
            userId: data.userId,
            name: data.name,
            text: data.text,
            targetId: (data as any).targetId,
            timestamp: data.timestamp
          }]);
          break;
        case 'signal':
          setOnSignal({ senderId: data.senderId, signal: data.signal });
          break;
        case 'room-lock-status':
          setIsLocked(data.locked);
          break;
        case 'error':
          setError(data.message);
          break;
      }
    };

    setSocket(ws);

    return () => {
      ws.close();
    };
  }, [roomId, userName]);

  const sendMessage = useCallback((text: string, targetId?: string) => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      const msg: ClientMessage = { type: 'chat', roomId, text, targetId };
      socket.send(JSON.stringify(msg));
    }
  }, [socket, roomId]);

  const toggleLock = useCallback((locked: boolean) => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      const msg: ClientMessage = { type: 'lock-room', roomId, locked };
      socket.send(JSON.stringify(msg));
    }
  }, [socket, roomId]);

  const sendSignal = useCallback((targetId: string, signal: any) => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      const msg: ClientMessage = { type: 'signal', targetId, signal };
      socket.send(JSON.stringify(msg));
    }
  }, [socket]);

  return { socket, users, messages, myId, isLocked, error, onSignal, sendMessage, sendSignal, toggleLock };
}
