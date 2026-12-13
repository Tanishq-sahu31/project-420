import type { Server } from 'socket.io';
import { z } from 'zod';
import { createPlayer, createRoom, addPlayer, setReady, startGame, reorderHand, setSelectedCards, playCards, resolveChallenge, skipTurn, continueRound, startNewRound, removePlayer, passChallengeWindow, publicSnapshot, privateSnapshot } from '../game/engine.js';
import type { GameRoom } from '../game/types.js';
import { EVENTS } from './protocol.js';
import { RANKS } from '@project420/shared';

const rooms = new Map<string, GameRoom>();
// WebRTC media membership is separate from game membership: joining a room never opens a camera.
const mediaPeers = new Map<string, Set<string>>();
const playerSockets = new Map<string, string>();
const createSchema = z.object({ username: z.string().trim().min(1).max(24), challengeSeconds: z.number().int().min(5).max(30).optional() });
const joinSchema = z.object({ roomCode: z.string().trim().toUpperCase().length(6), username: z.string().trim().min(1).max(24) });
const reorderSchema = z.object({ roomCode: z.string(), cardIds: z.array(z.string()).max(52) });
const playSchema = z.object({ roomCode: z.string(), cardIds: z.array(z.string()).min(1).max(4), claimedRank: z.enum(RANKS) });
const roomSchema = z.object({ roomCode: z.string() });

