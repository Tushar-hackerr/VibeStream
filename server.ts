import express from "express";
import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { v4 as uuidv4 } from "uuid";

async function startServer() {
  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ server });

  const PORT = 3000;

  // RoomID -> { participants: Set<WebSocket>, locked: boolean }
  const rooms = new Map<string, { participants: Set<WebSocket>; locked: boolean }>();
  // WebSocket -> User Info
  const clients = new Map<WebSocket, { id: string; name: string; roomId: string | null }>();

  wss.on("connection", (ws) => {
    const userId = uuidv4();
    clients.set(ws, { id: userId, name: `User-${userId.slice(0, 4)}`, roomId: null });

    ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString());
        const clientInfo = clients.get(ws);
        if (!clientInfo) return;

        switch (message.type) {
          case "join": {
            const { roomId, name } = message;
            clientInfo.name = name || clientInfo.name;
            clientInfo.roomId = roomId;

            if (!rooms.has(roomId)) {
              rooms.set(roomId, { participants: new Set(), locked: false });
            }

            const room = rooms.get(roomId)!;
            if (room.locked) {
              ws.send(JSON.stringify({ type: "error", message: "This room is locked by the host." }));
              return;
            }

            room.participants.add(ws);

            // Notify others in the room
            room.participants.forEach((client) => {
              if (client !== ws && client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({
                  type: "user-joined",
                  userId: clientInfo.id,
                  name: clientInfo.name
                }));
              }
            });

            // Send current users list to the new user
            const users = Array.from(room.participants)
              .filter(c => c !== ws && clients.has(c))
              .map(c => ({ id: clients.get(c)!.id, name: clients.get(c)!.name }));
            
            ws.send(JSON.stringify({ 
              type: "room-joined", 
              userId: clientInfo.id, 
              users,
              isLocked: room.locked 
            }));
            break;
          }

          case "lock-room": {
            const { roomId, locked } = message;
            const room = rooms.get(roomId);
            if (room) {
              room.locked = locked;
              room.participants.forEach((client) => {
                if (client.readyState === WebSocket.OPEN) {
                  client.send(JSON.stringify({ type: "room-lock-status", locked }));
                }
              });
            }
            break;
          }

          case "chat": {
            const { roomId, text, targetId } = message;
            const room = rooms.get(roomId);
            if (room) {
              const chatMsg = JSON.stringify({
                type: "chat",
                userId: clientInfo.id,
                name: clientInfo.name,
                text,
                targetId, // If present, it's a private message
                timestamp: Date.now()
              });

              if (targetId) {
                // Private message: Send only to target and self
                for (const [client, info] of clients.entries()) {
                  if ((info.id === targetId || info.id === clientInfo.id) && client.readyState === WebSocket.OPEN) {
                    client.send(chatMsg);
                  }
                }
              } else {
                // Group message: Send to all in room
                room.participants.forEach((client) => {
                  if (client.readyState === WebSocket.OPEN) {
                    client.send(chatMsg);
                  }
                });
              }
            }
            break;
          }

          case "signal": {
            const { targetId, signal } = message;
            // Find the target client and forward the signal
            for (const [client, info] of clients.entries()) {
              if (info.id === targetId && client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({
                  type: "signal",
                  senderId: clientInfo.id,
                  signal
                }));
                break;
              }
            }
            break;
          }
        }
      } catch (err) {
        console.error("Error processing message:", err);
      }
    });

    ws.on("close", () => {
      const clientInfo = clients.get(ws);
      if (clientInfo && clientInfo.roomId) {
        const room = rooms.get(clientInfo.roomId);
        if (room) {
          room.participants.delete(ws);
          if (room.participants.size === 0) {
            rooms.delete(clientInfo.roomId);
          } else {
            room.participants.forEach((client) => {
              if (client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({
                  type: "user-left",
                  userId: clientInfo.id
                }));
              }
            });
          }
        }
      }
      clients.delete(ws);
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
