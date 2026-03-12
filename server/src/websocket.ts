import { WebSocketServer, WebSocket } from 'ws';
import { Server } from 'http';

interface User {
  id: string;
  name: string;
  ws: WebSocket;
}

interface Room {
  roomId: string;
  songId: string;
  users: Map<string, User>; // userId -> User
}

const rooms = new Map<string, Room>(); // roomId -> Room

export function setupWebSocket(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket) => {
    console.log('New WebSocket connection');

    let currentRoom: string | null = null;
    let currentUserId: string | null = null;

    ws.on('message', (data: Buffer) => {
      try {
        const message = JSON.parse(data.toString());

        switch (message.type) {
          case 'join':
            handleJoin(ws, message);
            break;
          case 'leave':
            handleLeave(ws);
            break;
          // WebRTC signaling
          case 'offer':
          case 'answer':
          case 'ice-candidate':
            handleSignaling(ws, message);
            break;
        }
      } catch (error) {
        console.error('WebSocket message error:', error);
      }
    });

    ws.on('close', () => {
      handleLeave(ws);
    });

    function handleJoin(ws: WebSocket, message: any) {
      const { roomId, songId, userId, userName } = message;
      currentRoom = roomId;
      currentUserId = userId;

      if (!rooms.has(roomId)) {
        rooms.set(roomId, {
          roomId,
          songId,
          users: new Map()
        });
      }

      const room = rooms.get(roomId)!;
      const user: User = {
        id: userId,
        name: userName,
        ws
      };

      room.users.set(userId, user);

      // Send list of existing users to the new joiner
      const existingUserIds: { id: string; name: string }[] = [];
      room.users.forEach((user, uid) => {
        if (uid !== userId) {
          existingUserIds.push({ id: user.id, name: user.name });
        }
      });

      ws.send(JSON.stringify({
        type: 'users',
        users: existingUserIds
      }));

      // Notify all other users about the new user
      broadcastToRoom(roomId, {
        type: 'user-joined',
        userId: user.id,
        userName: user.name
      }, userId);

      console.log(`User ${userName} (${userId}) joined room ${roomId} for song ${songId}. Total users: ${room.users.size}`);
    }

    function handleSignaling(ws: WebSocket, message: any) {
      if (!currentRoom) return;

      const { targetUserId, ...signalData } = message;

      // Forward signaling message to target user
      const room = rooms.get(currentRoom);
      if (!room) return;

      const targetUser = room.users.get(targetUserId);
      if (targetUser && targetUser.ws.readyState === WebSocket.OPEN) {
        targetUser.ws.send(JSON.stringify({
          ...signalData,
          fromUserId: currentUserId
        }));
      }
    }

    function handleLeave(ws: WebSocket) {
      if (!currentRoom || !currentUserId) return;

      const room = rooms.get(currentRoom);
      if (!room) return;

      const user = room.users.get(currentUserId);
      if (user) {
        room.users.delete(currentUserId);

        // Notify all others that user left
        broadcastToRoom(currentRoom, {
          type: 'user-left',
          userId: currentUserId
        }, currentUserId);

        console.log(`User ${user.name} left room ${currentRoom}. Remaining: ${room.users.size}`);

        // Clean up empty rooms
        if (room.users.size === 0) {
          rooms.delete(currentRoom);
          console.log(`Room ${currentRoom} deleted (empty)`);
        }
      }

      currentRoom = null;
      currentUserId = null;
    }

    function broadcastToRoom(roomId: string, message: any, excludeUserId?: string) {
      const room = rooms.get(roomId);
      if (!room) return;

      const messageStr = JSON.stringify(message);
      room.users.forEach((user, userId) => {
        if (userId !== excludeUserId && user.ws.readyState === WebSocket.OPEN) {
          user.ws.send(messageStr);
        }
      });
    }
  });

  console.log('WebSocket server initialized on /ws (signaling for WebRTC)');
  return wss;
}