export function registerSocketHandlers(io: Server): void {
  const challengeClock = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.status !== 'playing' || room.challengeEndsAt === null || now < room.challengeEndsAt) continue;
      try { passChallengeWindow(room, now); broadcastRoom(io, room); } catch { /* stale challenge timer */ }
    }
  }, 250);
  challengeClock.unref?.();
  io.on('connection', (socket) => {
    socket.on(EVENTS.ROOM_CREATE, (raw, ack) => safeAck(ack, () => {
      const input = createSchema.parse(raw);
      const player = createPlayer(input.username);
      let room: GameRoom;
      do { room = createRoom(player, undefined, input.challengeSeconds); } while (rooms.has(room.code));
      rooms.set(room.code, room); socket.data.roomCode = room.code; socket.data.playerId = player.id; playerSockets.set(player.id, socket.id); socket.join(room.code);
      return { room: publicSnapshot(room), private: privateSnapshot(room, player.id), sessionToken: player.sessionToken, playerId: player.id };
    }));
    socket.on(EVENTS.ROOM_JOIN, (raw, ack) => safeAck(ack, () => {
      const input = joinSchema.parse(raw); const room = rooms.get(input.roomCode);
      if (!room) throw new Error('Room not found');
      const player = createPlayer(input.username); addPlayer(room, player);
      socket.data.roomCode = room.code; socket.data.playerId = player.id; playerSockets.set(player.id, socket.id); socket.join(room.code); broadcastRoom(io, room);
      return { room: publicSnapshot(room), private: privateSnapshot(room, player.id), sessionToken: player.sessionToken, playerId: player.id };
    }));
    socket.on(EVENTS.ROOM_RESUME, (raw, ack) => safeAck(ack, () => {
      const input = z.object({ sessionToken: z.string().min(32) }).parse(raw);
      for (const room of rooms.values()) {
        const player = room.players.find((entry) => entry.sessionToken === input.sessionToken);
        if (!player) continue;
        const oldSocketId = playerSockets.get(player.id);
        if (oldSocketId && oldSocketId !== socket.id) {
          const oldSocket = io.sockets.sockets.get(oldSocketId);
          if (oldSocket) { leaveMediaRoom(io, oldSocket); oldSocket.leave(room.code); oldSocket.data.roomCode = undefined; oldSocket.data.playerId = undefined; }
        }
        player.connected = true;
        socket.data.roomCode = room.code;
        socket.data.playerId = player.id;
        playerSockets.set(player.id, socket.id);
        socket.join(room.code);
        broadcastRoom(io, room);
        return { room: publicSnapshot(room), private: privateSnapshot(room, player.id), sessionToken: player.sessionToken, playerId: player.id };
      }
      throw new Error('Saved game session was not found. Ask the host for the room code and rejoin.');
    }));
    socket.on(EVENTS.ROOM_REMOVE_PLAYER, (raw, ack) => safeAck(ack, () => {
      const input = z.object({ roomCode: z.string(), playerId: z.string().min(1) }).parse(raw);
      const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      const result = removePlayer(room, playerId, input.playerId);
      const removedSocketId = playerSockets.get(input.playerId);
      const removedSocket = removedSocketId ? io.sockets.sockets.get(removedSocketId) : undefined;
      removedSocket?.leave(room.code);
      if (removedSocket) {
        removedSocket.data.roomCode = undefined;
        removedSocket.data.playerId = undefined;
        removedSocket.emit('room:removed', { roomCode: room.code, message: 'The host removed you from this room.' });
      }
      playerSockets.delete(input.playerId);
      leaveMediaPeerBySocket(io, room.code, removedSocketId);
      broadcastRoom(io, room);
      if (result.burnedCards.length) {
        io.to(room.code).emit('game:kick-reveal', { playerName: result.removedPlayerName, cards: result.burnedCards, durationMs: 2000 });
        setTimeout(() => io.to(room.code).emit('game:kick-reveal-ended'), 2000).unref?.();
      }
      removedSocket?.disconnect(true);
      io.to(room.code).emit('game:player-kicked', { playerName: result.removedPlayerName, distributedCardCount: result.distributedCardCount });
      return { ok: true };
    }));
    socket.on(EVENTS.ROOM_READY, (raw, ack) => safeAck(ack, () => {
      const { room, playerId } = getRoomAndPlayer(socket); const input = roomSchema.parse(raw);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      setReady(room, playerId, true); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.ROOM_START, (raw, ack) => safeAck(ack, () => {
      const { room, playerId } = getRoomAndPlayer(socket); roomSchema.parse(raw);
      if (room.hostId !== playerId) throw new Error('Only the host can start the game');
      startGame(room); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.HAND_REORDER, (raw, ack) => safeAck(ack, () => {
      const input = reorderSchema.parse(raw); const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      reorderHand(room, playerId, input.cardIds); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.HAND_SELECT, (raw, ack) => safeAck(ack, () => {
      const input = reorderSchema.parse(raw); const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      setSelectedCards(room, playerId, input.cardIds); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.CARD_PLAY, (raw, ack) => safeAck(ack, () => {
      const input = playSchema.parse(raw); const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      playCards(room, playerId, input.cardIds, input.claimedRank); broadcastRoom(io, room); return { ok: true };
    }));
    socket.on(EVENTS.SKIP_TURN, (raw, ack) => safeAck(ack, () => {
      const input = roomSchema.parse(raw);
      const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      const result = skipTurn(room, playerId);
      io.to(room.code).emit('game:skip-result', result);
      broadcastRoom(io, room);
      return result;
    }));
    socket.on(EVENTS.ROUND_CONTINUE, (raw, ack) => safeAck(ack, () => {
      const input = roomSchema.parse(raw);
      const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      continueRound(room, playerId);
      broadcastRoom(io, room);
      return { ok: true };
    }));
    socket.on(EVENTS.ROUND_NEW, (raw, ack) => safeAck(ack, () => {
      const input = z.object({ roomCode: z.string(), claimedRank: z.enum(RANKS) }).parse(raw);
      const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      startNewRound(room, playerId, input.claimedRank);
      broadcastRoom(io, room);
      return { ok: true };
    }));
    socket.on(EVENTS.CHALLENGE, (raw, ack) => safeAck(ack, () => {
      const input = roomSchema.parse(raw); const { room, playerId } = getRoomAndPlayer(socket);
      if (input.roomCode !== room.code) throw new Error('Room mismatch');
      const result = resolveChallenge(room, playerId);
      const collectorName = room.players.find((player) => player.id === result.collectorId)?.username ?? 'A player';
      const animatedResult = { ...result, collectorName };
      io.to(room.code).emit('game:challenge-result', animatedResult); broadcastRoom(io, room); return animatedResult;
    }));
    // A player explicitly opts into camera/microphone. Return already-active peers so
    // the newcomer can initiate one offer per peer (simple mesh for rooms of up to 6).
    socket.on('rtc:join', (_raw, ack) => safeAck(ack, () => {
      const { room } = getRoomAndPlayer(socket);
      let peers = mediaPeers.get(room.code);
      if (!peers) { peers = new Set<string>(); mediaPeers.set(room.code, peers); }
      const existingPeers = [...peers].filter((id) => id !== socket.id).map((peerId) => ({ peerId, playerId: io.sockets.sockets.get(peerId)?.data.playerId as string | undefined }));
      peers.add(socket.id);
      socket.to(room.code).emit('rtc:peer-joined', { peerId: socket.id, playerId: socket.data.playerId });
      return { peers: existingPeers };
    }));
    socket.on('rtc:signal', (raw, ack) => safeAck(ack, () => {
      const { room } = getRoomAndPlayer(socket);
      const input = z.object({ to: z.string().min(1), description: z.any().optional(), candidate: z.any().optional() }).parse(raw);
      const peers = mediaPeers.get(room.code);
      const target = io.sockets.sockets.get(input.to);
      if (!peers?.has(socket.id) || !peers.has(input.to) || !target || target.data.roomCode !== room.code) throw new Error('Media peer is not available in this room');
      io.to(input.to).emit('rtc:signal', { from: socket.id, playerId: socket.data.playerId, description: input.description, candidate: input.candidate });
      return { delivered: true };
    }));
    socket.on('rtc:media-state', (raw) => {
      const code = socket.data.roomCode as string | undefined;
      const room = code ? rooms.get(code) : undefined;
      const peers = code ? mediaPeers.get(code) : undefined;
      if (!room || !peers?.has(socket.id)) return;
      const parsed = z.object({ cameraEnabled: z.boolean(), microphoneEnabled: z.boolean() }).safeParse(raw);
      if (parsed.success) socket.to(room.code).emit('rtc:media-state', { peerId: socket.id, ...parsed.data });
    });
    socket.on('rtc:leave', () => leaveMediaRoom(io, socket));
    socket.on('disconnect', () => {
      const code = socket.data.roomCode as string | undefined; const room = code ? rooms.get(code) : undefined;
      leaveMediaRoom(io, socket);
      const playerId = socket.data.playerId as string | undefined;
      if (playerId && playerSockets.get(playerId) === socket.id) {
        playerSockets.delete(playerId);
        if (room) { const player = room.players.find((p) => p.id === playerId); if (player) player.connected = false; broadcastRoom(io, room); }
      }
    });
  });
}

function leaveMediaRoom(io: Server, socket: any): void {
  const code = socket.data.roomCode as string | undefined;
  if (!code) return;
  const peers = mediaPeers.get(code);
  if (!peers?.delete(socket.id)) return;
  if (peers.size === 0) mediaPeers.delete(code);
  socket.to(code).emit('rtc:peer-left', { peerId: socket.id });
}
function getRoomAndPlayer(socket: any): { room: GameRoom; playerId: string } {
  const code = socket.data.roomCode as string | undefined; const room = code ? rooms.get(code) : undefined;
  if (!room) throw new Error('You are not in a room');
  const playerId = socket.data.playerId as string | undefined;
  const player = room.players.find((p) => p.id === playerId);
  if (!player || playerSockets.get(player.id) !== socket.id) throw new Error('Player session is not valid');
  return { room, playerId: player.id };
}
function broadcastRoom(io: Server, room: GameRoom): void {
  io.to(room.code).emit(EVENTS.ROOM_STATE, publicSnapshot(room));
  for (const player of room.players) { const targetSocketId = playerSockets.get(player.id); if (targetSocketId) io.to(targetSocketId).emit(EVENTS.PRIVATE_STATE, privateSnapshot(room, player.id)); }
}
function leaveMediaPeerBySocket(io: Server, roomCode: string, socketId?: string): void {
  if (!socketId) return;
  const peers = mediaPeers.get(roomCode);
  if (!peers?.delete(socketId)) return;
  if (peers.size === 0) mediaPeers.delete(roomCode);
  io.to(roomCode).emit('rtc:peer-left', { peerId: socketId });
}
function safeAck(ack: unknown, action: () => unknown): void {
  try { const result = action(); if (typeof ack === 'function') (ack as (value: unknown) => void)({ ok: true, data: result }); }
  catch (error) { if (typeof ack === 'function') (ack as (value: unknown) => void)({ ok: false, error: error instanceof Error ? error.message : 'Unexpected error' }); }
}
